import type { FabricProfile, Platform, VersionJson } from './types';

/** A trimmed-down copy of Mojang's 1.21.1 version JSON, enough for tests. */
export const vanilla: VersionJson = {
  id: '1.21.1',
  type: 'release',
  mainClass: 'net.minecraft.client.main.Main',
  assets: '17',
  assetIndex: { id: '17', sha1: 'aaa', size: 1, url: 'https://piston-meta.mojang.com/17.json' },
  downloads: { client: { sha1: 'ccc', size: 2, url: 'https://piston-data.mojang.com/client.jar' } },
  logging: {
    client: {
      argument: '-Dlog4j.configurationFile=${path}',
      file: { id: 'client-1.21.2.xml', sha1: 'lll', size: 3, url: 'https://x/log.xml' },
    },
  },
  libraries: [
    {
      name: 'org.ow2.asm:asm:9.3',
      downloads: {
        artifact: {
          path: 'org/ow2/asm/asm/9.3/asm-9.3.jar',
          sha1: 'old',
          size: 1,
          url: 'https://libraries.minecraft.net/asm-9.3.jar',
        },
      },
    },
    {
      name: 'org.lwjgl:lwjgl:3.3.3:natives-windows',
      downloads: {
        artifact: {
          path: 'org/lwjgl/lwjgl/3.3.3/lwjgl-3.3.3-natives-windows.jar',
          sha1: 'w',
          size: 1,
          url: 'https://libraries.minecraft.net/w.jar',
        },
      },
      rules: [{ action: 'allow', os: { name: 'windows' } }],
    },
    {
      name: 'org.lwjgl:lwjgl:3.3.3:natives-linux',
      downloads: {
        artifact: {
          path: 'org/lwjgl/lwjgl/3.3.3/lwjgl-3.3.3-natives-linux.jar',
          sha1: 'l',
          size: 1,
          url: 'https://libraries.minecraft.net/l.jar',
        },
      },
      rules: [{ action: 'allow', os: { name: 'linux' } }],
    },
  ],
  arguments: {
    game: [
      '--username',
      '${auth_player_name}',
      '--uuid',
      '${auth_uuid}',
      '--accessToken',
      '${auth_access_token}',
      { rules: [{ action: 'allow', features: { is_demo_user: true } }], value: '--demo' },
      {
        rules: [{ action: 'allow', features: { is_quick_play_multiplayer: true } }],
        value: ['--quickPlayMultiplayer', '${quickPlayMultiplayer}'],
      },
    ],
    jvm: [
      { rules: [{ action: 'allow', os: { name: 'osx' } }], value: ['-XstartOnFirstThread'] },
      '-Djava.library.path=${natives_directory}',
      '-cp',
      '${classpath}',
    ],
  },
  javaVersion: { majorVersion: 21 },
};

export const fabric: FabricProfile = {
  id: 'fabric-loader-0.19.5-1.21.1',
  inheritsFrom: '1.21.1',
  mainClass: 'net.fabricmc.loader.impl.launch.knot.KnotClient',
  arguments: { game: [], jvm: ['-DFabricMcEmu= net.minecraft.client.main.Main '] },
  libraries: [
    { name: 'org.ow2.asm:asm:9.8', url: 'https://maven.fabricmc.net/', sha1: 'new', size: 5 },
    { name: 'net.fabricmc:fabric-loader:0.19.5', url: 'https://maven.fabricmc.net/' },
  ],
};

export const windows: Platform = { os: 'windows', arch: 'x86_64', features: {} };
export const linux: Platform = { os: 'linux', arch: 'x86_64', features: {} };
