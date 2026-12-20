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
  const data = await res.json().catch(() => ({}));
  if (!res.ok)
    throw new ApiError(res.status, data.errorMessage ?? `Request failed (${res.status})`);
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
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.errorMessage ?? `Upload failed (${res.status})`);
  return data as ModpackFile;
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
