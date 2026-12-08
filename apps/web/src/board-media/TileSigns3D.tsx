import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { CanvasTexture, Euler, InstancedMesh, Matrix4, Quaternion, SRGBColorSpace, Vector3 } from 'three';
import type { Board } from '@dice-rush/shared-types';
import { signForNode, tileSigns, tileSignKinds, type TileSign } from './tile-signs';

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

function SignGroup({ kind, locations }: { kind: TileSign; locations: Location[] }) {
  const instance = useRef<InstancedMesh>(null);
  const texture = useMemo(() => makeTexture(kind), [kind]);
  useEffect(() => () => texture.dispose(), [texture]);
  useLayoutEffect(() => {
    if (!instance.current) return;
    const dim = kind === 'NORMAL' ? .33 : kind === 'START' || kind === 'FINISH' ? .91 : .89;
    const scale = new Vector3(dim, dim, 1);
    const position = new Vector3();
    const matrix = new Matrix4();
    locations.forEach((coords, i) => {
      matrix.compose(position.set(...coords), groundFacingCamera, scale);
      instance.current!.setMatrixAt(i, matrix);
    });
    instance.current.instanceMatrix.needsUpdate = true;
    instance.current.computeBoundingSphere();
  }, [kind, locations]);
  return <instancedMesh ref={instance} args={[undefined, undefined, locations.length]}>
    <planeGeometry args={[1, 1]} />
    <meshBasicMaterial map={texture} transparent alphaTest={.32} toneMapped={false} />
  </instancedMesh>;
}

export function TileSigns3D({ board, spacing, lift, selected, collected, passageId }: {
  board: Board; spacing: number; lift: (x: number, z: number) => number; selected: Set<string>; collected?: ReadonlySet<string>; passageId?: string;
}) {
  const locations = useMemo(() => {
    const byKind = new Map<TileSign, Location[]>(tileSignKinds.map((kind) => [kind, []]));
    for (const node of board.nodes) {
      if (node.id === passageId) continue;
      const x = node.x * spacing, z = node.y * spacing;
      const kind = signForNode(board, node, collected);
      byKind.get(kind)!.push([x, lift(x, z) + (kind === 'NORMAL' ? .057 : .123), z]);
    }
    return byKind;
  }, [board, spacing, lift, collected, passageId]);
  return <>
    {tileSignKinds.map((kind) => {
      const group = locations.get(kind)!;
      return group.length ? <SignGroup key={`${kind}-${group.length}`} kind={kind} locations={group} /> : null;
    })}
    {board.nodes.filter(({ id }) => selected.has(id)).map(({ id, x, y }) =>
      <mesh key={id} position={[x * spacing, lift(x * spacing, y * spacing) + .109, y * spacing]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[.45, .515, 20]} />
        <meshBasicMaterial color="#ffe47b" toneMapped={false} />
      </mesh>)}
  </>;
}
