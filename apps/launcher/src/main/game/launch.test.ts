import { delimiter, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fabric, vanilla, windows } from './fixtures';
import { buildLaunchArgs, type LaunchOptions } from './launch';
import { gameDirs, mergeFabric } from './minecraft';

const options = (over: Partial<LaunchOptions> = {}): LaunchOptions => ({
  game: {
    javaPath: '/java/bin/java',
    authlibPath: '/data/authlib.jar',
    version: mergeFabric(vanilla, fabric),
    vanillaId: '1.21.1',
    dirs: gameDirs('/data'),
    libraryPaths: ['/data/libraries/a.jar', '/data/libraries/b.jar'],
  },
  gameDir: '/data/instance',
  yggdrasilUrl: 'https://mc.example.com/api/yggdrasil',
  session: { username: 'Ash', uuid: 'abc123', accessToken: 'secret-token' },
  ramMb: 6144,
  serverAddress: 'play.example.com',
  platform: windows,
  launcherName: 'mc-launcher',
  launcherVersion: '1.0.0',
  ...over,
});

describe('buildLaunchArgs', () => {
  const args = buildLaunchArgs(options());

  it('sets memory and the authlib-injector agent', () => {
    expect(args).toContain('-Xmx6144M');
    expect(args).toContain('-javaagent:/data/authlib.jar=https://mc.example.com/api/yggdrasil');
  });

  it('builds the classpath with libraries first and the client jar last', () => {
    const cp = args[args.indexOf('-cp') + 1]!;
    expect(cp.split(delimiter)).toEqual([
      '/data/libraries/a.jar',
      '/data/libraries/b.jar',
      join('/data', 'versions', '1.21.1', '1.21.1.jar'),
    ]);
  });

  it('puts JVM args, then the main class, then game args', () => {
    const main = args.indexOf(fabric.mainClass);
    expect(main).toBeGreaterThan(args.indexOf('-cp'));
    expect(args.slice(main + 1, main + 7)).toEqual([
      '--username',
      'Ash',
      '--uuid',
      'abc123',
      '--accessToken',
      'secret-token',
    ]);
  });

  it('joins the server directly and skips demo mode and macOS-only flags', () => {
    expect(args.slice(-2)).toEqual(['--quickPlayMultiplayer', 'play.example.com']);
    expect(args).not.toContain('--demo');
    expect(args).not.toContain('-XstartOnFirstThread');
  });

  it('adds the logging config', () => {
    expect(args).toContain(
      `-Dlog4j.configurationFile=${join('/data', 'assets', 'log_configs', 'client-1.21.2.xml')}`,
    );
  });

  it('does not join a server when no address is set', () => {
    expect(buildLaunchArgs(options({ serverAddress: undefined }))).not.toContain(
      '--quickPlayMultiplayer',
    );
  });
});
