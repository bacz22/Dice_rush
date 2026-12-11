import { BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type Point = readonly [number, number, number];
export type Add = (shape: BufferGeometry, at: Point, color: string, yaw?: number, variation?: number) => void;
/** Places a piece in a builder's local frame (forward +x, up +y) before the builder's yaw and origin. */
export type Put = (shape: BufferGeometry, at: Point, color: string, variation?: number) => void;

const up = new Vector3(0, 1, 0);

export function noise(seed: number) {
  const wave = Math.sin(seed * 29.731 + 1.7) * 43758.55;
  return wave - Math.floor(wave);
}

/** Collects flat-shaded, vertex-coloured pieces and merges them into one geometry. */
export function createKit() {
  const pieces: BufferGeometry[] = [];
  const add: Add = (shape, [x, y, z], color, yaw = 0, variation = .05) => {
    const mesh = shape.index ? shape.toNonIndexed() : shape;
    if (mesh !== shape) shape.dispose();
    mesh.rotateY(yaw).translate(x, y, z);
    mesh.deleteAttribute('uv');
    mesh.deleteAttribute('normal');
    const tint = new Color(color);
    const total = mesh.getAttribute('position').count;
    const colors = new Float32Array(total * 3);
    for (let i = 0; i < total; i++) {
      const gain = 1 - variation + 2 * variation * noise(Math.floor(i / 3) + x * 2 + z * 3);
      colors.set([tint.r * gain, tint.g * gain, tint.b * gain], i * 3);
    }
    mesh.setAttribute('color', new Float32BufferAttribute(colors, 3));
    pieces.push(mesh);
  };
  const merge = () => {
    const geometry = pieces.length ? mergeGeometries(pieces) : undefined;
    pieces.forEach((piece) => piece.dispose());
    pieces.length = 0;
    geometry?.computeVertexNormals();
    return geometry;
  };
  return { add, merge };
}

export function local(add: Add, origin: Point, yaw: number): Put {
  return (shape, [lx, ly, lz], color, variation = .06) => add(shape.translate(lx, ly, lz), origin, color, yaw, variation);
}

/** A tapered cylinder from one point to another, in the caller's frame. */
export function limb(put: Put, from: Point, to: Point, width: number, tint: string, taper = .66, sides = 6) {
  const a = new Vector3(...from), b = new Vector3(...to), axis = b.clone().sub(a);
  const span = axis.length();
  if (span < 1e-5) return;
  const pose = new Quaternion().setFromUnitVectors(up, axis.normalize());
  const center = a.lerp(b, .5);
  put(new CylinderGeometry(width * taper, width, span, sides).applyQuaternion(pose), [center.x, center.y, center.z], tint);
}

/** A flat triangle fan (wing membrane, leaf blade) from explicit points. */
export function membrane(points: readonly Point[]) {
  const vertices: number[] = [];
  for (let i = 1; i < points.length - 1; i++) vertices.push(...points[0], ...points[i], ...points[i + 1]);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  return geometry;
}
