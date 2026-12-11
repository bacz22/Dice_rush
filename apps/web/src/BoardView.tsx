import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Component, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject, type PointerEvent, type ReactNode } from 'react';
import { Group, MathUtils, Mesh, MeshBasicMaterial, Object3D, OrthographicCamera, Vector3, type DirectionalLight } from 'three';
import type { Board, GameSnapshot, JourneyMap } from '@dice-rush/shared-types';
import { closestEquivalentHeading, planPreviewMove, samplePreviewMove, samplePawnHop, pawnPathSeconds, type Point } from './movement';
import type { VisualEvent } from './match';
import type { Appearance } from './adventure/types';
import { type EffectQuality, useEffectSettings } from './effect-settings/preferences';
import { pawnColors } from './multiplayer/types';
import { boardThemes, pawnShape, type PawnShape, type ThemeId } from './board-media/style-catalog';
import { LinhSonGate } from './board-media/JourneyTrials';
import { JourneyPassageLandmark } from './board-media/JourneyPassageLandmark';
import { resolveStartHousePlacement, StartHouseLandmark, type StartHousePlacement } from './board-media/StartHouseLandmark';
import { ForestLivingWorld } from './board-media/ForestLivingWorld';
import { ValleyHighScenery } from './board-media/ValleyHighScenery';
import { computeForestIslandBounds, computeForestWaterfalls, forestIslandOrganic } from './board-media/forest-world';
import { createFrostLayout, isStandaloneFrost, type FrostLayout } from './board-media/frost-terrain';
import { createFrostWorld, FrostOutlands, type FrostWorld } from './board-media/FrostOutlands';
import { createCanyonLandscape, type CanyonLandscape } from './board-media/CanyonIsland';
import { CanyonScenery } from './board-media/CanyonScenery';
import canyonSkyImage from './board-media/canyon-sky.webp';
import { EmberScenery, EmberToriiGate } from './board-media/EmberScenery';
import { DragonFinishGate } from './board-media/DragonFinishGate';
import { DragonScenery } from './board-media/DragonScenery';
import { FutureScenery } from './board-media/FutureScenery';
import { TetScenery } from './board-media/TetScenery';
import { journeySites } from './board-media/journey-sites';
import { DioramaTerrain, FinishGate, dioramaSky, finishGateFoundation, terrainHeight } from './board-media/DioramaTerrain';
import { DIORAMA_PAWN_BASE_YAW, DioramaPawn } from './board-media/DioramaPawn';
import { BOARD_ZOOM_STEP, clampBoardZoom, journeyPanLimit, PREVIEW_FOCUSED_ZOOM } from './board-media/board-zoom';
import { boardCameraInsets, boardFollowShift } from './board-media/board-camera-framing';
import './board-media/board-camera-framing.css';
import { TileSigns3D } from './board-media/TileSigns3D';
import { TileBorders3D } from './board-media/TileBorders3D';
import { DinoScenery } from './board-media/DinoScenery';
import { TileScenery3D } from './board-media/TileScenery3D';
import { FloatingTileItems3D } from './board-media/FloatingTileItems3D';
import { resolveFloatingTileItems, resolveGroundTilePlacements } from './board-media/floating-tile-items';
import { findNearestBoardItem, resolveInspectableBoardItems } from './board-media/tile-item-info';
import { TileItemTooltip } from './board-media/TileItemTooltip';
import { TileImpact3D } from './board-media/TileImpact3D';
import { JourneyScenery } from './board-media/JourneyScenery';
import { FrostScenery } from './board-media/FrostScenery';
import { ForestScenery } from './board-media/ForestScenery';
import { FrostFinishGate } from './board-media/FrostLandmarks';
import { JourneyPilgrims, findPilgrimSite } from './board-media/JourneyPilgrims';
import { resolveEffectTileScenery } from './board-media/tile-scenery';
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
const orbitSweep = .87;
const shotMilliseconds = 1200;
const shotZoom = PREVIEW_FOCUSED_ZOOM / 100;
const journeyFramingMilliseconds = 850;
const followHeight = 11.4;
const journeyFollowHeight = 9.7;
const fullTurn = 2 * Math.PI;
const effectResolution: Record<EffectQuality, [number, number]> = { high: [1, 1.6], medium: [1, 1.25], low: [1, 1] };

const centered: Point = [0, 0];
const valleySky = 'radial-gradient(ellipse at 17% 13%, #e6e4b899, transparent 45%), linear-gradient(153deg, #93b5a8, #5b8c91 55%, #2d5f68)';
const canyonSky = `url("${canyonSkyImage}") center / cover no-repeat, radial-gradient(ellipse at 20% 0%, #fff1bc82, transparent 44%), radial-gradient(ellipse at 80% 99%, #fff5dba3, transparent 53%), linear-gradient(155deg, #387db0, #65b0d1 54%, #adcfda)`;
// Separate pawns sideways in the camera view instead of stacking them along its line of sight.
function pawnOffset(index: number, count: number): Point {
  const side = index % 2 === 0 ? -.25 : .25;
  const depth = count > 2 ? (index < 2 ? -.16 : .16) : 0;
  return [-.786 * side + .618 * depth, .618 * side + .786 * depth];
}

type TrackedPawn = MutableRefObject<{ id: string; position: Point } | null>;
type PanMove = { x: number; y: number; limit: number };
type CameraAction = { type: 'zoom'; factor: number } | { type: 'pan'; move: PanMove };
type CameraInput = { frame?: number; actions: CameraAction[] };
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

