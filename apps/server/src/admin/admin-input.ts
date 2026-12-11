import { BadRequestException } from '@nestjs/common';

export const ADMIN_AUDIT_ACTIONS = [
  'ADMIN_LOGIN_FAILED', 'ADMIN_LOGIN', 'WALLET_ADJUST', 'PLAYER_BAN', 'PLAYER_UNBAN', 'PLAYER_PASSWORD_RESET', 'MATCH_FORCE_CLOSE', 'ROOM_FORCE_CLOSE',
] as const;

/** Password a player gets after an admin reset (user decision 2026-12-11). Never written to the audit log. */
export const DEFAULT_RESET_PASSWORD = '123456a@';
export type AdminAuditAction = typeof ADMIN_AUDIT_ACTIONS[number];

export const MAX_ADJUSTMENT = 1_000_000;
export const MAX_DASHBOARD_DAYS = 90;
export const DEFAULT_DASHBOARD_DAYS = 14;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const DAY = 86_400_000;

function invalid(message: string): never {
  throw new BadRequestException({ code: 'INVALID_INPUT', message });
}

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}

export function parseNote(value: unknown): string {
  if (typeof value !== 'string') invalid('Ghi chú phải có từ 5 đến 500 ký tự.');
  const note = value.normalize('NFC').trim();
  const length = Array.from(note).length;
  if (length < 5 || length > 500) invalid('Ghi chú phải có từ 5 đến 500 ký tự.');
  return note;
}

function body(input: unknown): Record<string, unknown> {
  return input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : {};
}

export function parseWalletAdjustment(input: unknown) {
  const value = body(input);
  if (!isUuid(value.requestId)) invalid('requestId phải là UUID.');
  if (value.currency !== 'GOLD') invalid('Chỉ hỗ trợ điều chỉnh GOLD.');
  const amount = value.amount;
  if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount === 0 || Math.abs(amount) > MAX_ADJUSTMENT) {
    invalid(`Số tiền phải là số nguyên khác 0, tối đa ${MAX_ADJUSTMENT} theo trị tuyệt đối.`);
  }
  return { requestId: value.requestId.toLowerCase(), currency: 'GOLD' as const, amount, note: parseNote(value.note) };
}

export function parseReason(input: unknown) {
  return parseNote(body(input).reason);
}

export function parseBodyNote(input: unknown) {
  return parseNote(body(input).note);
}

/** Empty or missing query lists every player (newest first); a non-empty query needs at least 2 characters. */
export function parseSearch(value: unknown): string {
  const query = typeof value === 'string' ? value.normalize('NFC').trim() : '';
  if (!query) return '';
  if (Array.from(query).length < 2 || query.length > 254) invalid('Từ khóa tìm kiếm cần ít nhất 2 ký tự.');
  return query;
}

export function parseCursor(value: unknown): string | undefined {
  if (value === undefined || value === '') return undefined;
  if (!isUuid(value)) invalid('Cursor không hợp lệ.');
  return value;
}

export function parseMatchKind(value: unknown): 'multiplayer' | 'adventure' {
  if (value === 'multiplayer' || value === 'adventure') return value;
  invalid('kind phải là multiplayer hoặc adventure.');
}

export function parseAuditAction(value: unknown): AdminAuditAction | undefined {
  if (value === undefined || value === '') return undefined;
  if (typeof value === 'string' && (ADMIN_AUDIT_ACTIONS as readonly string[]).includes(value)) return value as AdminAuditAction;
  invalid('action không hợp lệ.');
}

function parseDay(value: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) invalid('Ngày phải có dạng YYYY-MM-DD.');
  const time = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (new Date(time).toISOString().slice(0, 10) !== value) invalid('Ngày không hợp lệ.');
  return time;
}

export function formatDay(time: number) {
  return new Date(time).toISOString().slice(0, 10);
}

/** Returns UTC midnight of `from` and the exclusive end (midnight after `to`). */
export function parseDashboardRange(fromInput: unknown, toInput: unknown, now: Date = new Date()) {
  const today = Math.floor(now.getTime() / DAY) * DAY;
  const read = (value: unknown) => value === undefined || value === '' ? undefined
    : typeof value === 'string' ? parseDay(value) : invalid('Ngày không hợp lệ.');
  const to = read(toInput) ?? today;
  const from = read(fromInput) ?? to - (DEFAULT_DASHBOARD_DAYS - 1) * DAY;
  if (from > to) invalid('Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.');
  const days = (to - from) / DAY + 1;
  if (days > MAX_DASHBOARD_DAYS) invalid(`Khoảng ngày tối đa ${MAX_DASHBOARD_DAYS} ngày.`);
  return { from: new Date(from), end: new Date(to + DAY), days };
}

export const STALE_DEADLINE_MS = 60_000;
export const STALE_UPDATE_MS = 10 * 60_000;

export function isStale(deadlineAt: Date | null, updatedAt: Date, now: Date) {
  return (deadlineAt !== null && deadlineAt.getTime() < now.getTime() - STALE_DEADLINE_MS)
    || updatedAt.getTime() < now.getTime() - STALE_UPDATE_MS;
}
