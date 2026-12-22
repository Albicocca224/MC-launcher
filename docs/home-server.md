# Running production on your own Windows PC

The backend, database and Minecraft server run on your PC. You don't need a static IP, router
settings or a domain: two free tunnels give you addresses that stay the same when your home IP
changes, and they work even if your provider shares one IP between many homes (CGNAT).

| What                      | Reached through                                          | Address looks like              |
| ------------------------- | -------------------------------------------------------- | ------------------------------- |
| Backend, mods, admin page | [Tailscale Funnel](https://tailscale.com/kb/1223/funnel) | `https://my-pc.tail1234.ts.net` |
| Minecraft server          | [playit.gg](https://playit.gg)                           | `something.joinmc.link`         |

Players install nothing extra. They only need the launcher.

**Good to know**

- Players can log in and play only while this PC is on, awake and connected.
- If you also play on this PC, 16 GB RAM is the minimum: 6 GB server, 4-6 GB game, plus Docker.
- Funnel has a speed limit Tailscale does not publish, so the first mod download may be slow.
- playit's free plan may route players through a distant region, which raises ping. If that
  happens, its paid plan lets you choose the region.
- If you move to a VPS later, both addresses change, so players need a new launcher release.

## 1. Install (once)

1. [Docker Desktop](https://docker.com). In its settings turn on **Start Docker Desktop when you
   sign in**.
2. [Tailscale](https://tailscale.com/download). Log in. On the
   [DNS page](https://login.tailscale.com/admin/dns) check that **MagicDNS** and **HTTPS
   Certificates** are on. Rename the PC in Tailscale **now** if you want a nicer address: changing
   it later breaks released launchers.
3. [Temurin JDK 21](https://adoptium.net), exactly version 21, for the Minecraft server.
4. In Windows power settings set **Sleep** to **Never** while plugged in.

## 2. Start the backend and set up the server

From the repo folder in PowerShell:

```powershell
node scripts\prepare-modpack.mjs "C:\Users\you\curseforge\minecraft\Instances\Silvermons (Cobblemon)"
powershell -ExecutionPolicy Bypass -File scripts\setup-home-server.ps1 -Admin YourName
```

The first time, Tailscale prints a link: open it and allow Funnel. At the end the script prints
your **launcher address**, and higher up your **admin password**. The address can take up to 10
minutes to start working.

Then open `<launcher address>/admin/`, go to **Modpack**, choose the folder `build\modpack\client`
under **Upload a whole modpack folder** and click **Publish to players**.

**Copy `infra\.env` somewhere safe.** It holds the server's secrets.

## 3. Start Minecraft and open it to players

1. Run `home-server\start.bat` and wait for `Done`. Keep the window open.
2. Create a [playit.gg](https://playit.gg) account, install its Windows program and link it to the
   account. Add a tunnel of type **Minecraft Java** to `127.0.0.1`, port `25565`. Note its address.

## 4. Release the launcher

Put both addresses into `apps/launcher/launcher.config.ts`:

```ts
backendUrl: 'https://my-pc.tail1234.ts.net', // no slash at the end
serverAddress: 'something.joinmc.link',
```

Then follow [Releasing a new version](../README.md#releasing-a-new-version), without the deploy
step. After the first release run `setup-home-server.ps1` again and restart the Minecraft server:
it downloads the guard mod, which lets in only players who use the launcher. The server log should
say `Launcher guard is active`.

Before you tell players, install the launcher from the release on another PC on another network
(for example a phone hotspot) and join.

## Every day

- After a restart, Docker, the backend and Funnel come back when you sign in to Windows. Start
  `home-server\start.bat` yourself.
- **Update:** `git pull`, then run `setup-home-server.ps1` again (without `-Admin`).
- **New mods:** run `prepare-modpack.mjs`, then `setup-home-server.ps1`, upload
  `build\modpack\client` in the admin panel and restart the Minecraft server.
- **Backups:** the database is saved daily to `infra\backups`. The world is not: stop the server
  and copy `home-server\world` now and then. Keep copies on another disk.
- **Take it offline:** close the Minecraft window and run `tailscale funnel reset`.
