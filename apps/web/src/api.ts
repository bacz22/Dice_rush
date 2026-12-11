export class RequestError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}

export type Requester = <T>(url: string, options?: RequestInit) => Promise<T>;

const errors: Record<string, string> = {
  ACTIVE_MATCH: 'Bạn còn một chặng đang chơi. Hãy tiếp tục hoặc bỏ chặng đó trước.',
  INSUFFICIENT_ENERGY: 'Bạn đã hết năng lượng. Hãy quay lại khi năng lượng hồi phục.',
  STAGE_LOCKED: 'Bạn chưa đủ điều kiện để mở chặng này.',
  EMAIL_TAKEN: 'Email này đã có tài khoản.',
  EMAIL_IN_USE: 'Email này đã có tài khoản.',
  ACCOUNT_BANNED: 'Tài khoản này đã bị khóa. Hãy liên hệ bộ phận hỗ trợ.',
};

export async function request<T>(url: string, options: RequestInit = {}, token?: string): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const controller = new AbortController();
  const abort = () => controller.abort();
  options.signal?.addEventListener('abort', abort, { once: true });
  if (options.signal?.aborted) abort();
  const deadline = setTimeout(abort, 7000);
  try {
    const response = await fetch(url, { ...options, headers, signal: controller.signal, cache: 'no-store' });
    if (response.ok) return response.status === 204 ? undefined as T : await response.json() as T;
    const body = await response.json().catch(() => undefined);
    if (!(typeof body === 'object' && body && typeof body.ok === 'boolean')) {
      const code = typeof body?.code === 'string' ? body.code : undefined;
      const message = (code && errors[code]) || (response.status === 404
        ? 'Phiên hoặc nội dung này không còn khả dụng.'
        : response.status === 401
          ? 'Thông tin đăng nhập không hợp lệ hoặc phiên đã hết.'
          : response.status === 409
            ? 'Thông tin vừa thay đổi. Hãy tải lại và thử lại.'
            : response.status === 400
              ? 'Hãy kiểm tra lại thông tin đã nhập.'
              : 'Máy chủ chưa xử lý được yêu cầu. Hãy thử lại.');
      throw new RequestError(message, response.status, code);
    }
    return body as T;
  } finally {
    clearTimeout(deadline);
    options.signal?.removeEventListener('abort', abort);
  }
}

export function newRequestId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function errorMessage(error: unknown): string {
  return error instanceof RequestError
    ? error.message
    : 'Không thể kết nối máy chủ. Hãy thử lại.';
}
