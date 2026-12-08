import { PROTOCOL_VERSION, type Board, type GameSnapshot } from '@dice-rush/shared-types';
import { BoardView } from '../BoardView';
import { PREVIEW_FOCUSED_ZOOM } from '../board-media/board-zoom';
import track from '../board-media/cosmetic-preview-track.json';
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

export default function LobbyPreviewBoard({ focused, appearance }: { focused: boolean; appearance: Appearance }) {
  return <div className="lobby-preview-board" data-testid="lobby-preview-board" data-camera-focused={focused}>
    <BoardView snapshot={snapshot} events={[]} epoch={0} routes={[]} appearance={appearance}
      playerAppearances={{ [playerId]: appearance }} themeId={themeForBoard(appearance.board?.id)} localPlayerId={playerId} preview previewShot={focused}
      zoom={focused ? PREVIEW_FOCUSED_ZOOM : 100} decorative />
  </div>;
}
