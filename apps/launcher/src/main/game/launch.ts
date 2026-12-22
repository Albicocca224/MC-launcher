import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, open } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import type { InstalledGame } from './install';
import { resolveArguments } from './rules';
import type { Platform } from './types';

export interface LaunchOptions {
  game: InstalledGame;
  /** The player's instance folder: mods/, config/, saves/, logs/ ... */
  gameDir: string;
  /** URL of our Yggdrasil API, e.g. https://mc.example.com/api/yggdrasil */
  yggdrasilUrl: string;
  session: { username: string; uuid: string; accessToken: string };
  ramMb: number;
  /** "host" or "host:port"; when set, the game joins this server right after starting. */
  serverAddress?: string;
  platform: Platform;
  launcherName: string;
  launcherVersion: string;
}

/** Builds the full `java ...` argument list. Pure function, so it is easy to unit test. */
export function buildLaunchArgs(opts: LaunchOptions): string[] {
  const { game, platform } = opts;
  const { version, dirs } = game;
  const classpath = [
    ...game.libraryPaths,
    join(dirs.versions, game.vanillaId, `${game.vanillaId}.jar`),
  ];

  const withFeatures: Platform = {
    ...platform,
    features: { ...platform.features, is_quick_play_multiplayer: Boolean(opts.serverAddress) },
  };
  const vars: Record<string, string> = {
    auth_player_name: opts.session.username,
    auth_uuid: opts.session.uuid,
    auth_access_token: opts.session.accessToken,
    auth_xuid: '0',
    clientid: '0',
    user_type: 'mojang',
    version_name: version.id,
    version_type: opts.launcherName,
    game_directory: opts.gameDir,
    assets_root: dirs.assets,
    assets_index_name: version.assetIndex.id,
    natives_directory: join(dirs.versions, game.vanillaId, 'natives'),
    library_directory: dirs.libraries,
    classpath_separator: delimiter,
    classpath: classpath.join(delimiter),
    launcher_name: opts.launcherName,
    launcher_version: opts.launcherVersion,
    quickPlayMultiplayer: opts.serverAddress ?? '',
  };

  const jvm = [
    `-Xms${Math.min(2048, opts.ramMb)}M`,
    `-Xmx${opts.ramMb}M`,
    '-XX:+UseG1GC',
    // Send Minecraft's login and multiplayer checks to our server instead of Mojang's.
    `-javaagent:${game.authlibPath}=${opts.yggdrasilUrl}`,
    ...resolveArguments(version.arguments.jvm, withFeatures, vars),
  ];
  const logging = version.logging?.client;
  if (logging) {
    jvm.push(
      logging.argument.replace('${path}', join(dirs.assets, 'log_configs', logging.file.id)),
    );
  }
  const gameArgs = resolveArguments(version.arguments.game, withFeatures, vars);
  return [...jvm, version.mainClass, ...gameArgs];
}

/**
 * Starts Minecraft. Output goes to launcher-logs/game.log inside the game folder,
 * which is the first place to look when the game does not start.
 * Throws if Java itself cannot be started (e.g. removed by an antivirus).
 */
export async function startGame(opts: LaunchOptions): Promise<ChildProcess> {
  await mkdir(opts.gameDir, { recursive: true });
  const logDir = join(opts.gameDir, 'launcher-logs');
  await mkdir(logDir, { recursive: true });
  const log = await open(join(logDir, 'game.log'), 'w');
  try {
    // The game writes straight to the file, so logging continues if the launcher is closed.
    const child = spawn(opts.game.javaPath, buildLaunchArgs(opts), {
      cwd: opts.gameDir,
      stdio: ['ignore', log.fd, log.fd],
      windowsHide: true,
    });
    await once(child, 'spawn'); // rejects if the process could not start
    return child;
  } finally {
    await log.close(); // the game has its own copy of the file handle
  }
}
