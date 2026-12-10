import type { GameSnapshot } from '@dice-rush/shared-types';

export const pawnColors = ['#ffbd55', '#b4a0ee', '#70d3a4', '#74bafb'];

export type RoomMember = {
  id: string;
  playerId: string | null;
  displayName: string;
  slot: number;
  isBot: boolean;
  ready: boolean;
  connected: boolean;
};

export type Room = {
  id: string;
  code: string;
  hostId: string | null;
  status: 'WAITING' | 'STARTING' | 'ACTIVE' | 'CLOSED';
  mode: 'PRIVATE' | 'QUICK';
  revision: number;
  matchId: string | null;
  members: RoomMember[];
};

export type Queue = { status: 'IDLE' | 'QUEUED' | 'MATCHED'; joinedAt: number | null; room: Room | null };
export type RoomAck = { ok: true; room: Room; playerId?: string; snapshot?: GameSnapshot } | { ok: false; code?: string };

const errors: Record<string, string> = {
  INVALID_ROOM_CODE: 'Mã phòng không hợp lệ.',
  ROOM_NOT_FOUND: 'Không tìm thấy phòng có mã này.',
  ROOM_FULL: 'Phòng đã đủ người.',
  ROOM_CLOSED: 'Phòng đã đóng.',
  ROOM_NOT_WAITING: 'Phòng đã bắt đầu trận.',
  ROOM_IN_PROGRESS: 'Phòng đã bắt đầu trận.',
  ACTIVE_ROOM: 'Bạn đang ở trong một phòng khác.',
  ALREADY_IN_ROOM: 'Bạn đang ở trong một phòng khác.',
  NOT_READY: 'Cần đủ người và tất cả người chơi phải sẵn sàng.',
  PLAYERS_NOT_READY: 'Cần đủ người và tất cả người chơi phải sẵn sàng.',
  HOST_ONLY: 'Chỉ chủ phòng có thể thực hiện thao tác này.',
  ROOM_HOST_ONLY: 'Chỉ chủ phòng có thể thực hiện thao tác này.',
  ROOM_NOT_READY: 'Cần đủ người và tất cả người chơi phải sẵn sàng.',
  ROOM_NOT_CONNECTED: 'Hãy chờ kết nối lại với phòng.',
  BOT_NOT_FOUND: 'Không tìm thấy bot trong phòng.',
  FORBIDDEN: 'Bạn không có quyền thực hiện thao tác này.',
  STALE_STATE: 'Lượt chơi vừa thay đổi. Đang lấy trạng thái mới.',
  INVALID_PHASE: 'Trận đấu đã chuyển bước.',
  INVALID_PATH: 'Nhánh này đã thay đổi. Hãy chọn lại nếu còn lượt.',
  DEADLINE_PASSED: 'Đã hết thời gian thao tác.',
  NOT_YOUR_TURN: 'Hiện không phải lượt của bạn.',
  SKILL_UNAVAILABLE: 'Xúc xắc kỹ năng này không còn lượt dùng.',
  MATCH_ENDED: 'Trận đấu đã kết thúc.',
  CONTROL_LOST: 'Bot đã tiếp quản quân cờ của bạn.',
  NOT_MEMBER: 'Bạn đã rời khỏi phòng này.',
};

export const multiplayerError = (code?: string) => errors[code ?? ''];
