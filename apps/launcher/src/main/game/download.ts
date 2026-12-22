import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { UserError } from '../errors';

export interface DownloadTask {
  url: string;
  /** Absolute destination path. */
  dest: string;
  /** Expected hash; at least one should be given so we can verify the file. */
  sha1?: string;
  sha256?: string;
  size?: number;
}

export interface DownloadProgress {
  doneFiles: number;
  totalFiles: number;
  /** 0..1, by size, so one big file does not look stuck. By file count if sizes are unknown. */
  fraction: number;
}

export async function hashFile(path: string, algorithm: 'sha1' | 'sha256'): Promise<string> {
  const hash = createHash(algorithm);
  await pipeline(createReadStream(path), hash);
  return hash.digest('hex');
}

/** True if the file exists and matches the expected size and hash. */
export async function isFileValid(task: DownloadTask): Promise<boolean> {
  try {
    const info = await stat(task.dest);
    if (task.size !== undefined && info.size !== task.size) return false;
    if (task.sha256) return (await hashFile(task.dest, 'sha256')) === task.sha256.toLowerCase();
    if (task.sha1) return (await hashFile(task.dest, 'sha1')) === task.sha1.toLowerCase();
    return true; // nothing to compare against: existing file is good enough
  } catch {
    return false;
  }
}

/** Downloads one file to a temp name, checks the hash, then moves it into place. */
async function downloadOne(
  task: DownloadTask,
  fetchFn: typeof fetch,
  onBytes: (received: number) => void,
): Promise<void> {
  await mkdir(dirname(task.dest), { recursive: true });
  const tmp = `${task.dest}.part`;
  const res = await fetchFn(task.url);
  if (!res.ok || !res.body) {
    throw new UserError('error.download', { status: res.status, url: task.url });
  }

  const algorithm = task.sha256 ? 'sha256' : 'sha1';
  const expected = (task.sha256 ?? task.sha1)?.toLowerCase();
  const hash = createHash(algorithm);
  let received = 0;
  const hasher = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      hash.update(chunk);
      received += chunk.length;
      onBytes(received);
      cb(null, chunk);
    },
  });

  try {
    await pipeline(
      Readable.fromWeb(res.body as import('node:stream/web').ReadableStream),
      hasher,
      createWriteStream(tmp),
    );
    const actual = hash.digest('hex');
    if (expected && actual !== expected) {
      console.error(`Checksum mismatch for ${task.url} (expected ${expected}, got ${actual})`);
      throw new UserError('error.checksum', { url: task.url });
    }
    await rename(tmp, task.dest);
  } catch (err) {
    await rm(tmp, { force: true });
    throw err;
  }
}

/**
 * Downloads every task that is missing or corrupt, a few at a time, retrying each up to 3 times.
 * Files that are already correct are skipped, so this is cheap to run on every launch.
 */
export async function downloadAll(
  tasks: DownloadTask[],
  options: {
    concurrency?: number;
    onProgress?: (p: DownloadProgress) => void;
    fetchFn?: typeof fetch;
  } = {},
): Promise<void> {
  const { concurrency = 8, onProgress, fetchFn = fetch } = options;
  let next = 0;
  let doneFiles = 0;
  const totalBytes = tasks.reduce((sum, t) => sum + (t.size ?? NaN), 0); // NaN if any is unknown
  const bytes = new Map<DownloadTask, number>();
  let doneBytes = 0;
  const setBytes = (task: DownloadTask, received: number) => {
    doneBytes += received - (bytes.get(task) ?? 0);
    bytes.set(task, received);
  };
  let lastReport = 0;
  const report = () => {
    lastReport = Date.now();
    const byFiles = tasks.length ? doneFiles / tasks.length : 1;
    const fraction = totalBytes > 0 ? Math.min(1, doneBytes / totalBytes) : byFiles;
    onProgress?.({ doneFiles, totalFiles: tasks.length, fraction });
  };
  report();

  async function worker() {
    while (next < tasks.length) {
      const task = tasks[next++]!;
      if (!(await isFileValid(task))) {
        for (let attempt = 1; ; attempt++) {
          try {
            await downloadOne(task, fetchFn, (received) => {
              setBytes(task, received);
              if (Date.now() - lastReport > 100) report(); // at most 10 updates a second
            });
            break;
          } catch (err) {
            if (attempt >= 3) throw err;
            await new Promise((r) => setTimeout(r, 500 * attempt));
          }
        }
      }
      doneFiles++;
      setBytes(task, task.size ?? 0);
      report();
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, tasks.length) }, worker));
}

/** Fetches and parses JSON, with a clear error message on failure. */
export async function fetchJson<T>(url: string, fetchFn: typeof fetch = fetch): Promise<T> {
  const res = await fetchFn(url);
  if (!res.ok) throw new UserError('error.download', { status: res.status, url });
  return (await res.json()) as T;
}
