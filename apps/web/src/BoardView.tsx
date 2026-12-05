import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Component, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject, type PointerEvent, type ReactNode } from 'react';
import { Group, MathUtils, Mesh, MeshBasicMaterial, OrthographicCamera, Vector3 } from 'three';
import type { Board, GameSnapshot } from '@dice-rush/shared-types';
import { samplePawnHop, pawnPathSeconds, type Point } from './movement';
import type { VisualEvent } from './match';
import type { Appearance } from './adventure/types';
import { pawnColors } from './multiplayer/types';
import { boardThemes, pawnShape, type PawnShape, type ThemeId } from './board-media/style-catalog';
import { LinhSonGate } from './board-media/JourneyTrials';
import { JourneyFinishLabel } from './board-media/JourneyFinishLabel';
import { journeySites } from './board-media/journey-sites';
import { DioramaTerrain, FinishGate, dioramaSky, terrainHeight } from './board-media/DioramaTerrain';
import { DioramaPawn } from './board-media/DioramaPawn';
import { BOARD_ZOOM_STEP } from './board-media/board-zoom';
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

const centered: Point = [0, 0];
// Separate pawns sideways in the camera view instead of stacking them along its line of sight.
function pawnOffset(index: number, count: number): Point {
  const side = index % 2 === 0 ? -.25 : .25;
  const depth = count > 2 ? (index < 2 ? -.16 : .16) : 0;
  return [-.786 * side + .618 * depth, .618 * side + .786 * depth];
}

type TrackedPawn = MutableRefObject<{ id: string; position: Point } | null>;

