import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Color, Mesh, type BufferGeometry, type Group, type Object3D } from 'three';
import type { TileKind } from '@dice-rush/shared-types';

export type BoardModels = {
  tile: { base: BufferGeometry; face: BufferGeometry } | null;
  pawn: { shell: BufferGeometry; belt: BufferGeometry } | null;
  props: Group | null;
};

const defaultModels: BoardModels = { tile: null, pawn: null, props: null };
const maxModelBytes = 128 * 1024;
const modelLoads = new Map<string, Promise<Group | null>>();

export async function fetchBoardModel(name: string, { timeoutMs = 3500, fetcher = fetch } = {}): Promise<Group | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const url = `/models/${name}.glb`;
    const response = await fetcher(url, { signal: controller.signal });
    if (!response.ok || Number(response.headers.get('Content-Length')) > maxModelBytes) return null;
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength < 20 || bytes.byteLength > maxModelBytes) return null;
    const header = new DataView(bytes);
    if (header.getUint32(0, true) !== 0x46546c67 || header.getUint32(4, true) !== 2 || header.getUint32(8, true) !== bytes.byteLength) return null;
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const { scene } = await new GLTFLoader().parseAsync(bytes, '/models/');
    return controller.signal.aborted ? null : scene;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function model(name: string) {
  let request = modelLoads.get(name);
  if (!request) {
    request = fetchBoardModel(name);
    modelLoads.set(name, request);
  }
  return request;
}

function geometry(scene: Group | null, name: string) {
  const object = scene?.getObjectByName(name);
  return object instanceof Mesh ? object.geometry : null;
}

export function useBoardModels(): BoardModels {
  const [parts, setParts] = useState(defaultModels);
  useEffect(() => {
    let active = true;
    void model('dice-rush-tile').then((scene) => {
      const base = geometry(scene, 'TileBase');
      const face = geometry(scene, 'TileFace');
      if (active && base && face) setParts((prior) => ({ ...prior, tile: { base, face } }));
    });
    void model('dice-rush-pawn').then((scene) => {
      const shell = geometry(scene, 'PawnShell');
      const belt = geometry(scene, 'PawnBelt');
      if (active && shell && belt) setParts((prior) => ({ ...prior, pawn: { shell, belt } }));
    });
    void model('dice-rush-props').then((props) => {
      if (active && props) setParts((prior) => ({ ...prior, props }));
    });
    return () => { active = false; };
  }, []);
  return parts;
}

export function TileModel({ model, baseColor, faceColor, fallback }: {
  model: BoardModels['tile']; baseColor: string; faceColor: string; fallback: ReactNode;
}) {
  if (!model) return fallback;
  return <>
    <mesh geometry={model.base} castShadow receiveShadow><meshStandardMaterial color={baseColor} roughness={0.82} /></mesh>
    <mesh geometry={model.face} receiveShadow><meshStandardMaterial color={faceColor} roughness={0.68} /></mesh>
  </>;
}

export function PawnModel({ model, color, fallback }: { model: BoardModels['pawn']; color: string; fallback: ReactNode }) {
  const trim = useMemo(() => new Color(color).lerp(new Color('#fff5dc'), 0.48), [color]);
  if (!model) return fallback;
  return <>
    <mesh geometry={model.shell} castShadow><meshStandardMaterial color={color} metalness={0.22} roughness={0.41} /></mesh>
    <mesh geometry={model.belt} castShadow><meshStandardMaterial color={trim} metalness={0.3} roughness={0.33} /></mesh>
  </>;
}

export function TileProp({ models, tile }: { models: BoardModels['props']; tile: TileKind }) {
  const item = useMemo<Object3D | undefined>(() => models?.getObjectByName(tile)?.clone(true), [models, tile]);
  return item ? <group position={[-0.37, 0.16, 0.36]}><primitive object={item} dispose={null} /></group> : null;
}
