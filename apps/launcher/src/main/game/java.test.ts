import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { adoptiumPlatform, adoptiumUrl, findJavaExecutable } from './java';

describe('adoptium helpers', () => {
  it('maps Node platform names to Adoptium names', () => {
    expect(adoptiumPlatform('win32', 'x64')).toEqual({ os: 'windows', arch: 'x64' });
    expect(adoptiumPlatform('darwin', 'arm64')).toEqual({ os: 'mac', arch: 'aarch64' });
    expect(adoptiumPlatform('linux', 'x64')).toEqual({ os: 'linux', arch: 'x64' });
  });

  it('asks for a Java 21 JRE', () => {
    expect(adoptiumUrl('windows', 'x64')).toBe(
      'https://api.adoptium.net/v3/assets/latest/21/hotspot?architecture=x64&image_type=jre&os=windows&vendor=eclipse',
    );
  });
});

describe('findJavaExecutable', () => {
  it('finds javaw.exe inside the top-level folder of the archive', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'jre-'));
    await mkdir(join(dir, 'jdk-21.0.5+11-jre', 'bin'), { recursive: true });
    await writeFile(join(dir, 'jdk-21.0.5+11-jre', 'bin', 'javaw.exe'), '');
    expect(await findJavaExecutable(dir, 'windows')).toBe(
      join(dir, 'jdk-21.0.5+11-jre', 'bin', 'javaw.exe'),
    );
    expect(await findJavaExecutable(dir, 'linux')).toBeNull();
  });
});
