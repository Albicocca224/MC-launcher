/**
 * Tiny wrapper around fetch for the admin API.
 * The session cookie is sent automatically by the browser; we never touch it in JavaScript.
 */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T = unknown>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<T> {
  const res = await fetch(`/api/admin${path}`, {
    method,
    credentials: 'same-origin',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 204) return undefined as T;
  return readResponse<T>(res);
}

/** Fired on `window` when the admin session has expired, so the app can show the login page. */
export const LOGGED_OUT_EVENT = 'admin:logged-out';

async function readResponse<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) window.dispatchEvent(new Event(LOGGED_OUT_EVENT));
    throw new ApiError(res.status, data.errorMessage ?? `Request failed (${res.status})`);
  }
  return data as T;
}

/** Uploads one file as the raw request body (no multipart needed). */
export async function uploadModpackFile(path: string, file: File): Promise<ModpackFile> {
  const res = await fetch(`/api/admin/modpack/files?path=${encodeURIComponent(path)}`, {
    method: 'PUT',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: file,
  });
  return readResponse<ModpackFile>(res);
}

/** Uploads a file's content without adding it to the pack yet (see /modpack/publish). */
export async function uploadBlob(file: File): Promise<{ sha256: string; size: number }> {
  const res = await fetch('/api/admin/modpack/blobs', {
    method: 'PUT',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: file,
  });
  return readResponse(res);
}

export interface PublishResult {
  version: number;
  changed: number;
  removed: number;
}

export interface ModpackFile {
  id: string;
  path: string;
  sha256: string;
  size: number;
  updatedAt: string;
}

export interface ModpackState {
  version: number;
  minecraftVersion: string;
  fabricLoaderVersion: string;
  updatedAt: string;
}

export interface AdminUser {
  id: string;
  username: string;
  role: 'ADMIN' | 'PLAYER';
  bannedAt: string | null;
  banReason: string | null;
  createdAt: string;
}

export interface Invite {
  id: string;
  code: string;
  note: string | null;
  createdAt: string;
  expiresAt: string | null;
  usedAt: string | null;
  usedBy: string | null;
  revokedAt: string | null;
  usable: boolean;
}

export interface AuditEntry {
  id: string;
  createdAt: string;
  actor: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  details: unknown;
}
