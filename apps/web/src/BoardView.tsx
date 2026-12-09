import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Component, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject, type PointerEvent, type ReactNode } from 'react';
import { Group, MathUtils, Mesh, MeshBasicMaterial, OrthographicCamera, Vector3 } from 'three';
import type { Board, GameSnapshot, JourneyMap } from '@dice-rush/shared-types';
import { closestEquivalentHeading, planPreviewMove, samplePreviewMove, samplePawnHop, pawnPathSeconds, type Point } from './movement';
import type { VisualEvent } from './match';
import type { Appearance } from './adventure/types';
import { type EffectQuality, useEffectSettings } from './effect-settings/preferences';
import { pawnColors } from './multiplayer/types';
import { boardThemes, pawnShape, type PawnShape, type ThemeId } from './board-media/style-catalog';
import { LinhSonGate } from './board-media/JourneyTrials';
import { JourneyFinishLabel } from './board-media/JourneyFinishLabel';
import { JourneyPassageLandmark } from './board-media/JourneyPassageLandmark';
import { journeySites } from './board-media/journey-sites';
import { DioramaTerrain, FinishGate, dioramaSky, terrainHeight } from './board-media/DioramaTerrain';
import { DIORAMA_PAWN_BASE_YAW, DioramaPawn } from './board-media/DioramaPawn';
import { BOARD_ZOOM_STEP, clampBoardZoom, PREVIEW_FOCUSED_ZOOM } from './board-media/board-zoom';
import { boardCameraInsets, boardFollowShift } from './board-media/board-camera-framing';
import './board-media/board-camera-framing.css';
import { TileSigns3D } from './board-media/TileSigns3D';
import { signForNode, TileBadge, tileSigns } from './board-media/tile-signs';
import { TileImpactLayer, type TileImpactAnchor } from './board-media/TileImpactLayer';
import { impactStyle, pawnCues, type TileImpact } from './board-media/tile-impacts';
import { BoardAtmosphere, type AtmospherePoint } from './board-media/BoardAtmosphere';
import { BranchMarkers } from './board-media/BranchMarkers';
import type { BranchOption } from './board-media/branch-options';

type Node = Board['nodes'][number];
type Position = Pick<Node, 'x' | 'y'>;
type Player = GameSnapshot['state']['players'][number];

const spacing = 1.38;
const point = (node: Position): Point => [node.x * spacing, node.y * spacing];
const overviewOffset = [-11.6, 18.6, -14.8] as const;
const orbitAzimuth = Math.atan2(overviewOffset[0], overviewOffset[2]);
const orbitRadius = Math.hypot(overviewOffset[0], overviewOffset[2]);
const shotMilliseconds = 1200;
const shotZoom = PREVIEW_FOCUSED_ZOOM / 100;
const idleSpinMilliseconds = 10_000;
const fullTurn = 2 * Math.PI;
const effectResolution: Record<EffectQuality, [number, number]> = { high: [1, 1.6], medium: [1, 1.25], low: [1, 1] };

const centered: Point = [0, 0];
// Separate pawns sideways in the camera view instead of stacking them along its line of sight.
function pawnOffset(index: number, count: number): Point {
  const side = index % 2 === 0 ? -.25 : .25;
  const depth = count > 2 ? (index < 2 ? -.16 : .16) : 0;
  return [-.786 * side + .618 * depth, .618 * side + .786 * depth];
}

type TrackedPawn = MutableRefObject<{ id: string; position: Point } | null>;
type Passage = { x: number; z: number; angle: number; map: JourneyMap };

function passageAt(board: Board, gateId?: string): Passage | undefined {
  if (!gateId) return undefined;
  const gate = board.nodes.find(({ id }) => id === gateId);
  if (!gate?.journeyMap) return undefined;
  const edge = board.edges.find(({ from, to }) => gate.journeyMap === 1 ? to === gateId : from === gateId);
  const neighbor = edge && board.nodes.find(({ id }) => id === (gate.journeyMap === 1 ? edge.from : edge.to));
  if (!neighbor) return undefined;
  const [x, z] = point(gate);
  return { x, z, map: gate.journeyMap, angle: Math.atan2(gate.x - neighbor.x, gate.y - neighbor.y) };
}

type FrameGeometry = { center: Point; perimeter: Vector3[]; finish?: Vector3 };
type FrameBounds = { minX: number; maxX: number; minY: number; maxY: number };

function frameGeometry(board: Board, lift: (x: number, z: number) => number, sites: ReturnType<typeof journeySites>, journey: boolean, passage?: Passage): FrameGeometry {
  const xs = board.nodes.map(({ x }) => x), ys = board.nodes.map(({ y }) => y);
  const center: Point = [(Math.min(...xs) + Math.max(...xs)) * spacing / 2, (Math.min(...ys) + Math.max(...ys)) * spacing / 2];
  const perimeter: Vector3[] = [];
  const addBounds = (x: number, z: number, spread: number, low: number, high: number) => {
    for (const dx of [-spread, spread]) for (const dz of [-spread, spread]) for (const h of [low, high]) {
      perimeter.push(new Vector3(x + dx, h, z + dz));
    }
  };
  for (const node of board.nodes) {
    const [x, z] = point(node);
    addBounds(x, z, 1.04, -1.77, lift(x, z) + .91);
  }
  for (const { point: [x, y, z], scale } of sites) {
    addBounds(x, z, scale * 1.42, y - .88, y + scale * 2.19);
  }
  if (passage) {
    const x = passage.x + Math.sin(passage.angle) * 2.35;
    const z = passage.z + Math.cos(passage.angle) * 2.35;
    const h = lift(passage.x, passage.z);
    addBounds(x, z, 1.3, h - .3, h + 2.55);
  }
  const finishNode = journey && board.nodes.find(({ id }) => id === board.finishNodeId);
  if (!finishNode) return { center, perimeter };
  const [x, z] = point(finishNode);
  return { center, perimeter, finish: new Vector3(x + .57, lift(x + .57, z + .75) + 1.52, z + .75) };
}

