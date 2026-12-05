import { mkdir, writeFile } from 'node:fs/promises';
import {
  BoxGeometry, CylinderGeometry, DodecahedronGeometry, ExtrudeGeometry, Group, LatheGeometry,
  Mesh, MeshStandardMaterial, Scene, Shape, Vector2,
} from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

// GLTFExporter uses FileReader in browser builds. Node provides Blob.arrayBuffer.
globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) {
    void blob.arrayBuffer().then((value) => {
      this.result = value;
      this.onloadend?.();
    });
  }
};

const outputDirectory = new URL('../../public/models/', import.meta.url);
const material = (color, metalness = 0, roughness = 0.72) => new MeshStandardMaterial({ color, metalness, roughness });

function mesh(name, geometry, surface, x = 0, y = 0, z = 0) {
  const result = new Mesh(geometry, surface);
  result.name = name;
  result.position.set(x, y, z);
  return result;
}

function slab(size, depth, corner) {
  const h = size / 2;
  const outline = new Shape();
  outline.moveTo(-h + corner, -h);
  outline.lineTo(h - corner, -h);
  outline.quadraticCurveTo(h, -h, h, -h + corner);
  outline.lineTo(h, h - corner);
  outline.quadraticCurveTo(h, h, h - corner, h);
  outline.lineTo(-h + corner, h);
  outline.quadraticCurveTo(-h, h, -h, h - corner);
  outline.lineTo(-h, -h + corner);
  outline.quadraticCurveTo(-h, -h, -h + corner, -h);
  const geometry = new ExtrudeGeometry(outline, {
    depth, curveSegments: 2, bevelEnabled: true, bevelSegments: 1, bevelSize: 0.035, bevelThickness: 0.02,
  });
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

const tile = new Scene();
tile.add(
  mesh('TileBase', slab(1.11, 0.425, 0.1).translate(0, -0.46, 0), material('#253f35')),
  mesh('TileFace', slab(1.07, 0.12, 0.085).translate(0, -0.006, 0), material('#6e9361')),
);

const profile = [[0, 0], [0.15, 0], [0.18, 0.035], [0.18, 0.085], [0.15, 0.115],
  [0.10, 0.135], [0.078, 0.235], [0.10, 0.325], [0.12, 0.40], [0.11, 0.45], [0.067, 0.49], [0, 0.51]];
const pawn = new Scene();
pawn.add(
  mesh('PawnShell', new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), 10), material('#faba62', 0.22, 0.41)),
  mesh('PawnBelt', new CylinderGeometry(0.116, 0.116, 0.032, 10).translate(0, 0.325, 0), material('#fae3a3', 0.3, 0.33)),
);

const markers = new Scene();
const boost = new Group();
boost.name = 'BOOST';
for (const x of [-0.055, 0.055]) {
  const wing = mesh('BoostWing', new BoxGeometry(0.055, 0.045, 0.17), material('#7df1d7', 0.15), x, 0.04, 0);
  wing.rotation.y = Math.sign(x) * 0.62;
  boost.add(wing);
}

const trap = new Group();
trap.name = 'TRAP';
trap.add(mesh('TrapRail', new BoxGeometry(0.22, 0.035, 0.09), material('#7e3c3b'), 0, 0.02, 0));
for (const x of [-0.066, 0, 0.066]) {
  trap.add(mesh('TrapTooth', new CylinderGeometry(0.006, 0.036, 0.14, 4), material('#d67755', 0.28), x, 0.085, 0));
}

const coin = new Group();
coin.name = 'COIN';
const coinDisk = mesh('CoinDisk', new CylinderGeometry(0.10, 0.10, 0.037, 14), material('#f7bd52', 0.45), 0, 0.105, 0);
coinDisk.rotation.z = Math.PI / 2;
coin.add(coinDisk);

const mystery = new Group();
mystery.name = 'MYSTERY';
const gem = mesh('MysteryGem', new DodecahedronGeometry(0.1), material('#ae93ef', 0.25, 0.32), 0, 0.115, 0);
gem.scale.y = 1.34;
mystery.add(gem);
markers.add(boost, trap, coin, mystery);

const exporter = new GLTFExporter();
await mkdir(outputDirectory, { recursive: true });
for (const [name, scene] of [['dice-rush-tile', tile], ['dice-rush-pawn', pawn], ['dice-rush-props', markers]]) {
  const binary = await exporter.parseAsync(scene, { binary: true });
  await writeFile(new URL(`${name}.glb`, outputDirectory), new Uint8Array(binary));
}
