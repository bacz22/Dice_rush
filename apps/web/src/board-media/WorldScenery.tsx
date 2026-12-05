import type { Board } from '@dice-rush/shared-types';
import { boardThemes, type PawnShape, type ThemeId } from './style-catalog';

export function WorldScenery({ board, spacing, themeId }: { board: Board; spacing: number; themeId: ThemeId }) {
  if (!board.nodes.length) return null;
  const theme = boardThemes[themeId];
  const x = board.nodes.map((node) => node.x * spacing);
  const z = board.nodes.map((node) => node.y * spacing);
  const [left, right, top, bottom] = [Math.min(...x), Math.max(...x), Math.min(...z), Math.max(...z)];
  const width = right - left + 3.4;
  const depth = bottom - top + 3.4;
  const locations = [
    [left - 1.12, top - .91], [left - 1.28, (top + bottom) / 2], [right + 1.1, bottom + .96],
    [right + 1.32, (top + bottom) / 2], [(left + right) / 2, top - 1.25], [left - .9, bottom + 1.05],
    [(left + right) / 2, bottom + 1.27], [right + .95, top - 1.06],
  ];
  return <>
    <group position={[(left + right) / 2, -.75, (top + bottom) / 2]}>
      <mesh position={[0, -.19, 0]} receiveShadow>
        <boxGeometry args={[width, .36, depth]} /><meshStandardMaterial color={theme.earth} roughness={.92} />
      </mesh>
      <mesh position={[0, .006, 0]} receiveShadow>
        <boxGeometry args={[width - .14, .05, depth - .14]} /><meshStandardMaterial color={theme.mist} roughness={.96} />
      </mesh>
    </group>
    {locations.map(([px, pz], index) => <group key={index} position={[px, -.7, pz]} rotation={[0, index * .74, 0]} scale={index % 2 === 0 ? 1 : .75}>
      {themeId === 'forest' ? <>
        <mesh position={[0, .25, 0]}><cylinderGeometry args={[.065, .09, .5, 6]} /><meshStandardMaterial color="#6a4737" /></mesh>
        <mesh position={[0, .52, 0]}><coneGeometry args={[.32, .53, 6]} /><meshStandardMaterial color={theme.prop} roughness={.9} /></mesh>
        <mesh position={[0, .73, 0]}><coneGeometry args={[.24, .46, 6]} /><meshStandardMaterial color={theme.detail} roughness={.85} /></mesh>
        <mesh position={[.33, .09, .13]} scale={[1.3, .66, .85]}><dodecahedronGeometry args={[.16]} /><meshStandardMaterial color={theme.rim} /></mesh>
      </> : themeId === 'frost' ? <>
        <mesh position={[0, .39, 0]} scale={[.26, .71, .24]} rotation={[0, .3, -.14]}><octahedronGeometry args={[.86]} /><meshStandardMaterial color={theme.prop} metalness={.24} roughness={.34} /></mesh>
        <mesh position={[.27, .23, .04]} scale={[.14, .42, .13]} rotation={[0, 0, -.42]}><octahedronGeometry args={[.85]} /><meshStandardMaterial color={theme.detail} roughness={.32} /></mesh>
        <mesh position={[0, .025, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[.42, 6]} /><meshStandardMaterial color={theme.rim} /></mesh>
      </> : <>
        <mesh position={[0, .34, 0]} rotation={[0, .15, .14]}><cylinderGeometry args={[.21, .32, .67, 5]} /><meshStandardMaterial color={theme.prop} roughness={.84} /></mesh>
        <mesh position={[-.19, .075, .09]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[.39, 6]} /><meshStandardMaterial color={theme.detail} emissive={theme.detail} emissiveIntensity={.42} /></mesh>
        <mesh position={[.22, .2, -.11]} rotation={[0, .8, -.23]}><cylinderGeometry args={[.12, .19, .4, 5]} /><meshStandardMaterial color={theme.earth} roughness={.85} /></mesh>
      </>}
    </group>)}
  </>;
}

export function SculptedPawn({ shape, primary, accent }: { shape: Exclude<PawnShape, 'classic'>; primary: string; accent: string }) {
  return <>
    <mesh position={[0, .062, 0]} castShadow><cylinderGeometry args={[.16, .215, .124, 12]} />
      <meshStandardMaterial color={primary} roughness={.42} metalness={.26} /></mesh>
    <mesh position={[0, .124, 0]}><cylinderGeometry args={[.164, .174, .031, 12]} />
      <meshStandardMaterial color={accent} metalness={.22} roughness={.36} /></mesh>
    {shape === 'flame' ? <>
      <mesh position={[0, .29, 0]} castShadow scale={[.16, .24, .15]} rotation={[0, .35, -.17]}>
        <icosahedronGeometry args={[1, 0]} /><meshStandardMaterial color={primary} emissive={primary} emissiveIntensity={.22} roughness={.55} />
      </mesh>
      <mesh position={[.041, .428, .03]} rotation={[0, 0, -.21]}>
        <coneGeometry args={[.094, .23, 5]} /><meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={.32} />
      </mesh>
    </> : shape === 'crystal' ? <>
      <mesh position={[0, .32, 0]} castShadow scale={[.15, .25, .15]} rotation={[0, .4, .07]}>
        <octahedronGeometry args={[1]} /><meshStandardMaterial color={primary} roughness={.24} metalness={.4} />
      </mesh>
      <mesh position={[.093, .244, .061]} scale={[.065, .119, .065]} rotation={[0, .3, -.29]}>
        <octahedronGeometry args={[1]} /><meshStandardMaterial color={accent} roughness={.29} />
      </mesh>
    </> : <>
      <mesh position={[0, .34, 0]} castShadow>
        <icosahedronGeometry args={[.15, 1]} /><meshStandardMaterial color={primary} roughness={.32} metalness={.32} />
      </mesh>
      <mesh position={[0, .34, 0]} rotation={[1.15, .21, -.33]}>
        <torusGeometry args={[.199, .015, 6, 20]} /><meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={.26} />
      </mesh>
      <mesh position={[.033, .173, .005]}><cylinderGeometry args={[.052, .084, .1, 9]} /><meshStandardMaterial color={accent} /></mesh>
    </>}
  </>;
}