function projectFrame(geometry: FrameGeometry, camera: OrthographicCamera, scratch: Vector3): FrameBounds {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const point of geometry.perimeter) {
    scratch.copy(point).applyMatrix4(camera.matrixWorldInverse);
    minX = Math.min(minX, scratch.x); maxX = Math.max(maxX, scratch.x);
    minY = Math.min(minY, scratch.y); maxY = Math.max(maxY, scratch.y);
  }
  if (geometry.finish) {
    scratch.copy(geometry.finish).applyMatrix4(camera.matrixWorldInverse);
    maxY = Math.max(maxY, scratch.y);
  }
  return { minX, maxX, minY, maxY };
}

function BoardCamera({ board, lift, focus, followId, tracked, zoom, pan, viewCamera, journey, passage, preview = false, previewShot, previewTarget, playbackRate }: { journey: boolean; passage?: Passage; preview?: boolean; board: Board; lift: (x: number, z: number) => number; focus?: Position; followId?: string; tracked: TrackedPawn; zoom: number; pan: Point; viewCamera: MutableRefObject<OrthographicCamera | null>; previewShot?: boolean; previewTarget?: Position; playbackRate: number }) {
  const { camera, size, invalidate } = useThree();
  const lastFocus = useRef<Point>();
  const previewOverview = useRef<{ target: Vector3; zoom: number }>();
  const shotProgress = useRef(0);
  const shot = useRef({ start: 0, from: 0, to: 0 });
  const cameraPoint = useRef(new Vector3());
  const followBounds = useRef<{ geometry: FrameGeometry; blend: number; bounds: FrameBounds }>();
  const followShift = useRef<Point>(centered);
  const cinematic = previewShot !== undefined;
  const fitZoom = cinematic ? 1 : zoom;
  const fitPan = cinematic ? centered : pan;
  const reducedMotion = useMemo(() => cinematic ? window.matchMedia('(prefers-reduced-motion: reduce)') : undefined, [cinematic]);
  const extraSites = useMemo(() => journey ? journeySites(board, spacing) : [], [board, journey]);
  const geometry = useMemo(() => frameGeometry(board, lift, extraSites, journey, passage), [board, lift, extraSites, journey, passage]);
  const { top, bottom } = boardCameraInsets(size.width, size.height, preview);
  const usableHeight = Math.max(1, size.height - top - bottom);
  useLayoutEffect(() => {
    viewCamera.current = camera as OrthographicCamera;
    return () => { viewCamera.current = null; };
  }, [camera, viewCamera]);
  useLayoutEffect(() => {
    if (previewShot === undefined) return;
    shot.current = { start: performance.now(), from: shotProgress.current, to: previewShot ? 1 : 0 };
    invalidate();
  }, [previewShot, invalidate]);
  useLayoutEffect(() => { if (cinematic) invalidate(); }, [cinematic, invalidate, pan, zoom]);
  useLayoutEffect(() => { followShift.current = centered; }, [board]);
  useEffect(() => {
    if (!board.nodes.length || !size.width || !size.height) return;
    const { center } = geometry;
    const orthographic = camera as OrthographicCamera;
    const setView = (x: number, y: number, z: number) => {
      camera.position.set(x + overviewOffset[0], y + overviewOffset[1], z + overviewOffset[2]);
      camera.lookAt(x, y, z);
      camera.updateMatrixWorld(true);
    };
    setView(center[0], -.12, center[1]);
    // Fit the route into the clear space between the floating HUD panels.
    const { minX, maxX, minY, maxY } = projectFrame(geometry, orthographic, cameraPoint.current);
    const fit = Math.min(size.width * .94 / (maxX - minX), usableHeight * .97 / (maxY - minY));
    if (focus) {
      const position = tracked.current?.id === followId ? tracked.current?.position ?? point(focus) : point(focus);
      const [x, z] = position;
      lastFocus.current = position;
      setView(x, lift(x, z) + .28, z);
    } else {
      lastFocus.current = undefined;
      camera.translateX((minX + maxX) / 2);
      camera.translateY((minY + maxY) / 2);
    }
    orthographic.zoom = fit * fitZoom;
    camera.translateX(-fitPan[0] * size.width / orthographic.zoom);
    camera.translateY((fitPan[1] * size.height + (top - bottom) * .5) / orthographic.zoom);
    camera.updateMatrixWorld(true);
    orthographic.updateProjectionMatrix();
    if (cinematic) previewOverview.current = { target: camera.position.clone().sub(new Vector3(...overviewOffset)), zoom: orthographic.zoom };
    invalidate();
  }, [board, camera, size.width, size.height, invalidate, focus, followId, tracked, lift, fitZoom, fitPan, cinematic, geometry, top, bottom, usableHeight]);
  useFrame((_, delta) => {
    const overview = previewOverview.current;
    if (previewShot !== undefined && overview && previewTarget) {
      const { start, from, to } = shot.current;
      const elapsed = Math.min(1, (performance.now() - start) / shotMilliseconds);
      shotProgress.current = reducedMotion?.matches ? to : MathUtils.lerp(from, to, elapsed);
      const blend = MathUtils.smoothstep(shotProgress.current, 0, 1);
      const latest = tracked.current;
      const [pawnX, pawnZ] = latest && latest.id === followId ? latest.position : point(previewTarget);
      const azimuth = orbitAzimuth + .87 * blend;
      const height = MathUtils.lerp(overviewOffset[1], 11.4, blend);
      const orthographic = camera as OrthographicCamera;
      if (passage) {
        const [x, z] = geometry.center;
        orthographic.position.set(x + Math.sin(azimuth) * orbitRadius, -.12 + height, z + Math.cos(azimuth) * orbitRadius);
        orthographic.lookAt(x, -.12, z);
        orthographic.updateMatrixWorld(true);
        const cached = followBounds.current;
        const bounds = cached?.geometry === geometry && cached.blend === blend ? cached.bounds : projectFrame(geometry, orthographic, cameraPoint.current);
        followBounds.current = { geometry, blend, bounds };
        const spanX = bounds.maxX - bounds.minX, spanY = bounds.maxY - bounds.minY;
        const centerX = (bounds.minX + bounds.maxX) / 2, centerY = (bounds.minY + bounds.maxY) / 2;
        const zoomedFit = Math.min(size.width * .94 / spanX, usableHeight * .97 / spanY) * zoom;
        const pawn = cameraPoint.current.set(pawnX, lift(pawnX, pawnZ) + .32, pawnZ).applyMatrix4(orthographic.matrixWorldInverse);
        const targetX = blend * boardFollowShift(pawn.x - centerX, spanX, size.width / zoomedFit);
        const targetY = blend * boardFollowShift(pawn.y - centerY, spanY, usableHeight / zoomedFit);
        const damp = (current: number, target: number) => reducedMotion?.matches || blend === 0 || Math.abs(current - target) < .002
          ? target : MathUtils.damp(current, target, 13, Math.min(delta, .1) * playbackRate);
        const biasX = damp(followShift.current[0], targetX), biasY = damp(followShift.current[1], targetY);
        followShift.current = [biasX, biasY];
        orthographic.zoom = zoomedFit;
        orthographic.translateX(centerX + biasX - pan[0] * size.width / zoomedFit);
        orthographic.translateY(centerY + biasY + (pan[1] * size.height + (top - bottom) * .5) / zoomedFit);
        orthographic.updateProjectionMatrix();
        orthographic.updateMatrixWorld(true);
        if (shotProgress.current !== to || biasX !== targetX || biasY !== targetY) invalidate();
        return;
      }
      const x = MathUtils.lerp(overview.target.x, pawnX, blend);
      const y = MathUtils.lerp(overview.target.y, lift(pawnX, pawnZ) + .32, blend);
      const z = MathUtils.lerp(overview.target.z, pawnZ, blend);
      orthographic.position.set(x + Math.sin(azimuth) * orbitRadius, y + height, z + Math.cos(azimuth) * orbitRadius);
      orthographic.lookAt(x, y, z);
      const framing = zoom / (previewShot ? shotZoom : 1);
      const effectiveZoom = clampBoardZoom(MathUtils.lerp(1, shotZoom, blend) * framing * 100) / 100;
      orthographic.zoom = overview.zoom * effectiveZoom;
      orthographic.translateX(-pan[0] * size.width / orthographic.zoom);
      orthographic.translateY(pan[1] * size.height / orthographic.zoom);
      orthographic.updateProjectionMatrix();
      orthographic.updateMatrixWorld(true);
      if (shotProgress.current !== to) invalidate();
      return;
    }
    const latest = tracked.current, previous = lastFocus.current;
    if (!focus || !latest || latest.id !== followId || !previous) return;
    const [x, z] = latest.position, [px, pz] = previous;
    if (px === x && pz === z) return;
    camera.position.x += x - px;
    camera.position.y += lift(x, z) - lift(px, pz);
    camera.position.z += z - pz;
    camera.updateMatrixWorld(true);
    lastFocus.current = latest.position;
  });
  return null;
}

