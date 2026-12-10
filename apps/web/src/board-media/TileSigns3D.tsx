import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { CanvasTexture, Euler, InstancedMesh, Matrix4, OrthographicCamera, Quaternion, SRGBColorSpace, Vector3 } from 'three';
import type { Board } from '@dice-rush/shared-types';
import type { FloatingTileItem } from './floating-tile-items';
import { signForNode, tileSigns, tileSignKinds, type TileSign } from './tile-signs';
import { isEffectTileKind, TILE_SIGN_CORNER_OFFSET, type TileSceneryPlacement } from './tile-scenery';

type Location = [number, number, number];

function makeTexture(kind: TileSign) {
  const surface = document.createElement('canvas');
  surface.width = surface.height = 128;
  const ctx = surface.getContext('2d');
  if (!ctx) throw Error('Tile signs require a 2D drawing context');
  const sign = tileSigns[kind];
  ctx.scale(4, 4);
  for (const [r, color] of [[15, '#231f28'], [13, sign.bg]] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(16, 16, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.translate(6.4, 6.4);
  ctx.scale(.8, .8);
  ctx.fillStyle = sign.ink;
  ctx.fill(new Path2D(sign.path), 'evenodd');
  const texture = new CanvasTexture(surface);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// Make the ground-painted symbols face the orthographic viewer, not the direction of travel.
const groundFacingCamera = new Quaternion().setFromEuler(new Euler(-Math.PI / 2, 0, Math.atan2(-11.6, -14.8)));

function signSize(kind: TileSign) {
  if (kind === 'START' || kind === 'FINISH' || kind === 'JOURNEY_GATE') return .54;
  if (kind === 'DICE_PICKUP') return .44;
  return .42;
}

function signLocation(kind: TileSign, x: number, z: number, lift: (x: number, z: number) => number): Location {
  if (kind === 'START' || kind === 'FINISH' || kind === 'JOURNEY_GATE') {
    x -= .22;
    z -= .28;
  } else if (kind === 'DICE_PICKUP') {
    x -= .25;
    z -= .32;
  } else {
    x += TILE_SIGN_CORNER_OFFSET[0];
    z += TILE_SIGN_CORNER_OFFSET[1];
  }
  return [x, lift(x, z) + .092, z];
}

function SignGroup({ kind, locations, billboard }: { kind: TileSign; locations: Location[]; billboard: boolean }) {
  const instance = useRef<InstancedMesh>(null);
  const camera = useThree((state) => state.camera) as OrthographicCamera;
  const height = useThree((state) => state.size.height);
  const projection = useMemo(() => ({ dim: 0, rotation: new Quaternion(), scale: new Vector3(), position: new Vector3(), matrix: new Matrix4() }), []);
  const texture = useMemo(() => makeTexture(kind), [kind]);
  useEffect(() => () => texture.dispose(), [texture]);
  const update = (force = false) => {
    const mesh = instance.current;
    if (!mesh) return;
    const dim = billboard ? Math.max(signSize(kind), 11 * (camera.top - camera.bottom) / (Math.max(1, height) * camera.zoom)) : signSize(kind);
    const rotation = billboard ? camera.quaternion : groundFacingCamera;
    if (!force && dim === projection.dim && rotation.equals(projection.rotation)) return;
    projection.dim = dim;
    projection.rotation.copy(rotation);
    projection.scale.set(dim, dim, 1);
    locations.forEach(([x, y, z], i) => {
      projection.position.set(x, y + (billboard ? .07 : 0), z);
      projection.matrix.compose(projection.position, rotation, projection.scale);
      mesh.setMatrixAt(i, projection.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  };
  useLayoutEffect(() => { update(true); }, [kind, locations, billboard, height, camera]);
  useFrame(() => { if (billboard) update(); });
  return <instancedMesh ref={instance} name={`tile-sign-${kind.toLowerCase()}`} args={[undefined, undefined, locations.length]} renderOrder={billboard ? 3 : 0}>
    <planeGeometry args={[1, 1]} />
    <meshBasicMaterial map={texture} transparent alphaTest={.32} toneMapped={false} depthTest={!billboard} depthWrite={!billboard} />
  </instancedMesh>;
}

export function TileSigns3D({ board, spacing, lift, selected, collected, passageId, placements, floatingById }: {
  board: Board; spacing: number; lift: (x: number, z: number) => number; selected: Set<string>; collected?: ReadonlySet<string>; passageId?: string;
  placements: readonly TileSceneryPlacement[]; floatingById: ReadonlyMap<string, FloatingTileItem>;
}) {
  const showEffectSigns = useThree(({ size }) => size.width <= 900 || size.height <= 470);
  const groundKindById = useMemo(() => new Map(placements.map(({ id, kind }) => [id, kind])), [placements]);
  const locations = useMemo(() => {
    const byKind = new Map<TileSign, Location[]>(tileSignKinds.map((kind) => [kind, []]));
    for (const node of board.nodes) {
      if (node.id === passageId) continue;
      const x = node.x * spacing, z = node.y * spacing;
      const kind = signForNode(board, node, collected);
      const groundKind = groundKindById.get(node.id);
      const floatingKind = floatingById.get(node.id)?.kind;
      if (kind !== 'NORMAL' && (showEffectSigns || (groundKind !== kind && floatingKind !== kind))) {
        byKind.get(kind)!.push(signLocation(kind, x, z, lift));
      }
      if (kind === 'DICE_PICKUP' && isEffectTileKind(node.tile) && (showEffectSigns || groundKind !== node.tile)) {
        const signX = x + .28, signZ = z - .34;
        byKind.get(node.tile)!.push([signX, lift(signX, signZ) + .092, signZ]);
      }
    }
    return byKind;
  }, [board, spacing, lift, collected, passageId, groundKindById, showEffectSigns, floatingById]);
  return <>
    {tileSignKinds.map((kind) => {
      const group = locations.get(kind)!;
      return group.length ? <SignGroup key={`${kind}-${group.length}`} kind={kind} locations={group} billboard={showEffectSigns && isEffectTileKind(kind)} /> : null;
    })}
    {board.nodes.filter(({ id }) => selected.has(id)).map(({ id, x, y }) =>
      <mesh key={id} position={[x * spacing, lift(x * spacing, y * spacing) + .109, y * spacing]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[.45, .515, 20]} />
        <meshBasicMaterial color="#ffe47b" toneMapped={false} />
      </mesh>)}
  </>;
}
