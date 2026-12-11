// Admin-only HTTP client. The admin token lives in sessionStorage under its own key, separate from player tokens.
const SESSION_KEY = 'dice_rush_admin_session';

export type AdminSession = { token: string; expiresAt: string };

export class AdminError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}

const messages: Record<string, string> = {
  ADMIN_INVALID_CREDENTIALS: 'Email hoặc mật khẩu không đúng.',
  ADMIN_LOGIN_LOCKED: 'Đăng nhập sai quá nhiều lần. Hãy thử lại sau 15 phút.',
  ADMIN_DISABLED: 'Trang quản trị chưa được bật trên máy chủ.',
  ADMIN_UNAUTHORIZED: 'Phiên quản trị đã hết hạn. Hãy đăng nhập lại.',
  PLAYER_NOT_FOUND: 'Không tìm thấy người chơi.',
  INSUFFICIENT_GOLD: 'Số dư Gold không đủ để trừ.',
  LEDGER_REFERENCE_CONFLICT: 'Mã yêu cầu đã dùng cho một điều chỉnh khác. Hãy tạo yêu cầu mới.',
  PLAYER_ALREADY_BANNED: 'Tài khoản đã bị khóa từ trước.',
  PLAYER_NOT_BANNED: 'Tài khoản không bị khóa.',
  MATCH_NOT_ACTIVE: 'Trận hoặc phòng đã kết thúc.',
  MATCH_NOT_FOUND: 'Không tìm thấy trận.',
};

export function loadSession(now = Date.now()): AdminSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as AdminSession;
    if (typeof session?.token !== 'string' || !(Date.parse(session.expiresAt) > now)) {
      sessionStorage.removeItem(SESSION_KEY);
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

export function saveSession(session: AdminSession) {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSession() {
  sessionStorage.removeItem(SESSION_KEY);
}

export async function adminRequest<T>(path: string, token: string | null, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  let response: Response;
  try {
    response = await fetch(`/api/admin${path}`, { method: options.method ?? 'GET', headers, cache: 'no-store',
      body: options.body === undefined ? undefined : JSON.stringify(options.body) });
  } catch {
    throw new AdminError('Không thể kết nối máy chủ.', 0);
  }
  if (response.ok) return (response.status === 204 ? undefined : await response.json()) as T;
  const body = await response.json().catch(() => undefined) as { code?: string; message?: string | string[] } | undefined;
  const code = typeof body?.code === 'string' ? body.code : undefined;
  const fallback = typeof body?.message === 'string' ? body.message : `Yêu cầu thất bại (${response.status}).`;
  throw new AdminError((code && messages[code]) || fallback, response.status, code);
}

export function formatDate(value: string | null | undefined) {
  return value ? new Date(value).toLocaleString('vi-VN', { hour12: false }) : '—';
}

export function formatRate(value: number | null | undefined) {
  return value === null || value === undefined || !Number.isFinite(value) ? '—' : `${Math.round(value * 1000) / 10}%`;
}