type PawnMove = {
  path: [Point, ...Point[]];
  preview?: { plan: ReturnType<typeof planPreviewMove>; initialHeading: number };
};

function Pawn({ player, nodes, active, visualEvents, color, accent, shape, offset, lift, scale, tracked, onImpact, idleSpin = false, turnTowardsPath = false, journeyMotion = false, playbackRate }: { player: Player; nodes: Map<string, Node>; active: boolean; visualEvents: VisualEvent[]; color: string; accent: string; shape: PawnShape; offset: Point; lift: (x: number, z: number) => number; scale: number; tracked?: TrackedPawn; onImpact: (impact: TileImpact) => void; idleSpin?: boolean; turnTowardsPath?: boolean; journeyMotion?: boolean; playbackRate: number }) {
  const model = useRef<Group>(null);
  const initialPosition = useRef<[number, number, number]>();
  const body = useRef<Group>(null);
  const figure = useRef<Group>(null);
  const spin = useRef<{ start: number; angle: number }>();
  const queuedHeading = useRef<number>();
  const ripples = useRef<Mesh>(null);
  const rippleMaterial = useRef<MeshBasicMaterial>(null);
  const queue = useRef<(PawnMove | { effect: TileImpact; spot: Point; started: boolean })[]>([]);
  const progress = useRef(0);
  const lastEvent = useRef<string | null>(visualEvents.at(-1)?.key ?? null);
  const confirmed = nodes.get(player.nodeId);
  const motionPreference = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)'), []);
  const invalidate = useThree((state) => state.invalidate);

  useLayoutEffect(() => {
    if (!idleSpin) return;
    const updateSpin = () => {
      spin.current = motionPreference.matches ? undefined : {
        start: performance.now(), angle: figure.current?.rotation.y ?? 0,
      };
      invalidate();
    };
    updateSpin();
    motionPreference.addEventListener('change', updateSpin);
    return () => {
      spin.current = undefined;
      motionPreference.removeEventListener('change', updateSpin);
    };
  }, [idleSpin, motionPreference, invalidate]);

  useLayoutEffect(() => {
    const index = visualEvents.findIndex(({ key }) => key === lastEvent.current);
    for (const cue of pawnCues(visualEvents.slice(index + 1), player.id)) {
      if (cue.type === 'move') {
        const path = cue.path.map((id) => nodes.get(id)).filter((node): node is Node => node !== undefined).map(point);
        const start = path[0];
        if (start && path.length > 1) {
          const plan = turnTowardsPath ? planPreviewMove(path, queuedHeading.current) : undefined;
          const preview = plan?.hops.length ? { plan, initialHeading: (figure.current?.rotation.y ?? 0) + DIORAMA_PAWN_BASE_YAW } : undefined;
          if (preview) queuedHeading.current = preview.plan.heading;
          queue.current.push({ path: [start, ...path.slice(1)], preview });
        }
      } else {
        const node = nodes.get(cue.impact.nodeId);
        if (node) queue.current.push({ effect: cue.impact, spot: point(node), started: false });
      }
    }
    lastEvent.current = visualEvents.at(-1)?.key ?? null;
    if (queue.current.length || journeyMotion) invalidate();
  }, [visualEvents, nodes, player.id, turnTowardsPath, journeyMotion, invalidate]);

  useFrame((_, delta) => {
    if (!model.current || !confirmed) return;
    const idle = spin.current;
    if (figure.current && idle) {
      const turns = (performance.now() - idle.start) / idleSpinMilliseconds;
      figure.current.rotation.y = (idle.angle - fullTurn * turns) % fullTurn;
      invalidate();
    }
    if (motionPreference.matches) {
      if (figure.current && queuedHeading.current !== undefined) figure.current.rotation.y = queuedHeading.current - DIORAMA_PAWN_BASE_YAW;
      for (const cue of queue.current) if ('effect' in cue && !cue.started) onImpact(cue.effect);
      queue.current.length = 0;
      progress.current = 0;
    }
    const clip = queue.current[0];
    const move = clip && 'path' in clip ? clip : undefined;
    const tile = clip && 'effect' in clip ? clip : undefined;
    const preview = move?.preview;
    const previewHop = preview && samplePreviewMove(preview.plan, progress.current, preview.initialHeading);
    if (previewHop && figure.current) figure.current.rotation.y = previewHop.heading - DIORAMA_PAWN_BASE_YAW;
    const hop = previewHop ?? (move && samplePawnHop(move.path, progress.current));
    const position = hop?.position ?? tile?.spot ?? point(confirmed);
    const [x, z] = position;
    if (tracked) tracked.current = { id: player.id, position };
    model.current.position.set(x + offset[0], lift(x, z) + .105, z + offset[1]);
    if (body.current) {
      body.current.position.y = hop?.hop ?? 0;
      body.current.rotation.set(hop?.leanX ?? 0, 0, hop?.leanZ ?? 0);
      const squash = hop?.squash ?? 1;
      body.current.scale.set(1 + (1 - squash) * .48, squash, 1 + (1 - squash) * .48);
    }
    const landing = hop?.landing ?? 0;
    if (ripples.current && rippleMaterial.current) {
      ripples.current.visible = landing > 0;
      if (landing > 0) {
        ripples.current.scale.setScalar(1.52 - landing * .68);
        rippleMaterial.current.opacity = landing * .72;
      }
    }
    if (!clip) return;
    const tick = MathUtils.clamp(delta, 0, .085) * playbackRate;
    if (tile) {
      if (!tile.started) {
        tile.started = true;
        onImpact(tile.effect);
      }
      progress.current += tick;
      if (progress.current >= impactStyle[tile.effect.kind].wait) {
        queue.current.shift();
        progress.current = 0;
      }
    } else if (hop?.done) {
      queue.current.shift();
      progress.current = 0;
    } else if (move) {
      const seconds = preview?.plan.seconds ?? pawnPathSeconds(move.path.length - 1);
      progress.current = Math.min(progress.current + tick, seconds);
    }
    if (queue.current.length) invalidate();
  }, -1);

  if (!confirmed) return null;
  const [x, z] = point(confirmed);
  const position: [number, number, number] = [x + offset[0], lift(x, z) + .105, z + offset[1]];
  initialPosition.current ??= position;
  return (
    // Journey playback owns position after mount, even as the snapshot advances to the destination.
    <group ref={model} name={`pawn-${player.id}`} position={journeyMotion ? initialPosition.current : position} scale={scale}>
      {active && <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[.237, .285, 28]} />
        <meshBasicMaterial color={color} />
      </mesh>}
      <mesh ref={ripples} visible={false} position={[0, .025, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[.234, .272, 24]} />
        <meshBasicMaterial ref={rippleMaterial} color={accent} transparent opacity={0} depthWrite={false} toneMapped={false} />
      </mesh>
      <group ref={body} name="pawn-body">
        <group ref={figure} name="pawn-facing"><DioramaPawn shape={shape} primary={color} accent={accent} /></group>
      </group>
    </group>
  );
}

