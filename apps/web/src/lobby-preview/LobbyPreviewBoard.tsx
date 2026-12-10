import { createJourneyBoard } from '@dice-rush/game-config';
import { adventureWorlds } from '@dice-rush/game-config/adventure';
import { PROTOCOL_VERSION, type Board, type GameSnapshot } from '@dice-rush/shared-types';
import { BoardView } from '../BoardView';
import { PREVIEW_FOCUSED_ZOOM } from '../board-media/board-zoom';
import track from '../board-media/cosmetic-preview-track.json';
import { journeyScenes } from '../board-media/journey-scenes';
import { themeForBoard } from '../board-media/style-catalog';
import type { Appearance } from '../adventure/types';

const board: Board = track as Board;
const playerId = 'preview-player';
const snapshot: GameSnapshot = {
  board,
  protocolVersion: PROTOCOL_VERSION,
  roomId: 'preview',
  matchId: 'preview',
  version: 0,
  state: {
    version: 0,
    phase: 'WAITING_ROLL',
    turnNumber: 1,
    currentPlayerId: playerId,
    deadlineAt: null,
    players: [{ id: playerId, name: 'Tay đua', nodeId: board.startNodeId, isBot: false, doubleUses: 0, runCoins: 0 }],
  },
};
const referenceStages = adventureWorlds.flatMap(({ stages }) => stages);
const green = referenceStages.find(({ id }) => id === 'green-1');
const ice = referenceStages.find(({ id }) => id === 'ice-1');
const journeyPreview = green && ice ? journeyScenes(createJourneyBoard(green.board, ice.board)) : undefined;

function showcaseAt(showcaseBoard: Board, nodeId: string): GameSnapshot {
  return { ...snapshot, board: showcaseBoard,
    state: { ...snapshot.state, players: snapshot.state.players.map((player) => ({ ...player, nodeId })) } };
}

const sampleShowcase = showcaseAt(board, 'n13');
const valleyShowcase = journeyPreview && showcaseAt(journeyPreview.boards[1], 'map1:n13');
const iceShowcase = journeyPreview && showcaseAt(journeyPreview.boards[2], 'map2:n13');

export default function LobbyPreviewBoard({ focused, appearance, paused, showcase = false, entryOrbit }: {
  focused: boolean; appearance: Appearance; paused?: boolean; showcase?: boolean; entryOrbit?: boolean;
}) {
  const themeId = themeForBoard(appearance.board?.id);
  const regionShowcase = themeId === 'forest' ? valleyShowcase : themeId === 'frost' ? iceShowcase : undefined;
  return <div className="lobby-preview-board" data-testid="lobby-preview-board" data-camera-focused={focused}>
    <BoardView snapshot={showcase ? regionShowcase ?? sampleShowcase : snapshot} events={[]} epoch={0} routes={[]} appearance={appearance}
      playerAppearances={{ [playerId]: appearance }} themeId={themeId} localPlayerId={playerId} preview previewShot={focused}
      zoom={focused ? PREVIEW_FOCUSED_ZOOM : 100} decorative paused={paused} pawnScale={showcase ? 2.05 : 1}
      journeyGateId={showcase && regionShowcase ? journeyPreview?.gateId : undefined} entryOrbit={entryOrbit} />
  </div>;
}
