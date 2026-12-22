import { createHash } from 'node:crypto';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { downloadAll, isFileValid } from './download';

const sha1 = (s: string) => createHash('sha1').update(s).digest('hex');
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/** A fake fetch that serves fixed text per URL and counts calls. */
function fakeFetch(files: Record<string, string>) {
  const calls: string[] = [];
  const fn = (async (url: string) => {
    calls.push(url);
    const body = files[url];
    return body === undefined ? new Response('missing', { status: 404 }) : new Response(body);
  }) as unknown as typeof fetch;
  return { fn, calls };
}

describe('downloadAll', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'dl-'));
  });

  it('downloads files and verifies their hash', async () => {
    const { fn } = fakeFetch({ 'https://x/a': 'hello', 'https://x/b': 'world' });
    const progress: number[] = [];
    await downloadAll(
      [
        { url: 'https://x/a', dest: join(dir, 'sub', 'a.txt'), sha1: sha1('hello') },
        { url: 'https://x/b', dest: join(dir, 'b.txt'), sha256: sha256('world'), size: 5 },
      ],
      { fetchFn: fn, onProgress: (p) => progress.push(p.doneFiles) },
    );
    expect(await readFile(join(dir, 'sub', 'a.txt'), 'utf8')).toBe('hello');
    expect(await readFile(join(dir, 'b.txt'), 'utf8')).toBe('world');
    expect(progress.at(-1)).toBe(2);
  });

  it('skips files that are already correct', async () => {
    await writeFile(join(dir, 'a.txt'), 'hello');
    const { fn, calls } = fakeFetch({ 'https://x/a': 'hello' });
    await downloadAll([{ url: 'https://x/a', dest: join(dir, 'a.txt'), sha1: sha1('hello') }], {
      fetchFn: fn,
    });
    expect(calls).toHaveLength(0);
  });

  it('replaces corrupt files', async () => {
    await writeFile(join(dir, 'a.txt'), 'tampered');
    const { fn } = fakeFetch({ 'https://x/a': 'hello' });
    const task = { url: 'https://x/a', dest: join(dir, 'a.txt'), sha1: sha1('hello') };
    expect(await isFileValid(task)).toBe(false);
    await downloadAll([task], { fetchFn: fn });
    expect(await readFile(task.dest, 'utf8')).toBe('hello');
  });

  it('fails when the server sends the wrong content', async () => {
    const { fn, calls } = fakeFetch({ 'https://x/a': 'evil' });
    await expect(
      downloadAll([{ url: 'https://x/a', dest: join(dir, 'a.txt'), sha1: sha1('hello') }], {
        fetchFn: fn,
      }),
    ).rejects.toMatchObject({ text: { key: 'error.checksum' } });
    expect(calls).toHaveLength(3); // retried
  });

  it('reports progress inside a big file, by size', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'dl-'));
    const fractions: number[] = [];
    const fetchFn = (async () =>
      new Response(
        new ReadableStream({
          async start(controller) {
            for (let i = 0; i < 4; i++) {
              controller.enqueue(new Uint8Array(25));
              await new Promise((r) => setTimeout(r, 120));
            }
            controller.close();
          },
        }),
      )) as unknown as typeof fetch;
    await downloadAll([{ url: 'https://s/big', dest: join(dir, 'big'), size: 100 }], {
      fetchFn,
      onProgress: (p) => fractions.push(p.fraction),
    });
    expect(fractions[0]).toBe(0);
    expect(fractions.at(-1)).toBe(1);
    expect(fractions.some((f) => f > 0 && f < 1)).toBe(true);
  });
});