function FlatPawn({ node, player, events, nodes, columns, rows, columnScale, rowScale, seat, color, shape, index, onImpact, turnTowardsPath, playbackRate }: {
  node: Node; player: Player; events: VisualEvent[]; nodes: Map<string, Node>; columns: number; rows: number;
  columnScale: number; rowScale: number;
  seat: number; color?: string; shape: PawnShape; index: number; onImpact: (impact: TileImpact) => void; turnTowardsPath: boolean; playbackRate: number;
}) {
  const token = useRef<HTMLElement>(null);
  const lastEvent = useRef(events.at(-1)?.key);
  const heading = useRef<number>();
  const animation = useRef<Animation>();
  const timers = useRef(new Set<number>());
  useLayoutEffect(() => {
    const last = lastEvent.current;
    const latest = events.at(-1)?.key;
    lastEvent.current = latest;
    if (!latest || last === latest) return;
    const after = last ? events.findIndex(({ key }) => key === last) : -1;
    const target = token.current;
    const grid = target?.closest('.flat-board');
    if (!target || !grid) return;
    const cues = pawnCues(events.slice(after + 1), player.id);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const width = (grid.clientWidth - 16) / columns * columnScale, height = (grid.clientHeight - 16) / rows * rowScale;
    const keyframes: Keyframe[] = [];
    const rotation = (direction = heading.current) => direction === undefined ? '' : ` rotate(${Math.PI - direction}rad)`;
    const transform = ([x, y]: Point, hop = 0, squash = 1, direction?: number) =>
      `translate(${(x - node.x) * width}px, ${(y - node.y) * height - hop * 24}px)${rotation(direction)} scaleY(${squash})`;
    let elapsed = 0;
    for (const cue of cues) {
      if (cue.type === 'tile') {
        const spot = nodes.get(cue.impact.nodeId);
        if (!spot) continue;
        if (reducedMotion) {
          onImpact(cue.impact);
          continue;
        }
        const timer = window.setTimeout(() => {
          timers.current.delete(timer);
          onImpact(cue.impact);
        }, elapsed * 1000 / playbackRate);
        timers.current.add(timer);
        // Allow the arrival effect to read before showing a bonus move or retreat.
        if (cues.at(-1) !== cue) {
          keyframes.push({ offset: elapsed, transform: transform([spot.x, spot.y]) });
          elapsed += impactStyle[cue.impact.kind].wait;
          keyframes.push({ offset: elapsed, transform: transform([spot.x, spot.y]) });
        }
      } else {
        const path = cue.path.map((id) => nodes.get(id)).filter((n): n is Node => !!n).map(({ x, y }): Point => [x, y]);
        if (path.length < 2 || !path[0]) continue;
        const points: [Point, ...Point[]] = [path[0], ...path.slice(1)];
        const plan = turnTowardsPath ? planPreviewMove(points, heading.current) : undefined;
        if (plan && !plan.hops.length) continue;
        const seconds = plan?.seconds ?? pawnPathSeconds(points.length - 1);
        const initialHeading = heading.current ?? Math.PI;
        let sampledHeading = initialHeading;
        if (!reducedMotion) {
          const frames = plan ? Math.ceil(seconds * 30) : (points.length - 1) * 10;
          for (let frame = 0; frame <= frames; frame++) {
            const time = seconds * frame / frames;
            const directed = plan && samplePreviewMove(plan, time, initialHeading);
            // CSS interpolates angle values, even when the two values represent the same direction.
            if (directed) sampledHeading = closestEquivalentHeading(directed.heading, sampledHeading);
            const sample = directed ?? samplePawnHop(points, time);
            keyframes.push({ offset: elapsed + time, transform: transform(sample.position, sample.hop, sample.squash, directed ? sampledHeading : undefined) });
          }
          elapsed += seconds;
        }
        if (plan?.heading !== undefined) {
          heading.current = reducedMotion ? closestEquivalentHeading(plan.heading, initialHeading) : sampledHeading;
        }
      }
    }
    if (heading.current !== undefined) target.style.transform = rotation();
    if (elapsed > 0 && keyframes.length && typeof target.animate === 'function') {
      animation.current?.cancel();
      const frames = keyframes.map(({ offset, ...frame }) => ({ ...frame, offset: Math.min(1, offset! / elapsed) }));
      animation.current = target.animate(frames, { duration: elapsed * 1000 / playbackRate, fill: 'backwards' });
    }
  }, [events, nodes, player.id, columns, rows, columnScale, rowScale, node.x, node.y, onImpact, turnTowardsPath, playbackRate]);
  useEffect(() => () => {
    animation.current?.cancel();
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current.clear();
  }, []);
  return <span className="flat-pawn-slot" style={{ gridColumn: seat % columns + 1, gridRow: Math.floor(seat / columns) + 1, translate: index % 2 ? '5px 0' : '-5px 0' }}>
    <i ref={token} data-flat-pawn={player.id} data-shape={shape} style={{ background: color }} />
  </span>;
}

