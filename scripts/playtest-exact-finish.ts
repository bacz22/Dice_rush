import { randomUUID } from 'node:crypto';
import { createProceduralRaceBoard, createThemedDemoBoard, demoTurnLimit, proceduralRaceTurnLimit } from '../packages/game-config/src/index';
import { advanceMatch, createMatch, executeCommand, getSnapshot } from '../packages/game-rules/src/index';
import { raceThemes, type Board, type GameCommand } from '../packages/shared-types/src/index';

function distances(board: Board) {
  const distances = new Map([[board.finishNodeId, 0]]);
  const queue = [board.finishNodeId];
  for (const node of queue) {
    for (const edge of board.edges) {
      if (edge.to !== node || distances.has(edge.from)) continue;
      distances.set(edge.from, distances.get(node)! + 1);
      queue.push(edge.from);
    }
  }
  return distances;
}

function seededRandom(seed: number) {
  let state = seed;
  return (max: number) => {
    // Deterministic simulator RNG. The running game uses server crypto.
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 2 ** 32) * max);
  };
}

const samples = 1000;
const length = process.argv.includes('--expedition') ? 'expedition' : 'standard';
const legacy = process.argv.includes('--legacy-layout');
const requestedLimit = process.argv.find((arg) => arg.startsWith('--turn-limit='))?.slice(13);
const overrideLimit = requestedLimit ? Number(requestedLimit) : undefined;
if (overrideLimit !== undefined && (!Number.isInteger(overrideLimit) || overrideLimit < 1)) throw new Error('Invalid turn limit');
const requestedTheme = process.argv.find((arg) => arg.startsWith('--map='))?.slice(6) ?? 'canyon';
const theme = raceThemes.find((id) => id === requestedTheme);
if (!theme) throw new Error('Unknown map for playtest');
let exactFinishes = 0;
let turnLimits = 0;
let totalTurns = 0;
let nearFinishRolls = 0;
let nearFinishNoMovement = 0;
let racesWithNearFinishNoMovement = 0;

for (let seed = 1; seed <= samples; seed += 1) {
  const board = (legacy ? createThemedDemoBoard : createProceduralRaceBoard)(theme, length, seed);
  const maxTurns = overrideLimit ?? (legacy ? demoTurnLimit(theme, length) : proceduralRaceTurnLimit(length));
  const distance = distances(board);
  const random = seededRandom(seed + 1000);
  let now = 0;
  let sawNoMovement = false;
  const match = createMatch({
    board,
    ...(maxTurns !== undefined ? { maxTurns } : {}),
    roomId: `study-${seed}`,
    matchId: `study-${seed}`,
    now,
    players: [{ id: 'player', name: 'Player', isBot: false }, { id: 'bot', name: 'Bot', isBot: true }],
  });

  for (let actions = 0; actions < 200; actions += 1) {
    const snapshot = getSnapshot(match);
    const { state, roomId, matchId, protocolVersion } = snapshot;
    if (state.phase === 'FINISHED') break;
    const actor = state.players.find((player) => player.id === state.currentPlayerId);
    if (!actor) throw new Error(`No current actor in seed ${seed}`);
    const nearFinish = (distance.get(actor.nodeId) ?? Infinity) <= 3 && state.phase === 'WAITING_ROLL';
    const envelope = { roomId, matchId, protocolVersion, expectedVersion: state.version, turnNumber: state.turnNumber, requestId: randomUUID() };

    now += 1;
    if (actor.isBot) {
      const batches = advanceMatch(match, now, random);
      if (!batches.length) throw new Error(`Bot did not act in seed ${seed}`);
    } else {
      const choice = state.pathSelection;
      const command: GameCommand = choice
        ? { ...envelope, type: 'CHOOSE_PATH', pathId: choice.allowedPathIds[0], selectionId: choice.selectionId }
        : { ...envelope, type: 'ROLL_DICE', diceType: actor.doubleUses && state.turnNumber === 1 ? 'DOUBLE' : 'NORMAL' };
      const result = executeCommand(match, actor.id, command, now, random);
      if (!result.ok) throw new Error(`Seed ${seed} rejected: ${result.code}`);
    }

    if (nearFinish) {
      nearFinishRolls += 1;
      const after = getSnapshot(match).state.players.find((player) => player.id === actor.id);
      if (after?.nodeId === actor.nodeId) {
        nearFinishNoMovement += 1;
        sawNoMovement = true;
      }
    }
  }

  const { state } = getSnapshot(match);
  if (!state.result) throw new Error(`Seed ${seed} did not finish`);
  if (state.result.reason === 'EXACT_FINISH') exactFinishes += 1;
  else turnLimits += 1;
  totalTurns += state.turnNumber;
  if (sawNoMovement) racesWithNearFinishNoMovement += 1;
}

console.log(JSON.stringify({ theme, length, legacy, overrideLimit, samples, exactFinishes, turnLimits, meanTurns: totalTurns / samples,
  nearFinishRolls, nearFinishNoMovement, racesWithNearFinishNoMovement }, null, 2));