function frameGeometry(board: Board, lift: (x: number, z: number) => number, sites: ReturnType<typeof journeySites>, journey: boolean, passage?: Passage, startHouse?: StartHousePlacement | null, forestIsland = false, richValley = false, frostLayout?: FrostLayout, frostWorld?: FrostWorld, canyonLandscape?: CanyonLandscape): FrameGeometry {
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
    addBounds(x, z, 1.04, startHouse ? -2.25 : -1.77, lift(x, z) + .91);
  }
  if (frostLayout) {
    const { outline, lakeY, citadel } = frostLayout;
    for (const [x, z] of outline) {
      perimeter.push(new Vector3(x, lakeY - .56, z), new Vector3(x, lakeY + .66, z));
    }
    const [x, y, z] = citadel.position;
    addBounds(x, z, 1.18 * citadel.scale, y, y + 2.58 * citadel.scale);
  }
  if (canyonLandscape) {
    for (const [x, y, z] of canyonLandscape.cameraBounds) perimeter.push(new Vector3(x, y, z));
    if (canyonLandscape.style === 'canyon') {
      const finish = board.nodes.find(({ id }) => id === board.finishNodeId);
      if (finish) {
        const [x, z] = point(finish), y = lift(x, z);
        addBounds(x, z, 1.43, y, y + 1.96);
      }
      for (const [x, y, z] of canyonLandscape.outline) {
        if (y > 1.45) perimeter.push(new Vector3(x, y + 1.47, z));
      }
    }
  }
  if (frostWorld) {
    const { center: [cx, cz], lakeY, rim, ridges, icefall, yeti, patrol } = frostWorld;
    for (const [x, y, z] of rim) {
      perimeter.push(new Vector3(x, y, z), new Vector3(cx + (x - cx) * .84, lakeY - 1.60, cz + (z - cz) * .84));
    }
    for (const { x, y, z, radius, height } of ridges) {
      perimeter.push(new Vector3(x + radius * .25, y + height, z + .15));
    }
    for (const [x, y, z] of icefall) perimeter.push(new Vector3(x, y, z));
    if (patrol.length) {
      for (let i = 0; i < patrol.length; i += 6) {
        const [x, y, z] = patrol[i];
        addBounds(x, z, .80, y, y + 1.69);
      }
    } else if (yeti) {
      addBounds(yeti[0], yeti[2], .80, yeti[1], yeti[1] + 1.65);
    }
  }
  if (forestIsland && board.nodes.length) {
    const bounds = computeForestIslandBounds(board, spacing);
    if (richValley) {
      for (let index = 0; index < 24; index++) {
        const angle = index * fullTurn / 24;
        const radius = forestIslandOrganic(angle);
        const x = Math.cos(angle) * bounds.islandWide * radius;
        const z = Math.sin(angle) * bounds.islandTall * radius;
        perimeter.push(new Vector3(bounds.mx + 1.12 * x, -.75, bounds.mz + 1.12 * z));
        perimeter.push(new Vector3(bounds.mx + .92 * x, 2.62, bounds.mz + .92 * z));
        perimeter.push(new Vector3(bounds.mx + .76 * x, -3.45, bounds.mz + .76 * z));
      }
      for (const { rimX, rimZ, ux, uz, baseY } of computeForestWaterfalls(bounds)) {
        addBounds(rimX + ux * .56, rimZ + uz * .56, .55, baseY - .12, baseY + .12);
      }
    } else {
      const rx = bounds.islandWide * .92;
      const rz = bounds.islandTall * .92;
      for (const dx of [-rx, rx]) for (const dz of [-rz, rz]) for (const h of [-2.68, .92]) {
        perimeter.push(new Vector3(bounds.mx + dx, h, bounds.mz + dz));
      }
    }
  }
  if (startHouse) {
    const [hx, hy, hz] = startHouse.position;
    addBounds(hx, hz, .75, hy - .35, hy + 1.02);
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

function BoardCamera({ board, lift, focus, followId, tracked, zoom, pan, viewCamera, journey, activeJourney, passage, startHouse, forestIsland = false, richValley = false, frostLayout, frostWorld, canyonLandscape, preview = false, previewShot, previewTarget, playbackRate, entryOrbit }: { journey: boolean; activeJourney: boolean; passage?: Passage; startHouse?: StartHousePlacement | null; forestIsland?: boolean; richValley?: boolean; frostLayout?: FrostLayout; frostWorld?: FrostWorld; canyonLandscape?: CanyonLandscape; preview?: boolean; board: Board; lift: (x: number, z: number) => number; focus?: Position; followId?: string; tracked: TrackedPawn; zoom: number; pan: Point; viewCamera: MutableRefObject<OrthographicCamera | null>; previewShot?: boolean; previewTarget?: Position; playbackRate: number; entryOrbit?: boolean }) {
  const { camera, size, invalidate } = useThree();
  const lastFocus = useRef<Point>();
  const previewOverview = useRef<{ target: Vector3; zoom: number }>();
  const hasEntryOrbit = entryOrbit !== undefined;
  const initialShot = hasEntryOrbit ? 1 : 0;
  const waitingForFirstFrame = useRef(hasEntryOrbit);
  const shotProgress = useRef(initialShot);
  const shot = useRef<{ start?: number; from: number; to: number }>({ from: initialShot, to: initialShot });
  const targetFollowHeight = activeJourney ? journeyFollowHeight : followHeight;
  const appliedFraming = useRef({ zoom, height: targetFollowHeight });
  const framingTransition = useRef<{ start: number; zoom: number; height: number }>();
  const wasActiveJourney = useRef(activeJourney);
  const cameraPoint = useRef(new Vector3());
  const followBounds = useRef<{ geometry: FrameGeometry; blend: number; height: number; bounds: FrameBounds }>();
  const followShift = useRef<Point>(centered);
  const cinematic = previewShot !== undefined || hasEntryOrbit;
  const fitZoom = cinematic ? 1 : zoom;
  const fitPan = cinematic ? centered : pan;
  const overviewHeight = canyonLandscape?.style === 'canyon' ? 19.3 : canyonLandscape ? 15.7 : richValley ? 14.6 : overviewOffset[1];
  const reducedMotion = useMemo(() => cinematic ? window.matchMedia('(prefers-reduced-motion: reduce)') : undefined, [cinematic]);
  const extraSites = useMemo(() => journey ? journeySites(board, spacing) : [], [board, journey]);
  const geometry = useMemo(() => frameGeometry(board, lift, extraSites, journey, passage, startHouse, forestIsland, richValley, frostLayout, frostWorld, canyonLandscape),
    [board, lift, extraSites, journey, passage, startHouse, forestIsland, richValley, frostLayout, frostWorld, canyonLandscape]);
  const { top, bottom } = boardCameraInsets(size.width, size.height, preview);
  const usableHeight = Math.max(1, size.height - top - bottom);
  useLayoutEffect(() => {
    viewCamera.current = camera as OrthographicCamera;
    return () => { viewCamera.current = null; };
  }, [camera, viewCamera]);
  useLayoutEffect(() => {
    if (!cinematic) return;
    const to = hasEntryOrbit ? Number(!entryOrbit) : Number(Boolean(previewShot));
    shot.current = { start: hasEntryOrbit ? undefined : performance.now(), from: shotProgress.current, to };
    invalidate();
  }, [cinematic, entryOrbit, hasEntryOrbit, previewShot, invalidate]);
  useLayoutEffect(() => {
    if (wasActiveJourney.current === activeJourney) return;
    wasActiveJourney.current = activeJourney;
    framingTransition.current = { ...appliedFraming.current, start: performance.now() };
    invalidate();
  }, [activeJourney, invalidate]);
  useLayoutEffect(() => { if (cinematic) invalidate(); }, [cinematic, invalidate, pan, zoom]);
  useLayoutEffect(() => { followShift.current = centered; }, [board]);
  useEffect(() => {
    if (!board.nodes.length || !size.width || !size.height) return;
    const { center } = geometry;
    const orthographic = camera as OrthographicCamera;
    const setView = (x: number, y: number, z: number) => {
      camera.position.set(x + overviewOffset[0], y + overviewHeight, z + overviewOffset[2]);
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
    if (cinematic) previewOverview.current = { target: camera.position.clone().sub(new Vector3(overviewOffset[0], overviewHeight, overviewOffset[2])), zoom: orthographic.zoom };
    invalidate();
  }, [board, camera, size.width, size.height, invalidate, focus, followId, tracked, lift, fitZoom, fitPan, cinematic, geometry, overviewHeight, top, bottom, usableHeight]);
  useFrame((_, delta) => {
    const overview = previewOverview.current;
    if (cinematic && overview && (previewTarget || hasEntryOrbit)) {
      const now = performance.now();
      const currentShot = shot.current;
      // Present the initial preview frame before timing the orbit, including when shader setup is slow.
      if (!waitingForFirstFrame.current) currentShot.start ??= now;
      waitingForFirstFrame.current = false;
      const { from, to } = currentShot;
      const elapsed = Math.min(1, (now - (currentShot.start ?? now)) / shotMilliseconds);
      const skipMotion = reducedMotion?.matches;
      shotProgress.current = skipMotion ? (hasEntryOrbit ? 0 : to) : MathUtils.lerp(from, to, elapsed);
      if (skipMotion && entryOrbit) currentShot.from = 0;
      const movingShot = !skipMotion && shotProgress.current !== to;
      const blend = MathUtils.smoothstep(shotProgress.current, 0, 1);
      const transition = framingTransition.current;
      const framingProgress = transition && !reducedMotion?.matches ? MathUtils.smoothstep(now - transition.start, 0, journeyFramingMilliseconds) : 1;
      const appliedZoom = transition ? MathUtils.lerp(transition.zoom, zoom, framingProgress) : zoom;
      const appliedHeight = transition ? MathUtils.lerp(transition.height, targetFollowHeight, framingProgress) : targetFollowHeight;
      appliedFraming.current.zoom = appliedZoom;
      appliedFraming.current.height = appliedHeight;
      if (framingProgress === 1) framingTransition.current = undefined;
      const latest = tracked.current;
      const [pawnX, pawnZ] = latest && latest.id === followId ? latest.position : previewTarget ? point(previewTarget) : geometry.center;
      const azimuth = orbitAzimuth + orbitSweep * blend;
      const height = MathUtils.lerp(overviewHeight, appliedHeight, blend);
      const orthographic = camera as OrthographicCamera;
      if (passage || hasEntryOrbit) {
        const [x, z] = geometry.center;
        orthographic.position.set(x + Math.sin(azimuth) * orbitRadius, -.12 + height, z + Math.cos(azimuth) * orbitRadius);
        orthographic.lookAt(x, -.12, z);
        orthographic.updateMatrixWorld(true);
        const cached = followBounds.current;
        const bounds = cached?.geometry === geometry && cached.blend === blend && cached.height === height
          ? cached.bounds : projectFrame(geometry, orthographic, cameraPoint.current);
        followBounds.current = { geometry, blend, height, bounds };
        const spanX = bounds.maxX - bounds.minX, spanY = bounds.maxY - bounds.minY;
        const centerX = (bounds.minX + bounds.maxX) / 2, centerY = (bounds.minY + bounds.maxY) / 2;
        const zoomedFit = Math.min(size.width * .94 / spanX, usableHeight * .97 / spanY) * appliedZoom;
        const pawn = cameraPoint.current.set(pawnX, lift(pawnX, pawnZ) + .32, pawnZ).applyMatrix4(orthographic.matrixWorldInverse);
        const targetX = hasEntryOrbit ? 0 : blend * boardFollowShift(pawn.x - centerX, spanX, size.width / zoomedFit);
        const targetY = hasEntryOrbit ? 0 : blend * boardFollowShift(pawn.y - centerY, spanY, usableHeight / zoomedFit);
        const damp = (current: number, target: number) => reducedMotion?.matches || blend === 0 || Math.abs(current - target) < .002
          ? target : MathUtils.damp(current, target, 13, Math.min(delta, .1) * playbackRate);
        const biasX = damp(followShift.current[0], targetX), biasY = damp(followShift.current[1], targetY);
        followShift.current = [biasX, biasY];
        orthographic.zoom = zoomedFit;
        orthographic.translateX(centerX + biasX - pan[0] * size.width / zoomedFit);
        orthographic.translateY(centerY + biasY + (pan[1] * size.height + (top - bottom) * .5) / zoomedFit);
        orthographic.updateProjectionMatrix();
        orthographic.updateMatrixWorld(true);
        if (movingShot || framingProgress < 1 || biasX !== targetX || biasY !== targetY) invalidate();
        return;
      }
      const x = MathUtils.lerp(overview.target.x, pawnX, blend);
      const y = MathUtils.lerp(overview.target.y, lift(pawnX, pawnZ) + .32, blend);
      const z = MathUtils.lerp(overview.target.z, pawnZ, blend);
      orthographic.position.set(x + Math.sin(azimuth) * orbitRadius, y + height, z + Math.cos(azimuth) * orbitRadius);
      orthographic.lookAt(x, y, z);
      const framing = appliedZoom / (previewShot ? shotZoom : 1);
      const effectiveZoom = clampBoardZoom(MathUtils.lerp(1, shotZoom, blend) * framing * 100) / 100;
      orthographic.zoom = overview.zoom * effectiveZoom;
      orthographic.translateX(-pan[0] * size.width / orthographic.zoom);
      orthographic.translateY(pan[1] * size.height / orthographic.zoom);
      orthographic.updateProjectionMatrix();
      orthographic.updateMatrixWorld(true);
      if (movingShot || framingProgress < 1) invalidate();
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

function ValleyLighting({ board, shadows, shadowSize, shadowRadius = 2.2, sun, revision }: {
  board: Board; shadows: boolean; shadowSize: number; shadowRadius?: number; sun: MutableRefObject<DirectionalLight | null>; revision: number;
}) {
  const invalidate = useThree((state) => state.invalidate);
  useLayoutEffect(() => {
    if (!sun.current || !shadows) return;
    // The light and terrain do not move when the camera pans or zooms.
    sun.current.shadow.needsUpdate = true;
    invalidate();
  }, [board, invalidate, revision, shadows, shadowSize, sun]);
  const { target, extent } = useMemo(() => {
    const bounds = computeForestIslandBounds(board, spacing);
    const target = new Object3D();
    target.position.set(bounds.mx, -.25, bounds.mz);
    return { target, extent: Math.hypot(bounds.islandWide, bounds.islandTall) * 1.17 };
  }, [board]);
  return <>
    <primitive object={target} />
    <hemisphereLight color="#d5ecfb" groundColor="#546a51" intensity={1.1} />
    <directionalLight key={shadowSize} ref={sun} position={[target.position.x + 9.5, 10.2, target.position.z - 10.6]}
      target={target} color="#ffe8b5" intensity={3.55} castShadow={shadows} shadow-mapSize={[shadowSize, shadowSize]} shadow-radius={shadowRadius}
      shadow-autoUpdate={false}
      shadow-camera-left={-extent} shadow-camera-right={extent} shadow-camera-top={extent} shadow-camera-bottom={-extent}
      shadow-camera-near={.6} shadow-camera-far={48} shadow-normalBias={.049} shadow-bias={-.00014} />
    <directionalLight position={[target.position.x - 8, 5.8, target.position.z + 6]} target={target} color="#a0c9ef" intensity={.36} />
  </>;
}

function AmbientBoardFrames({ framesPerSecond }: { framesPerSecond: number }) {
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    // Keep ambient motion separate from the frames requested by camera and race actions.
    const pulse = window.setInterval(() => {
      if (!document.hidden) invalidate();
    }, 1000 / framesPerSecond);
    return () => window.clearInterval(pulse);
  }, [framesPerSecond, invalidate]);
  return null;
}

type PawnMove = {
  path: [Point, ...Point[]];
  preview?: { plan: ReturnType<typeof planPreviewMove>; initialHeading: number };
};

function Pawn({ player, nodes, active, visualEvents, color, accent, shape, offset, lift, scale, tracked, onImpact, refreshShadow, idleSpin = false, turnTowardsPath = false, journeyMotion = false, playbackRate }: { player: Player; nodes: Map<string, Node>; active: boolean; visualEvents: VisualEvent[]; color: string; accent: string; shape: PawnShape; offset: Point; lift: (x: number, z: number) => number; scale: number; tracked?: TrackedPawn; onImpact: (impact: TileImpact) => void; refreshShadow?: () => void; idleSpin?: boolean; turnTowardsPath?: boolean; journeyMotion?: boolean; playbackRate: number }) {
  const model = useRef<Group>(null);
  const initialPosition = useRef<[number, number, number]>();
  const body = useRef<Group>(null);
  const figure = useRef<Group>(null);
  const queuedHeading = useRef<number>();
  const shadowPosition = useRef<Point>();
  const ripples = useRef<Mesh>(null);
  const rippleMaterial = useRef<MeshBasicMaterial>(null);
  const queue = useRef<(PawnMove | { effect: TileImpact; spot: Point; started: boolean })[]>([]);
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
    if (motionPreference.matches) {
      if (figure.current && queuedHeading.current !== undefined) figure.current.rotation.y = queuedHeading.current - DIORAMA_PAWN_BASE_YAW;
      for (const cue of queue.current) if ('effect' in cue && !cue.started) onImpact(cue.effect);
      queue.current.length = 0;
      progress.current = 0;
    }
    const clip = queue.current[0];
    if (!clip && idleSpin && figure.current) {
      figure.current.rotation.y = (figure.current.rotation.y - Math.min(delta, .085) * fullTurn / 10) % fullTurn;
    }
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
    // Follow the rendered pawn, including snap-to-position moves in reduced motion.
    if (refreshShadow && (clip || shadowPosition.current?.[0] !== x || shadowPosition.current?.[1] !== z)) {
      shadowPosition.current = position;
      refreshShadow();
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

function FlatPawn({ node, player, events, nodes, columns, rows, columnScale, rowScale, seat, color, shape, index, splitSeats, onImpact, turnTowardsPath, playbackRate }: {
  node: Node; player: Player; events: VisualEvent[]; nodes: Map<string, Node>; columns: number; rows: number;
  columnScale: number; rowScale: number;
  seat: number; color?: string; shape: PawnShape; index: number; splitSeats: boolean; onImpact: (impact: TileImpact) => void; turnTowardsPath: boolean; playbackRate: number;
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
  const side = index % 2 ? 5 : -5;
  const depth = splitSeats ? (index < 2 ? -5 : 5) : 0;
  return <span className="flat-pawn-slot" style={{ gridColumn: seat % columns + 1, gridRow: Math.floor(seat / columns) + 1, translate: `${side}px ${depth}px` }}>
    <i ref={token} data-flat-pawn={player.id} data-shape={shape} style={{ background: color }} />
  </span>;
}

function FlatBoard({ snapshot, selected, appearance, earth, colors, playerAppearances, focus, zoom, pan, events, epoch, nodes, splitSeats, onImpact, journeyGateId, journeyMap, playbackRate }: { snapshot: GameSnapshot; selected: Set<string>; appearance?: Appearance; earth: string; colors: Map<string, string>; playerAppearances: Record<string, Appearance>; focus?: Position; zoom: number; pan: Point; events: VisualEvent[]; epoch: number; nodes: Map<string, Node>; splitSeats: boolean; onImpact: (impact: TileImpact) => void; journeyGateId?: string; journeyMap?: JourneyMap; playbackRate: number }) {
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
        shape={pawnShape(playerAppearances[player.id]?.pawn?.id)} index={index} splitSeats={splitSeats} onImpact={onImpact} turnTowardsPath={Boolean(journeyMap)} playbackRate={playbackRate} />;
    })}
  </div>;
}

class BoardBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

export function BoardView({ snapshot, events, epoch, appearance, playerAppearances = {}, pawnScale = 1, themeId = 'forest', multiplayer = false, localPlayerId, view = 'overview', zoom = 100, onZoom, onTileImpact, routes, preview = false, previewShot, atmosphere = true, effectQuality, decorative = false, paused = false, cameraReset = 0, scenicReplay = 0, turnLocalPawn = false, journeyGateId, journeyCamera = false, playbackRate = 1, backgroundImageUrl, entryOrbit }: { scenicReplay?: number; decorative?: boolean; paused?: boolean; cameraReset?: number; atmosphere?: boolean; effectQuality?: EffectQuality; preview?: boolean; previewShot?: boolean; routes: BranchOption[]; snapshot: GameSnapshot; events: VisualEvent[]; epoch: number; appearance?: Appearance; playerAppearances?: Record<string, Appearance>; pawnScale?: number; themeId?: ThemeId; multiplayer?: boolean; localPlayerId?: string; view?: 'overview' | 'follow'; zoom?: number; onZoom?: (factor: number, percent: number) => void; onTileImpact?: (impact: TileImpact) => void; turnLocalPawn?: boolean; journeyGateId?: string; journeyCamera?: boolean; playbackRate?: number; backgroundImageUrl?: string; entryOrbit?: boolean }) {
  const { board, state } = snapshot;
  const { quality: savedQuality } = useEffectSettings();
  const quality = atmosphere ? effectQuality ?? savedQuality : 'low';
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  );
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  const shadows = quality !== 'low';
  const pveShowcase = entryOrbit !== undefined;
  const shadowResolution = quality === 'high' ? 1024 : 512;
  const theme = boardThemes[themeId];
  const claimedDice = state.journey?.collectedDiceNodeIds;
  const collectedDice = useMemo(() => claimedDice ? new Set(claimedDice) : undefined, [claimedDice]);
  const nodes = useMemo(() => new Map(board.nodes.map((node) => [node.id, node])), [board]);
  const passage = useMemo(() => passageAt(board, journeyGateId), [board, journeyGateId]);
  const journeyMap = passage?.map;
  const richValley = journeyMap === 1 && themeId === 'forest';
  const valleyShadowSize = quality === 'high' && !pveShowcase ? 1536 : 768;
  const finish = nodes.get(board.finishNodeId);
  const [goalX, goalZ] = finish ? point(finish) : [0, 0];
  const baseLift = useCallback((x: number, z: number) => terrainHeight(x, z, goalX, goalZ, themeId), [goalX, goalZ, themeId]);
  // The standalone Frost Kingdom now uses the shared floating island; the old layout stays for other callers.
  const frostIsland = isStandaloneFrost(board, themeId);
  const frostLayout = useMemo(() => !frostIsland && isStandaloneFrost(board, themeId) ? createFrostLayout(board, spacing, baseLift) : undefined, [board, themeId, baseLift, frostIsland]);
  const frostWorld = useMemo(() => frostLayout && createFrostWorld(board, spacing, frostLayout), [board, frostLayout]);
  // The standalone Fairy-tale Forest also uses the shared island; the adventure valley keeps its own terrain.
  const forestIsland = themeId === 'forest' && board.nodes.length > 0 && board.nodes.every((node) => node.journeyMap === undefined);
  const canyonLandscape = useMemo(() => themeId === 'canyon' || themeId === 'journey' || themeId === 'ember' || themeId === 'dragon' || themeId === 'tet' || themeId === 'dino' || frostIsland || forestIsland
    ? createCanyonLandscape(board, spacing, baseLift, themeId === 'frost' ? 'frost' : themeId as 'canyon') : undefined, [board, baseLift, themeId, frostIsland, forestIsland]);
  const lift = canyonLandscape?.trackHeight ?? baseLift;
  const gateX = goalX + .36, gateZ = goalZ + .46;
  const gateY = lift(gateX, gateZ);
  const gateFoundation = useMemo(() => finishGateFoundation(gateX, gateY, gateZ, canyonLandscape),
    [gateX, gateY, gateZ, canyonLandscape]);
  const pilgrimSite = useMemo(() => canyonLandscape && themeId === 'journey' ? findPilgrimSite(board, spacing, canyonLandscape) : undefined,
    [board, spacing, canyonLandscape, themeId]);
  const floatingItems = useMemo(() => resolveFloatingTileItems(board, spacing, lift, collectedDice, journeyGateId, themeId),
    [board, lift, collectedDice, journeyGateId, themeId]);
  const floatingById = useMemo(() => new Map(floatingItems.map((item) => [item.id, item])), [floatingItems]);
  const scenery = useMemo(() => resolveEffectTileScenery(board, spacing, lift, journeyGateId), [board, lift, journeyGateId]);
  const placements = useMemo(() => resolveGroundTilePlacements(scenery, floatingById), [scenery, floatingById]);
  const inspectableItems = useMemo(
    () => (preview ? [] : resolveInspectableBoardItems(board, spacing, lift, themeId, placements, collectedDice, journeyGateId, floatingById)),
    [preview, board, lift, themeId, placements, collectedDice, journeyGateId, floatingById],
  );
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const inspectedItem = useMemo(
    () => inspectableItems.find((item) => item.id === inspectedId) ?? null,
    [inspectableItems, inspectedId],
  );
  const startHouse = useMemo(() => {
    if ((themeId === 'ember' || themeId === 'dragon' || themeId === 'forest') && canyonLandscape) {
      return resolveStartHousePlacement(board, spacing, canyonLandscape.surfaceHeight, canyonLandscape.isDry);
    }
    return themeId === 'forest' ? resolveStartHousePlacement(board, spacing, lift) : null;
  }, [board, lift, themeId, canyonLandscape]);
  const lobbyScene = decorative && previewShot !== undefined;
  const activeJourney = Boolean(journeyGateId && !decorative && previewShot !== undefined);
  const animateAmbient = !paused && !reducedMotion && quality !== 'low';
  const animateWaterfalls = animateAmbient && Boolean(canyonLandscape?.spillways.length || (themeId === 'ember' && canyonLandscape?.basins.length));
  const spinLobbyPawn = animateAmbient && lobbyScene && previewShot;
  const animateTiles = !lobbyScene && placements.some(({ kind }) => quality === 'high' || kind === 'TRAP');
  const ambientFrames = animateAmbient && (themeId === 'forest' || themeId === 'canyon' || themeId === 'journey' || themeId === 'frost' || themeId === 'dino' || animateWaterfalls || spinLobbyPawn || animateTiles || floatingItems.length > 0);
  const followedPlayer = state.players.find(({ id }) => id === localPlayerId) ?? state.players.find(({ id }) => id === state.currentPlayerId);
  const followedNode = followedPlayer && nodes.get(followedPlayer.nodeId);
  const focus = previewShot === undefined && view === 'follow' ? followedNode : undefined;
  const followedPoint = useRef<{ id: string; position: Point } | null>(null);
  useLayoutEffect(() => { followedPoint.current = null; }, [epoch, board.id, journeyMap]);
  const selected = useMemo(() => new Set(routes.map(({ to }) => to)), [routes]);
  const pawnAppearances = state.players.length ? playerAppearances : undefined;
  const splitBotSeats = !multiplayer && state.players.length > 2;
  const colors = useMemo(() => new Map(state.players.map((player, index) => {
    const pawn = pawnAppearances?.[player.id]?.pawn;
    if (pawn && (!player.isBot || multiplayer) && (!multiplayer || pawn.id !== 'pawn-classic')) return [player.id, pawn.primary];
    return [player.id, multiplayer || (splitBotSeats && player.isBot) ? pawnColors[index % pawnColors.length] : player.isBot ? '#b4a0ee' : '#ffbd55'];
  })), [state.players, pawnAppearances, multiplayer, splitBotSeats]);
  const surface = useRef<HTMLDivElement>(null);
  const viewCamera = useRef<OrthographicCamera | null>(null);
  const valleySun = useRef<DirectionalLight | null>(null);
  const refreshValleyShadow = useCallback(() => {
    if (valleySun.current) valleySun.current.shadow.needsUpdate = true;
  }, []);
  const projectionVector = useRef(new Vector3());
  const atmosphereVent = useRef<AtmospherePoint | null>(null);
  const [effects, setEffects] = useState<TileImpactAnchor[]>([]);
  const impactTimers = useRef(new Set<number>());
  const impactAudio = useRef(onTileImpact);
  useLayoutEffect(() => { impactAudio.current = onTileImpact; }, [onTileImpact]);
  useEffect(() => {
    setEffects([]);
    setInspectedId(null);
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
  const cameraMode = useRef({ interactivePreview, journeyCamera });
  useLayoutEffect(() => { cameraMode.current = { interactivePreview, journeyCamera }; }, [interactivePreview, journeyCamera]);
  const cameraInput = useRef<CameraInput>({ actions: [] });
  const cameraZoom = useRef(zoom);
  const clearCameraInput = useCallback(() => {
    const input = cameraInput.current;
    if (input.frame !== undefined) window.cancelAnimationFrame(input.frame);
    input.frame = undefined;
    input.actions.length = 0;
  }, []);
  useLayoutEffect(() => {
    if (Math.abs(cameraZoom.current - zoom) > 1e-9) clearCameraInput();
    cameraZoom.current = zoom;
  }, [zoom, clearCameraInput]);
  const queueCameraFrame = useCallback(() => {
    const input = cameraInput.current;
    if (input.frame !== undefined) return;
    input.frame = window.requestAnimationFrame(() => {
      input.frame = undefined;
      const mode = cameraMode.current;
      const from = cameraZoom.current;
      let to = from;
      const moves: PanMove[] = [];
      // Apply the bounds after each gesture so the input can immediately reverse at either edge.
      for (const action of input.actions.splice(0)) {
        if (action.type === 'pan') {
          moves.push(mode.journeyCamera ? { ...action.move, limit: journeyPanLimit(to) } : action.move);
          continue;
        }
        const nextZoom = clampBoardZoom(to * action.factor, mode.journeyCamera);
        if (mode.journeyCamera && nextZoom < to) moves.push({ x: 0, y: 0, limit: journeyPanLimit(nextZoom) });
        to = nextZoom;
      }
      if (zoomHandler.current && to !== from) {
        cameraZoom.current = to;
        zoomHandler.current(to / from, to);
        if (!mode.interactivePreview && to <= 100) {
          setPan(centered);
          return;
        }
      }
      if (moves.length) setPan((previous) => {
        const next = moves.reduce<Point>(([x, y], move) => {
          const clamp = (value: number) => MathUtils.clamp(value, -move.limit, move.limit);
          return [clamp(clamp(x) + move.x), clamp(clamp(y) + move.y)];
        }, previous);
        return next[0] === previous[0] && next[1] === previous[1] ? previous : next;
      });
    });
  }, []);
  const queueZoom = useCallback((factor: number) => {
    if (!zoomHandler.current) return;
    cameraInput.current.actions.push({ type: 'zoom', factor });
    queueCameraFrame();
  }, [queueCameraFrame]);
  const drag = useRef<{ id: number; x: number; y: number }>();
  const tapCandidate = useRef<{ id: number; x: number; y: number } | null>(null);
  const touches = useRef(new Map<number, Point>());
  const pinchDistance = useRef<number>();
  const distance = () => {
    const [a, b] = touches.current.values();
    return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : undefined;
  };
  useLayoutEffect(() => {
    clearCameraInput();
    setPan(centered);
    drag.current = undefined;
    touches.current.clear();
    pinchDistance.current = undefined;
  }, [view, previewShot, journeyMap, decorative, cameraReset, journeyCamera, clearCameraInput]);
  useLayoutEffect(() => clearCameraInput, [clearCameraInput]);
  useEffect(() => { if (!interactivePreview && zoom <= 100) setPan(centered); }, [interactivePreview, zoom]);
  useEffect(() => {
    const el = surface.current;
    if (!el) return;
    const wheel = (event: WheelEvent) => {
      if (!zoomHandler.current || event.ctrlKey || event.metaKey || !event.deltaY) return;
      event.preventDefault();
      const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? el.clientHeight : 1);
      const steps = MathUtils.clamp(-pixels / 120, -2, 2);
      queueZoom((1 + BOARD_ZOOM_STEP / 100) ** steps);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [queueZoom]);
  const racePanLimit = Math.max(0, (zoom / 100 - 1) * (focus ? .8 : .58));
  const previewPanLimit = interactivePreview ? .45 : 0;
  const limit = journeyCamera ? journeyPanLimit(zoom) : previewShot === undefined ? racePanLimit : previewPanLimit;
  const offset = useMemo<Point>(() => pan === centered || !limit ? centered :
    [MathUtils.clamp(pan[0], -limit, limit), MathUtils.clamp(pan[1], -limit, limit)], [pan, limit]);
  const stopDrag = (event: PointerEvent) => {
    if (drag.current?.id === event.pointerId) drag.current = undefined;
    if (!touches.current.delete(event.pointerId)) return;
    pinchDistance.current = distance();
    if (touches.current.size === 1) {
      const [id, [x, y]] = touches.current.entries().next().value!;
      drag.current = { id, x, y };
    }
  };
  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    stopDrag(event);
    const tap = tapCandidate.current;
    if (!tap || tap.id !== event.pointerId) return;
    tapCandidate.current = null;
    if (preview || !inspectableItems.length) return;
    if (Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > 8) return;
    const targetEl = event.target instanceof Element ? event.target : null;
    if (targetEl?.closest('.tile-item-popover, .branch-markers')) return;

    const container = surface.current;
    if (!container) return;
    const flat = container.querySelector('.flat-board');
    if (flat && flat.getClientRects().length) {
      const nodeId = targetEl?.closest('[data-board-node]')?.getAttribute('data-board-node');
      const hit = nodeId ? inspectableItems.find((item) => item.id === nodeId) : undefined;
      setInspectedId((prev) => (hit ? (prev === hit.id ? null : hit.id) : null));
      return;
    }

    const rect = container.getBoundingClientRect();
    const hit = findNearestBoardItem(
      inspectableItems,
      event.clientX - rect.left,
      event.clientY - rect.top,
      projectPoint,
      event.pointerType === 'touch' ? 44 : 36,
    );
    setInspectedId((prev) => (hit ? (prev === hit.id ? null : hit.id) : null));
  };
  const fallback = <FlatBoard snapshot={snapshot} selected={selected} appearance={appearance} earth={theme.earth} colors={colors} playerAppearances={playerAppearances} focus={previewShot ? followedNode : focus} zoom={zoom / 100} pan={offset} events={events} epoch={epoch} nodes={nodes} splitSeats={splitBotSeats} onImpact={emitImpact} journeyGateId={journeyGateId} journeyMap={journeyMap} playbackRate={playbackRate} />;
  const boardDescription = interactivePreview
    ? 'Giữ chuột trái và kéo để di chuyển bản đồ. Cuộn hoặc dùng phím cộng và trừ để thu phóng.'
    : 'Cuộn, chụm hai ngón hoặc dùng phím cộng và trừ để thu phóng.';
  const sky = themeId === 'canyon' ? canyonSky : richValley ? valleySky : dioramaSky(themeId);
  const background = backgroundImageUrl ? `url("${backgroundImageUrl}") center / cover no-repeat, ${sky}` : sky;
  return <div ref={surface} className="board-render" role={decorative ? undefined : 'img'} tabIndex={decorative ? undefined : 0} aria-label={decorative ? undefined : preview ? 'Mẫu bản đồ 3D' : 'Bàn đua Dice Rush'} aria-description={decorative ? undefined : boardDescription} data-terrain-renderer="diorama" data-finish-landmark={finish && themeId === 'journey' ? 'linh-son' : undefined} data-camera-view={view} data-camera-zoom={zoom} data-can-pan={limit > 0} data-camera-pan={offset.join(',')} style={{ background }}
    data-testid={passage ? 'journey-passage-landmark' : undefined} data-node-id={passage ? journeyGateId : undefined}
    data-camera-framing={passage ? 'balanced' : undefined}
    data-effect-quality={quality}
    data-canyon-island={canyonLandscape && (themeId === 'canyon' || themeId === 'journey') ? true : undefined}
    data-ember-island={canyonLandscape && themeId === 'ember' ? true : undefined}
    data-dragon-island={canyonLandscape && themeId === 'dragon' ? true : undefined}
    data-valley-detail={richValley ? quality : undefined}
    onKeyDown={(event) => {
      if (event.key === 'Escape' && inspectedId) {
        setInspectedId(null);
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey || !onZoom) return;
      if (event.key !== '+' && event.key !== '=' && event.key !== '-') return;
      event.preventDefault();
      const factor = 1 + BOARD_ZOOM_STEP / 100;
      queueZoom(event.key === '-' ? 1 / factor : factor);
    }}
    onPointerDown={(event) => {
      if (!preview && event.isPrimary && (event.pointerType === 'touch' || event.button === 0)) {
        const targetEl = event.target instanceof Element ? event.target : null;
        if (!targetEl?.closest('.tile-item-popover, .branch-markers')) {
          tapCandidate.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
        }
      }
      if (decorative) return;
      if (event.pointerType === 'touch') {
        if (touches.current.size >= 2) {
          tapCandidate.current = null;
          return;
        }
        touches.current.set(event.pointerId, [event.clientX, event.clientY]);
        event.currentTarget.setPointerCapture(event.pointerId);
        pinchDistance.current = distance();
        if (touches.current.size === 2) {
          drag.current = undefined;
          tapCandidate.current = null;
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
          if (previous && next && previous >= 8 && next >= 8) queueZoom(next / previous);
          return;
        }
      }
      const last = drag.current;
      if (last?.id === event.pointerId && limit) {
        const dx = (event.clientX - last.x) / event.currentTarget.clientWidth;
        const dy = (event.clientY - last.y) / event.currentTarget.clientHeight;
        drag.current = { id: last.id, x: event.clientX, y: event.clientY };
        cameraInput.current.actions.push({ type: 'pan', move: { x: dx, y: dy, limit } });
        queueCameraFrame();
        return;
      }
      if (!preview && event.pointerType === 'mouse' && !drag.current && inspectableItems.length) {
        const container = surface.current;
        if (container) {
          const rect = container.getBoundingClientRect();
          const hovered = findNearestBoardItem(inspectableItems, event.clientX - rect.left, event.clientY - rect.top, projectPoint, 36);
          container.style.cursor = hovered ? 'pointer' : (limit > 0 ? 'grab' : '');
        }
      }
    }}
    onPointerUp={handlePointerUp}
    onPointerCancel={(event) => {
      if (tapCandidate.current?.id === event.pointerId) tapCandidate.current = null;
      stopDrag(event);
    }}
    onLostPointerCapture={stopDrag}>
    <BoardBoundary fallback={fallback}>
      <Canvas className={lobbyScene ? 'lobby-island-canvas' : undefined} data-float-paused={lobbyScene && paused || undefined}
        orthographic frameloop={paused ? 'never' : 'demand'} camera={{ near: 0.1, far: 100 }} shadows={shadows ? (richValley && quality === 'high' ? 'percentage' : true) : false} dpr={pveShowcase ? .9 : effectResolution[quality]} fallback={fallback}>
        {ambientFrames && <AmbientBoardFrames framesPerSecond={lobbyScene ? 12 : 20} />}
        <BoardCamera board={board} journey={themeId === 'journey'} activeJourney={activeJourney} passage={passage} startHouse={startHouse} forestIsland={themeId === 'forest' && !canyonLandscape} richValley={richValley} frostLayout={frostLayout} frostWorld={frostWorld} canyonLandscape={canyonLandscape} lift={lift} focus={focus} followId={followedPlayer?.id} tracked={followedPoint} zoom={zoom / 100} pan={offset} viewCamera={viewCamera} preview={preview} previewShot={previewShot} previewTarget={followedNode} playbackRate={playbackRate} entryOrbit={entryOrbit} />
        {richValley ? <ValleyLighting board={board} shadows={shadows} shadowSize={valleyShadowSize} shadowRadius={pveShowcase && quality === 'high' ? 1.1 : undefined}
          sun={valleySun} revision={snapshot.version} /> : <>
          <ambientLight intensity={themeId === 'forest' ? 1.15 : themeId === 'ember' ? 1.6 : themeId === 'dragon' ? 1.3 : 1.65} color={theme.ambient} />
          <directionalLight key={shadowResolution} position={themeId === 'forest' ? [-5, 13, -4] : [-3, 12, -5]} intensity={themeId === 'forest' ? 3.05 : themeId === 'ember' || themeId === 'dragon' ? 2.05 : 2.6} color={theme.sun} castShadow={shadows}
            shadow-mapSize={[shadowResolution, shadowResolution]} shadow-normalBias={canyonLandscape ? .064 : 0}
            shadow-camera-left={-18} shadow-camera-right={18} shadow-camera-top={18} shadow-camera-bottom={-18} />
        </>}
        <DioramaTerrain board={board} spacing={spacing} themeId={themeId} activeEdges={routes} highlightRoutes={!pveShowcase} skin={appearance?.board} atmosphereVent={themeId === 'ember' ? undefined : atmosphereVent} passageId={journeyGateId} richValley={richValley} frostLayout={frostLayout} canyonLandscape={canyonLandscape} animateWaterfalls={animateWaterfalls} placements={scenery} />
        {frostWorld && <FrostOutlands world={frostWorld} animateYeti={animateAmbient} />}
        {canyonLandscape && themeId === 'canyon' && <CanyonScenery board={board} spacing={spacing} landscape={canyonLandscape} placements={scenery} lift={lift} />}
        {canyonLandscape && themeId === 'ember' && <EmberScenery board={board} spacing={spacing} landscape={canyonLandscape} placements={scenery} cottage={startHouse} vent={atmosphereVent} animate={animateAmbient} />}
        {canyonLandscape && themeId === 'dragon' && <DragonScenery board={board} spacing={spacing} landscape={canyonLandscape} placements={scenery} cottage={startHouse} />}
        {canyonLandscape && themeId === 'frost' && <FrostScenery board={board} spacing={spacing} landscape={canyonLandscape} placements={scenery} animate={animateAmbient} />}
        {canyonLandscape && themeId === 'journey' && <JourneyScenery board={board} spacing={spacing} landscape={canyonLandscape} placements={scenery} />}
        {pilgrimSite && <JourneyPilgrims site={pilgrimSite} animate={animateAmbient} />}
        {canyonLandscape && themeId === 'dino' && <DinoScenery board={board} spacing={spacing} landscape={canyonLandscape} placements={scenery} animate={animateAmbient} />}
        {canyonLandscape && themeId === 'tet' && <TetScenery board={board} spacing={spacing} landscape={canyonLandscape} placements={scenery} animate={animateAmbient} />}
        {themeId === 'future' && !canyonLandscape && <FutureScenery board={board} spacing={spacing} lift={lift} animate={animateAmbient} />}
        {richValley && <ValleyHighScenery board={board} spacing={spacing} lift={lift} passageId={journeyGateId} />}
        {canyonLandscape && themeId === 'forest' && <ForestScenery board={board} spacing={spacing} landscape={canyonLandscape} placements={scenery} cottage={startHouse} animate={animateAmbient} />}
        {themeId === 'forest' && !canyonLandscape && <ForestLivingWorld board={board} spacing={spacing} lift={lift} quality={quality} paused={paused} reducedMotion={reducedMotion} passageId={journeyGateId} richValley={richValley} />}
        {(themeId === 'forest' || themeId === 'future' || themeId === 'tet' || canyonLandscape) && <TileBorders3D board={board} spacing={spacing} lift={lift} players={state.players} currentPlayerId={state.currentPlayerId} localPlayerId={localPlayerId} playerColors={colors} quality={quality} paused={paused || lobbyScene} reducedMotion={reducedMotion} passageId={journeyGateId} />}
        <TileSigns3D board={board} spacing={spacing} lift={lift} selected={selected} collected={collectedDice} passageId={journeyGateId} placements={placements} floatingById={floatingById} />
        <TileScenery3D themeId={themeId} quality={quality} paused={paused || lobbyScene} reducedMotion={reducedMotion} placements={placements} />
        {floatingItems.length > 0 && <FloatingTileItems3D items={floatingItems} quality={quality} paused={paused} reducedMotion={reducedMotion} />}
        {!pveShowcase && <TileImpact3D effects={effects} themeId={journeyMap === 2 ? 'frost' : themeId} placements={scenery} quality={quality} paused={paused} reducedMotion={reducedMotion} />}
        {startHouse && <StartHouseLandmark position={startHouse.position} yaw={startHouse.yaw} jadeRoof={themeId === 'dragon'} stoneWalls={themeId === 'ember'} />}
        {passage && <JourneyPassageLandmark position={[passage.x, lift(passage.x, passage.z), passage.z]} angle={passage.angle} map={passage.map} highDetail={richValley} />}
        {finish && !(themeId === 'canyon' && canyonLandscape) && (themeId === 'journey'
          ? <group position={[goalX + .57, lift(goalX + .57, goalZ + .75), goalZ + .75]}><LinhSonGate /></group>
          : themeId === 'dragon' ? <group position={[gateX, gateY, gateZ]}><DragonFinishGate foundation={gateFoundation} /></group>
          : (themeId === 'frost' || themeId === 'forest') && canyonLandscape ? <group position={[gateX, gateY, gateZ]}><FrostFinishGate foundation={gateFoundation} snowy={themeId === 'frost'} /></group>
          : themeId === 'ember' && canyonLandscape ? <group position={[gateX, gateY, gateZ]}><EmberToriiGate foundation={gateFoundation} animate={animateAmbient} /></group>
          : <group position={[gateX, gateY, gateZ]}><FinishGate tint={themeId === 'ember' ? '#aa4b32' : appearance?.board?.primary ?? theme.earth} foundation={gateFoundation} /></group>)}
        {state.players.map((player, index) => <Pawn key={`${epoch}-${journeyMap ?? ''}-${player.id}`} player={player} nodes={nodes} visualEvents={events}
          refreshShadow={richValley && shadows ? refreshValleyShadow : undefined} idleSpin={spinLobbyPawn && player.id === followedPlayer?.id}
          turnTowardsPath={turnLocalPawn && player.id === localPlayerId} journeyMotion={Boolean(journeyMap)} playbackRate={playbackRate}
          tracked={player.id === followedPlayer?.id ? followedPoint : undefined} active={state.currentPlayerId === player.id} color={colors.get(player.id) ?? '#ffbd55'} shape={pawnShape(playerAppearances[player.id]?.pawn?.id)} accent={playerAppearances[player.id]?.pawn?.accent ?? '#fff0ca'} lift={lift} scale={(state.players.length > 2 ? 0.78 : 1.07) * (themeId === 'forest' ? 0.76 : 1) * pawnScale} offset={pawnOffset(index, state.players.length)} onImpact={emitImpact} />)}
      </Canvas>
    </BoardBoundary>
    {quality !== 'low' && <BoardAtmosphere key={themeId} theme={themeId} quality={quality} vent={atmosphereVent} project={projectPoint} scenicReplay={scenicReplay} paused={paused} />}
    <BranchMarkers routes={routes} target={surface} project3D={projectBranch} />
    <TileImpactLayer effects={effects} target={surface} coinValue={board.tileConfig?.coinValue ?? 1} project3D={projectImpact} playerAppearances={playerAppearances} />
    {inspectedItem && (
      <TileItemTooltip
        item={inspectedItem}
        config={board.tileConfig}
        target={surface}
        project3D={projectPoint}
        onClose={() => setInspectedId(null)}
      />
    )}
  </div>;
}