function BoardCamera({ board, lift, focus, followId, tracked, zoom, pan, viewCamera, journey, preview = false }: { journey: boolean; preview?: boolean; board: Board; lift: (x: number, z: number) => number; focus?: Position; followId?: string; tracked: TrackedPawn; zoom: number; pan: Point; viewCamera: MutableRefObject<OrthographicCamera | null> }) {
  const { camera, size, invalidate } = useThree();
  const lastFocus = useRef<Point>();
  const extraSites = useMemo(() => journey ? journeySites(board, spacing) : [], [board, journey]);
  useLayoutEffect(() => {
    viewCamera.current = camera as OrthographicCamera;
    return () => { viewCamera.current = null; };
  }, [camera, viewCamera]);
  useEffect(() => {
    if (!board.nodes.length || !size.width || !size.height) return;
    const x = board.nodes.map((node) => node.x);
    const y = board.nodes.map((node) => node.y);
    const center = [(Math.min(...x) + Math.max(...x)) * spacing / 2, (Math.min(...y) + Math.max(...y)) * spacing / 2];
    const orthographic = camera as OrthographicCamera;
    const setView = (x: number, y: number, z: number) => {
      camera.position.set(x - 11.6, y + 18.6, z - 14.8);
      camera.lookAt(x, y, z);
      camera.updateMatrixWorld(true);
    };
    setView(center[0], -.12, center[1]);
    const v = new Vector3();
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    // Fit the rendered diorama in camera space; a square board-space bound wastes screen area.
    for (const node of board.nodes) {
      const [x, z] = point(node);
      for (const dx of [-1.04, 1.04]) for (const dz of [-1.04, 1.04]) for (const h of [-1.77, lift(x, z) + .91]) {
        v.set(x + dx, h, z + dz).applyMatrix4(camera.matrixWorldInverse);
        minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x);
        minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y);
      }
    }
    // Exterior scenery ledges are wider than the route on the Journey skin.
    // Include their tops in overview fit without changing the race geometry.
    for (const site of extraSites) {
      const [x, y, z] = site.point;
      const spread = site.scale * 1.42;
      for (const dx of [-spread, spread]) for (const dz of [-spread, spread]) for (const h of [y-.88, y+site.scale*2.19]) {
        v.set(x + dx, h, z + dz).applyMatrix4(camera.matrixWorldInverse);
        minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x);
        minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y);
      }
    }
    if (journey) {
      const finishNode = board.nodes.find(({ id }) => id === board.finishNodeId);
      if (finishNode) {
        const [x, z] = point(finishNode);
        v.set(x+.57,lift(x+.57,z+.75)+1.52,z+.75).applyMatrix4(camera.matrixWorldInverse);
        maxY = Math.max(maxY, v.y);
      }
    }
    // Fit the route into the clear space between the floating HUD panels.
    const top = preview ? 0 : Math.min(58, size.height * .15), bottom = preview ? 0 : Math.min(size.width <= 600 ? 108 : 88, size.height * .24);
    const fit = Math.min(size.width * .94 / (maxX - minX), Math.max(1, size.height - top - bottom) * .97 / (maxY - minY));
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
    orthographic.zoom = fit * zoom;
    camera.translateX(-pan[0] * size.width / orthographic.zoom);
    camera.translateY((pan[1] * size.height + (top - bottom) * .5) / orthographic.zoom);
    camera.updateMatrixWorld(true);
    orthographic.updateProjectionMatrix();
    invalidate();
  }, [board, camera, size.width, size.height, invalidate, focus, followId, tracked, lift, zoom, pan, preview, journey, extraSites]);
  useFrame(() => {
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

function Pawn({ player, nodes, active, visualEvents, color, accent, shape, offset, lift, scale, tracked, onImpact }: { player: Player; nodes: Map<string, Node>; active: boolean; visualEvents: VisualEvent[]; color: string; accent: string; shape: PawnShape; offset: Point; lift: (x: number, z: number) => number; scale: number; tracked?: TrackedPawn; onImpact: (impact: TileImpact) => void }) {
  const model = useRef<Group>(null);
  const body = useRef<Group>(null);
  const ripples = useRef<Mesh>(null);
  const rippleMaterial = useRef<MeshBasicMaterial>(null);
  const queue = useRef<({ path: [Point, ...Point[]] } | { effect: TileImpact; spot: Point; started: boolean })[]>([]);
  const progress = useRef(0);
  const lastEvent = useRef<string | null>(visualEvents.at(-1)?.key ?? null);
  const confirmed = nodes.get(player.nodeId);
  const motionPreference = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)'), []);
  const invalidate = useThree((state) => state.invalidate);

  useLayoutEffect(() => {
    const index = visualEvents.findIndex(({ key }) => key === lastEvent.current);
    for (const cue of pawnCues(visualEvents.slice(index + 1), player.id)) {
      if (cue.type === 'move') {
        const path = cue.path.map((id) => nodes.get(id)).filter((node): node is Node => node !== undefined).map(point);
        if (path.length > 1 && path[0]) queue.current.push({ path: [path[0], ...path.slice(1)] });
      } else {
        const node = nodes.get(cue.impact.nodeId);
        if (node) queue.current.push({ effect: cue.impact, spot: point(node), started: false });
      }
    }
    lastEvent.current = visualEvents.at(-1)?.key ?? null;
    if (queue.current.length) invalidate();
  }, [visualEvents, nodes, player.id, invalidate]);

  useFrame((_, delta) => {
    if (!model.current || !confirmed) return;
    if (motionPreference.matches) {
      for (const cue of queue.current) if ('effect' in cue && !cue.started) onImpact(cue.effect);
      queue.current.length = 0;
      progress.current = 0;
    }
    const clip = queue.current[0];
    const path = clip && 'path' in clip ? clip.path : undefined;
    const tile = clip && 'effect' in clip ? clip : undefined;
    const hop = path ? samplePawnHop(path, progress.current) : undefined;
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
    const tick = MathUtils.clamp(delta, 0, .085);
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
    } else if (path) {
      progress.current = Math.min(progress.current + tick, pawnPathSeconds(path.length - 1));
    }
    if (queue.current.length) invalidate();
  }, -1);

  if (!confirmed) return null;
  const [x, z] = point(confirmed);
  return (
    <group ref={model} position={[x + offset[0], lift(x, z) + .105, z + offset[1]]} scale={scale}>
      {active && <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[.237, .285, 28]} />
        <meshBasicMaterial color={color} />
      </mesh>}
      <mesh ref={ripples} visible={false} position={[0, .025, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[.234, .272, 24]} />
        <meshBasicMaterial ref={rippleMaterial} color={accent} transparent opacity={0} depthWrite={false} toneMapped={false} />
      </mesh>
      <group ref={body}><DioramaPawn shape={shape} primary={color} accent={accent} /></group>
    </group>
  );
}