function FlatBoard({ snapshot, selected, appearance, earth, colors, playerAppearances, focus, zoom, pan, events, epoch, nodes, onImpact, journeyGateId, journeyMap, playbackRate }: { snapshot: GameSnapshot; selected: Set<string>; appearance?: Appearance; earth: string; colors: Map<string, string>; playerAppearances: Record<string, Appearance>; focus?: Position; zoom: number; pan: Point; events: VisualEvent[]; epoch: number; nodes: Map<string, Node>; onImpact: (impact: TileImpact) => void; journeyGateId?: string; journeyMap?: JourneyMap; playbackRate: number }) {
  const { board, state } = snapshot;
  const minX = Math.min(...board.nodes.map(({ x }) => x));
  const minY = Math.min(...board.nodes.map(({ y }) => y));
  // Some joined tracks use half-tile offsets while the fallback grid uses integer cells.
  const columnScale = board.nodes.some(({ x }) => !Number.isInteger(x - minX)) ? 2 : 1;
  const rowScale = board.nodes.some(({ y }) => !Number.isInteger(y - minY)) ? 2 : 1;
  const column = (x: number) => (x - minX) * columnScale;
  const row = (y: number) => (y - minY) * rowScale;
  const columns = column(Math.max(...board.nodes.map(({ x }) => x))) + 1;
  const rows = row(Math.max(...board.nodes.map(({ y }) => y))) + 1;
  const collected = new Set(state.journey?.collectedDiceNodeIds);
  const balanced = Boolean(journeyMap && focus);
  const grid = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState<{ width: number; height: number; boardWidth: number; boardHeight: number }>();
  useLayoutEffect(() => {
    const element = grid.current, viewport = element?.parentElement;
    if (!balanced || !element || !viewport) return;
    const measure = () => {
      const width = viewport.clientWidth, height = viewport.clientHeight;
      const boardWidth = element.offsetWidth, boardHeight = element.offsetHeight;
      setFrame((last) => last && last.width === width && last.height === height &&
        last.boardWidth === boardWidth && last.boardHeight === boardHeight ? last : { width, height, boardWidth, boardHeight });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    observer.observe(element);
    return () => observer.disconnect();
  }, [balanced]);
  const pawnX = focus ? (column(focus.x) + .5) / columns : .5;
  const pawnY = focus ? (row(focus.y) + .5) / rows : .5;
  let translate: string | undefined;
  if (balanced && frame) {
    const { width, height, boardWidth, boardHeight } = frame;
    const { top, bottom } = boardCameraInsets(width, height);
    const clearHeight = Math.max(1, height - top - bottom);
    const biasX = boardFollowShift((pawnX - .5) * boardWidth, boardWidth, width / zoom);
    const biasY = boardFollowShift((pawnY - .5) * boardHeight, boardHeight, clearHeight / zoom);
    translate = `${-biasX * zoom}px ${(top - bottom) * .5 - biasY * zoom}px`;
  }
  return <div className="flat-board" ref={grid} data-camera-framing={balanced ? 'balanced' : undefined} style={{
    gridTemplateColumns: `repeat(${columns}, 1fr)`, gridTemplateRows: `repeat(${rows}, 1fr)`,
    transform: `translate(${pan[0] * 100}cqw, ${pan[1] * 100}cqh) scale(${zoom})`, translate,
    transformOrigin: focus && !balanced ? `${pawnX * 100}% ${pawnY * 100}%` : undefined,
  }}>
    {board.nodes.map((node) => {
      const sign = signForNode(board, node, collected);
      const gate = node.id === journeyGateId;
      return <span key={node.id} data-board-node={node.id} data-passage-map={gate ? journeyMap : undefined}
        title={gate ? undefined : tileSigns[sign].label} className={selected.has(node.id) ? 'flat-tile selected' : 'flat-tile'} style={{ gridColumn: column(node.x) + 1, gridRow: row(node.y) + 1, backgroundColor: node.journeyMap === 2 ? '#273942' : '#27242a', borderBottom: `2px solid ${appearance?.board?.primary ?? earth}` }}>
        {gate ? <span className="flat-journey-passage" aria-hidden="true" /> : <TileBadge kind={sign} />}
      </span>;
    })}
    {state.players.map((player, index) => {
      const node = nodes.get(player.nodeId);
      return node && <FlatPawn key={`${epoch}-${journeyMap ?? ''}-${player.id}`} node={node} player={player} events={events} nodes={nodes} columns={columns} rows={rows}
        columnScale={columnScale} rowScale={rowScale} seat={row(node.y) * columns + column(node.x)} color={colors.get(player.id)}
        shape={pawnShape(playerAppearances[player.id]?.pawn?.id)} index={index} onImpact={onImpact} turnTowardsPath={Boolean(journeyMap)} playbackRate={playbackRate} />;
    })}
  </div>;
}

class BoardBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

export function BoardView({ snapshot, events, epoch, appearance, playerAppearances = {}, themeId = 'forest', multiplayer = false, localPlayerId, view = 'overview', zoom = 100, onZoom, onTileImpact, routes, preview = false, previewShot, atmosphere = true, effectQuality, decorative = false, scenicReplay = 0, turnLocalPawn = false, journeyGateId, playbackRate = 1 }: { scenicReplay?: number; decorative?: boolean; atmosphere?: boolean; effectQuality?: EffectQuality; preview?: boolean; previewShot?: boolean; routes: BranchOption[]; snapshot: GameSnapshot; events: VisualEvent[]; epoch: number; appearance?: Appearance; playerAppearances?: Record<string, Appearance>; themeId?: ThemeId; multiplayer?: boolean; localPlayerId?: string; view?: 'overview' | 'follow'; zoom?: number; onZoom?: (factor: number) => void; onTileImpact?: (impact: TileImpact) => void; turnLocalPawn?: boolean; journeyGateId?: string; playbackRate?: number }) {
  const { board, state } = snapshot;
  const { quality: savedQuality } = useEffectSettings();
  const quality = atmosphere ? effectQuality ?? savedQuality : 'low';
  const shadows = quality !== 'low';
  const shadowResolution = quality === 'high' ? 1024 : 512;
  const theme = boardThemes[themeId];
  const claimedDice = state.journey?.collectedDiceNodeIds;
  const collectedDice = useMemo(() => claimedDice ? new Set(claimedDice) : undefined, [claimedDice]);
  const nodes = useMemo(() => new Map(board.nodes.map((node) => [node.id, node])), [board]);
  const passage = useMemo(() => passageAt(board, journeyGateId), [board, journeyGateId]);
  const journeyMap = passage?.map;
  const finish = nodes.get(board.finishNodeId);
  const [goalX, goalZ] = finish ? point(finish) : [0, 0];
  const lift = useCallback((x: number, z: number) => terrainHeight(x, z, goalX, goalZ, themeId), [goalX, goalZ, themeId]);
  const followedPlayer = state.players.find(({ id }) => id === localPlayerId) ?? state.players.find(({ id }) => id === state.currentPlayerId);
  const followedNode = followedPlayer && nodes.get(followedPlayer.nodeId);
  const focus = previewShot === undefined && view === 'follow' ? followedNode : undefined;
  const followedPoint = useRef<{ id: string; position: Point } | null>(null);
  useLayoutEffect(() => { followedPoint.current = null; }, [epoch, board.id, journeyMap]);
  const selected = useMemo(() => new Set(routes.map(({ to }) => to)), [routes]);
  const colors = new Map(state.players.map((player, index) => [player.id, (!player.isBot || multiplayer) && playerAppearances[player.id]?.pawn &&
    (!multiplayer || playerAppearances[player.id]?.pawn?.id !== 'pawn-classic')
    ? playerAppearances[player.id]!.pawn!.primary : multiplayer ? pawnColors[index % pawnColors.length] : player.isBot ? '#b4a0ee' : '#ffbd55']));
  const surface = useRef<HTMLDivElement>(null);
  const viewCamera = useRef<OrthographicCamera | null>(null);
  const projectionVector = useRef(new Vector3());
  const atmosphereVent = useRef<AtmospherePoint | null>(null);
  const [effects, setEffects] = useState<TileImpactAnchor[]>([]);
  const impactTimers = useRef(new Set<number>());
  const impactAudio = useRef(onTileImpact);
  useLayoutEffect(() => { impactAudio.current = onTileImpact; }, [onTileImpact]);
  useEffect(() => {
    setEffects([]);
    return () => { impactTimers.current.forEach((id) => window.clearTimeout(id)); impactTimers.current.clear(); };
  }, [epoch, board.id, journeyMap]);
  const emitImpact = useCallback((impact: TileImpact) => {
    const node = nodes.get(impact.nodeId);
    if (!node) return;
    const [x, z] = point(node);
    const anchor: TileImpactAnchor = { ...impact, point: [x, lift(x, z) + .18, z], playbackRate };
    setEffects((previous) => [...previous.filter(({ key }) => key !== impact.key), anchor].slice(-8));
    impactAudio.current?.(impact);
    const id = window.setTimeout(() => {
      impactTimers.current.delete(id);
      setEffects((previous) => previous.filter(({ key }) => key !== impact.key));
    }, impactStyle[impact.kind].lifetime / playbackRate + 25);
    impactTimers.current.add(id);
  }, [nodes, lift, playbackRate]);
  const projectPoint = useCallback((position: readonly [number, number, number]) => {
    const viewport = surface.current, camera = viewCamera.current;
    if (!viewport || !camera) return undefined;
    const p = projectionVector.current.set(...position).project(camera);
    return [(p.x + 1) * viewport.clientWidth / 2, (1 - p.y) * viewport.clientHeight / 2] as const;
  }, []);
  const projectImpact = useCallback((impact: TileImpactAnchor) => projectPoint(impact.point), [projectPoint]);
  const projectBranch = useCallback((id: string) => {
    const node = nodes.get(id);
    if (!node) return undefined;
    const [x, z] = point(node);
    return projectPoint([x, lift(x, z) + .13, z]);
  }, [nodes, lift, projectPoint]);
  const zoomHandler = useRef(onZoom);
  useLayoutEffect(() => { zoomHandler.current = onZoom; }, [onZoom]);
  const [pan, setPan] = useState<Point>(centered);
  const interactivePreview = previewShot !== undefined && !decorative && !!onZoom;
  const drag = useRef<{ id: number; x: number; y: number }>();
  const touches = useRef(new Map<number, Point>());
  const pinchDistance = useRef<number>();
  const distance = () => {
    const [a, b] = touches.current.values();
    return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : undefined;
  };
  useLayoutEffect(() => {
    setPan(centered);
    drag.current = undefined;
    touches.current.clear();
    pinchDistance.current = undefined;
  }, [view, previewShot, journeyMap]);
  useEffect(() => { if (!interactivePreview && zoom <= 100) setPan(centered); }, [interactivePreview, zoom]);
  useEffect(() => {
    const el = surface.current;
    if (!el) return;
    const wheel = (event: WheelEvent) => {
      if (!zoomHandler.current || event.ctrlKey || event.metaKey || !event.deltaY) return;
      event.preventDefault();
      const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? el.clientHeight : 1);
      const steps = MathUtils.clamp(-pixels / 120, -2, 2);
      zoomHandler.current((1 + BOARD_ZOOM_STEP / 100) ** steps);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);
  const racePanLimit = Math.max(0, (zoom / 100 - 1) * (focus ? .8 : .58));
  const previewPanLimit = interactivePreview ? .45 : 0;
  const limit = previewShot === undefined ? racePanLimit : previewPanLimit;
  const clampPan = (value: number) => MathUtils.clamp(value, -limit, limit);
  const offset: Point = pan === centered || !limit ? centered : [clampPan(pan[0]), clampPan(pan[1])];
  const stopDrag = (event: PointerEvent) => {
    if (drag.current?.id === event.pointerId) drag.current = undefined;
    if (!touches.current.delete(event.pointerId)) return;
    pinchDistance.current = distance();
    if (touches.current.size === 1) {
      const [id, [x, y]] = touches.current.entries().next().value!;
      drag.current = { id, x, y };
    }
  };
  const fallback = <FlatBoard snapshot={snapshot} selected={selected} appearance={appearance} earth={theme.earth} colors={colors} playerAppearances={playerAppearances} focus={previewShot ? followedNode : focus} zoom={zoom / 100} pan={offset} events={events} epoch={epoch} nodes={nodes} onImpact={emitImpact} journeyGateId={journeyGateId} journeyMap={journeyMap} playbackRate={playbackRate} />;
  const boardDescription = interactivePreview
    ? 'Giữ chuột trái và kéo để di chuyển bản đồ. Cuộn hoặc dùng phím cộng và trừ để thu phóng.'
    : 'Cuộn, chụm hai ngón hoặc dùng phím cộng và trừ để thu phóng.';
  return <div ref={surface} className="board-render" role={decorative ? undefined : 'img'} tabIndex={decorative ? undefined : 0} aria-label={decorative ? undefined : preview ? 'Mẫu bản đồ 3D' : 'Bàn đua Dice Rush'} aria-description={decorative ? undefined : boardDescription} data-terrain-renderer="diorama" data-finish-landmark={finish && themeId === 'journey' ? 'linh-son' : undefined} data-camera-view={view} data-camera-zoom={zoom} data-can-pan={limit > 0} data-camera-pan={offset.join(',')} style={{ background: dioramaSky(themeId) }}
    data-testid={passage ? 'journey-passage-landmark' : undefined} data-node-id={passage ? journeyGateId : undefined}
    data-camera-framing={passage ? 'balanced' : undefined}
    data-effect-quality={quality}
    onKeyDown={(event) => {
      if (event.ctrlKey || event.metaKey || event.altKey || !onZoom) return;
      if (event.key !== '+' && event.key !== '=' && event.key !== '-') return;
      event.preventDefault();
      const factor = 1 + BOARD_ZOOM_STEP / 100;
      onZoom(event.key === '-' ? 1 / factor : factor);
    }}
    onPointerDown={(event) => {
      if (decorative) return;
      if (event.pointerType === 'touch') {
        if (touches.current.size >= 2) return;
        touches.current.set(event.pointerId, [event.clientX, event.clientY]);
        event.currentTarget.setPointerCapture(event.pointerId);
        pinchDistance.current = distance();
        if (touches.current.size === 2) {
          drag.current = undefined;
          return;
        }
      } else {
        if (!limit || event.button !== 0 || !event.isPrimary || touches.current.size) return;
        event.currentTarget.setPointerCapture(event.pointerId);
      }
      drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    }}
    onPointerMove={(event) => {
      if (event.pointerType === 'touch') {
        if (!touches.current.has(event.pointerId)) return;
        touches.current.set(event.pointerId, [event.clientX, event.clientY]);
        if (touches.current.size === 2) {
          const previous = pinchDistance.current, next = distance();
          pinchDistance.current = next;
          if (previous && next && previous >= 8 && next >= 8) onZoom?.(next / previous);
          return;
        }
      }
      const last = drag.current;
      if (last?.id !== event.pointerId || !limit) return;
      const dx = (event.clientX - last.x) / event.currentTarget.clientWidth;
      const dy = (event.clientY - last.y) / event.currentTarget.clientHeight;
      drag.current = { id: last.id, x: event.clientX, y: event.clientY };
      setPan(([x, y]) => [clampPan(clampPan(x) + dx), clampPan(clampPan(y) + dy)]);
    }}
    onPointerUp={stopDrag} onPointerCancel={stopDrag} onLostPointerCapture={stopDrag}>
    <BoardBoundary fallback={fallback}>
      <Canvas orthographic frameloop="demand" camera={{ near: 0.1, far: 100 }} shadows={shadows} dpr={effectResolution[quality]} fallback={fallback}>
        <BoardCamera board={board} journey={themeId === 'journey'} passage={passage} lift={lift} focus={focus} followId={followedPlayer?.id} tracked={followedPoint} zoom={zoom / 100} pan={offset} viewCamera={viewCamera} preview={preview} previewShot={previewShot} previewTarget={followedNode} playbackRate={playbackRate} />
        <ambientLight intensity={1.65} color={theme.ambient} />
        <directionalLight key={shadowResolution} position={[-3, 12, -5]} intensity={2.6} color={theme.sun} castShadow={shadows}
          shadow-mapSize={[shadowResolution, shadowResolution]} shadow-camera-left={-16} shadow-camera-right={16} shadow-camera-top={16} shadow-camera-bottom={-16} />
        <DioramaTerrain board={board} spacing={spacing} themeId={themeId} activeEdges={routes} skin={appearance?.board} atmosphereVent={atmosphereVent} passageId={journeyGateId} />
        <TileSigns3D board={board} spacing={spacing} lift={lift} selected={selected} collected={collectedDice} passageId={journeyGateId} />
        {passage && <JourneyPassageLandmark position={[passage.x, lift(passage.x, passage.z), passage.z]} angle={passage.angle} map={passage.map} />}
        {finish && (themeId === 'journey'
          ? <group position={[goalX + .57, lift(goalX + .57, goalZ + .75), goalZ + .75]}><LinhSonGate /></group>
          : <group position={[goalX + .36, lift(goalX + .36, goalZ + .46), goalZ + .46]}><FinishGate tint={appearance?.board?.primary ?? theme.earth} /></group>)}
        {state.players.map((player, index) => <Pawn key={`${epoch}-${journeyMap ?? ''}-${player.id}`} player={player} nodes={nodes} visualEvents={events} idleSpin={previewShot && decorative && player.id === followedPlayer?.id}
          turnTowardsPath={turnLocalPawn && player.id === localPlayerId} journeyMotion={Boolean(journeyMap)} playbackRate={playbackRate}
          tracked={player.id === followedPlayer?.id ? followedPoint : undefined} active={state.currentPlayerId === player.id} color={colors.get(player.id) ?? '#ffbd55'} shape={pawnShape(playerAppearances[player.id]?.pawn?.id)} accent={playerAppearances[player.id]?.pawn?.accent ?? '#fff0ca'} lift={lift} scale={multiplayer && state.players.length > 2 ? 0.78 : 1.07} offset={pawnOffset(index, state.players.length)} onImpact={emitImpact} />)}
      </Canvas>
    </BoardBoundary>
    {quality !== 'low' && <BoardAtmosphere key={themeId} theme={themeId} quality={quality} vent={atmosphereVent} project={projectPoint} scenicReplay={scenicReplay} />}
    {finish && themeId === 'journey' && <JourneyFinishLabel target={surface} goal={board.finishNodeId}
      point={[goalX + .57, lift(goalX + .57, goalZ + .75) + 1.04, goalZ + .75]} project={projectPoint} />}
    <BranchMarkers routes={routes} target={surface} project3D={projectBranch} />
    <TileImpactLayer effects={effects} target={surface} coinValue={board.tileConfig?.coinValue ?? 1} project3D={projectImpact} playerAppearances={playerAppearances} />
  </div>;
}