function FlatPawn({ node, player, events, nodes, columns, rows, seat, color, shape, index, onImpact }: {
  node: Node; player: Player; events: VisualEvent[]; nodes: Map<string, Node>; columns: number; rows: number;
  seat: number; color?: string; shape: PawnShape; index: number; onImpact: (impact: TileImpact) => void;
}) {
  const token = useRef<HTMLElement>(null);
  const lastEvent = useRef(events.at(-1)?.key);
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
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (const cue of cues) if (cue.type === 'tile') onImpact(cue.impact);
      return;
    }
    const width = (grid.clientWidth - 16) / columns, height = (grid.clientHeight - 16) / rows;
    const keyframes: Keyframe[] = [];
    const transform = ([x, y]: Point, hop = 0, squash = 1) =>
      `translate(${(x - node.x) * width}px, ${(y - node.y) * height - hop * 24}px) scaleY(${squash})`;
    let elapsed = 0;
    for (const cue of cues) {
      if (cue.type === 'tile') {
        const spot = nodes.get(cue.impact.nodeId);
        if (!spot) continue;
        const timer = window.setTimeout(() => {
          timers.current.delete(timer);
          onImpact(cue.impact);
        }, elapsed * 1000);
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
        const seconds = pawnPathSeconds(points.length - 1), frames = (points.length - 1) * 10;
        for (let frame = 0; frame <= frames; frame++) {
          const time = seconds * frame / frames;
          const sample = samplePawnHop(points, time);
          keyframes.push({ offset: elapsed + time, transform: transform(sample.position, sample.hop, sample.squash) });
        }
        elapsed += seconds;
      }
    }
    if (elapsed > 0 && keyframes.length && typeof target.animate === 'function') {
      animation.current?.cancel();
      const frames = keyframes.map(({ offset, ...frame }) => ({ ...frame, offset: Math.min(1, offset! / elapsed) }));
      animation.current = target.animate(frames, { duration: elapsed * 1000, fill: 'backwards' });
    }
  }, [events, nodes, player.id, columns, rows, node.x, node.y, onImpact]);
  useEffect(() => () => {
    animation.current?.cancel();
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current.clear();
  }, []);
  return <span className="flat-pawn-slot" style={{ gridColumn: seat % columns + 1, gridRow: Math.floor(seat / columns) + 1, translate: index % 2 ? '5px 0' : '-5px 0' }}>
    <i ref={token} data-flat-pawn={player.id} data-shape={shape} style={{ background: color }} />
  </span>;
}

function FlatBoard({ snapshot, selected, appearance, earth, colors, playerAppearances, focus, zoom, pan, events, epoch, nodes, onImpact }: { snapshot: GameSnapshot; selected: Set<string>; appearance?: Appearance; earth: string; colors: Map<string, string>; playerAppearances: Record<string, Appearance>; focus?: Position; zoom: number; pan: Point; events: VisualEvent[]; epoch: number; nodes: Map<string, Node>; onImpact: (impact: TileImpact) => void }) {
  const { board, state } = snapshot;
  const minX = Math.min(...board.nodes.map(({ x }) => x));
  const minY = Math.min(...board.nodes.map(({ y }) => y));
  const columns = Math.max(...board.nodes.map(({ x }) => x)) - minX + 1;
  const rows = Math.max(...board.nodes.map(({ y }) => y)) - minY + 1;
  return <div className="flat-board" style={{ gridTemplateColumns: `repeat(${columns}, 1fr)`, gridTemplateRows: `repeat(${rows}, 1fr)`, transform: `translate(${pan[0] * 100}cqw, ${pan[1] * 100}cqh) scale(${zoom})`, ...(focus && { transformOrigin: `${((focus.x - minX + .5) / columns) * 100}% ${((focus.y - minY + .5) / rows) * 100}%` }) }}>
    {board.nodes.map((node) => (
      <span key={node.id} data-board-node={node.id} title={tileSigns[signForNode(board, node)].label} className={selected.has(node.id) ? 'flat-tile selected' : 'flat-tile'} style={{ gridColumn: node.x - minX + 1, gridRow: node.y - minY + 1, backgroundColor: '#27242a', borderBottom: `2px solid ${appearance?.board?.primary ?? earth}` }}>
        <TileBadge kind={signForNode(board, node)} />
      </span>
    ))}
    {state.players.map((player, index) => {
      const node = nodes.get(player.nodeId);
      return node && <FlatPawn key={`${epoch}-${player.id}`} node={node} player={player} events={events} nodes={nodes} columns={columns} rows={rows}
        seat={(node.y - minY) * columns + node.x - minX} color={colors.get(player.id)}
        shape={pawnShape(playerAppearances[player.id]?.pawn?.id)} index={index} onImpact={onImpact} />;
    })}
  </div>;
}

class BoardBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

export function BoardView({ snapshot, events, epoch, appearance, playerAppearances = {}, themeId = 'forest', multiplayer = false, localPlayerId, view = 'overview', zoom = 100, onZoom, onTileImpact, routes, preview = false, atmosphere = true, decorative = false, scenicReplay = 0 }: { scenicReplay?: number; decorative?: boolean; atmosphere?: boolean; preview?: boolean; routes: BranchOption[]; snapshot: GameSnapshot; events: VisualEvent[]; epoch: number; appearance?: Appearance; playerAppearances?: Record<string, Appearance>; themeId?: ThemeId; multiplayer?: boolean; localPlayerId?: string; view?: 'overview' | 'follow'; zoom?: number; onZoom?: (factor: number) => void; onTileImpact?: (impact: TileImpact) => void }) {
  const { board, state } = snapshot;
  const theme = boardThemes[themeId];
  const nodes = useMemo(() => new Map(board.nodes.map((node) => [node.id, node])), [board]);
  const finish = nodes.get(board.finishNodeId);
  const [goalX, goalZ] = finish ? point(finish) : [0, 0];
  const lift = useCallback((x: number, z: number) => terrainHeight(x, z, goalX, goalZ, themeId), [goalX, goalZ, themeId]);
  const followedPlayer = state.players.find(({ id }) => id === localPlayerId) ?? state.players.find(({ id }) => id === state.currentPlayerId);
  const focus = view === 'follow' && followedPlayer ? nodes.get(followedPlayer.nodeId) : undefined;
  const followedPoint = useRef<{ id: string; position: Point } | null>(null);
  useLayoutEffect(() => { followedPoint.current = null; }, [epoch, board.id]);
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
  }, [epoch, board.id]);
  const emitImpact = useCallback((impact: TileImpact) => {
    const node = nodes.get(impact.nodeId);
    if (!node) return;
    const [x, z] = point(node);
    const anchor: TileImpactAnchor = { ...impact, point: [x, lift(x, z) + .18, z] };
    setEffects((previous) => [...previous.filter(({ key }) => key !== impact.key), anchor].slice(-8));
    impactAudio.current?.(impact);
    const id = window.setTimeout(() => {
      impactTimers.current.delete(id);
      setEffects((previous) => previous.filter(({ key }) => key !== impact.key));
    }, impactStyle[impact.kind].lifetime + 25);
    impactTimers.current.add(id);
  }, [nodes, lift]);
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
  useEffect(() => { zoomHandler.current = onZoom; }, [onZoom]);
  const [pan, setPan] = useState<Point>(centered);
  const drag = useRef<{ id: number; x: number; y: number }>();
  const touches = useRef(new Map<number, Point>());
  const pinchDistance = useRef<number>();
  const distance = () => {
    const [a, b] = touches.current.values();
    return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : undefined;
  };
  useEffect(() => {
    setPan(centered);
    drag.current = undefined;
    touches.current.clear();
    pinchDistance.current = undefined;
  }, [view]);
  useEffect(() => { if (zoom <= 100) setPan(centered); }, [zoom]);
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
  const limit = Math.max(0, (zoom / 100 - 1) * (focus ? .8 : .58));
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
  const fallback = <FlatBoard snapshot={snapshot} selected={selected} appearance={appearance} earth={theme.earth} colors={colors} playerAppearances={playerAppearances} focus={focus} zoom={zoom / 100} pan={offset} events={events} epoch={epoch} nodes={nodes} onImpact={emitImpact} />;
  return <div ref={surface} className="board-render" role={decorative ? undefined : 'img'} tabIndex={decorative ? undefined : 0} aria-label={decorative ? undefined : preview ? 'Mẫu bản đồ 3D' : 'Bàn đua Dice Rush'} aria-description={decorative ? undefined : 'Cuộn, chụm hai ngón hoặc dùng phím cộng và trừ để thu phóng.'} data-terrain-renderer="diorama" data-finish-landmark={themeId === 'journey' ? 'linh-son' : undefined} data-camera-view={view} data-camera-zoom={zoom} data-can-pan={zoom > 100} data-camera-pan={offset.join(',')} style={{ background: dioramaSky(themeId) }}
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
      <Canvas orthographic frameloop="demand" camera={{ near: 0.1, far: 100 }} shadows dpr={[1, 1.6]} fallback={fallback}>
        <BoardCamera board={board} journey={themeId === 'journey'} lift={lift} focus={focus} followId={followedPlayer?.id} tracked={followedPoint} zoom={zoom / 100} pan={offset} viewCamera={viewCamera} preview={preview} />
        <ambientLight intensity={1.65} color={theme.ambient} />
        <directionalLight position={[-3, 12, -5]} intensity={2.6} color={theme.sun} castShadow shadow-mapSize={[1024, 1024]} shadow-camera-left={-16} shadow-camera-right={16} shadow-camera-top={16} shadow-camera-bottom={-16} />
        <DioramaTerrain board={board} spacing={spacing} themeId={themeId} activeEdges={routes} skin={appearance?.board} atmosphereVent={atmosphereVent} />
        <TileSigns3D board={board} spacing={spacing} lift={lift} selected={selected} />
        {finish && (themeId === 'journey'
          ? <group position={[goalX + .57, lift(goalX + .57, goalZ + .75), goalZ + .75]}><LinhSonGate /></group>
          : <group position={[goalX + .36, lift(goalX + .36, goalZ + .46), goalZ + .46]}><FinishGate tint={appearance?.board?.primary ?? theme.earth} /></group>)}
        {state.players.map((player, index) => <Pawn key={`${epoch}-${player.id}`} player={player} nodes={nodes} visualEvents={events}
          tracked={player.id === followedPlayer?.id ? followedPoint : undefined} active={state.currentPlayerId === player.id} color={colors.get(player.id) ?? '#ffbd55'} shape={pawnShape(playerAppearances[player.id]?.pawn?.id)} accent={playerAppearances[player.id]?.pawn?.accent ?? '#fff0ca'} lift={lift} scale={multiplayer && state.players.length > 2 ? 0.78 : 1.07} offset={pawnOffset(index, state.players.length)} onImpact={emitImpact} />)}
      </Canvas>
    </BoardBoundary>
    {atmosphere && <BoardAtmosphere key={themeId} theme={themeId} vent={atmosphereVent} project={projectPoint} scenicReplay={scenicReplay} />}
    {finish && themeId === 'journey' && <JourneyFinishLabel target={surface} goal={board.finishNodeId}
      point={[goalX + .57, lift(goalX + .57, goalZ + .75) + 1.04, goalZ + .75]} project={projectPoint} />}
    <BranchMarkers routes={routes} target={surface} project3D={projectBranch} />
    <TileImpactLayer effects={effects} target={surface} coinValue={board.tileConfig?.coinValue ?? 1} project3D={projectImpact} playerAppearances={playerAppearances} />
  </div>;
}
