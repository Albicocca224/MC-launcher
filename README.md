# MC Launcher

A private launcher system for our Cobblemon server (Minecraft 1.21.1 + Fabric):

- **Launcher** (Windows first): players log in with **our own accounts** (no Microsoft account),
  the launcher installs Java, Minecraft, Fabric and the modpack, keeps them in sync, and joins
  the server.
- **Backend**: accounts, invite codes, the Minecraft auth server (Yggdrasil API for
  authlib-injector), modpack downloads, and the admin panel.
- **Guard mod**: a server-side Fabric mod that only lets players in who started the game through
  the launcher with the current modpack.

```
 Player's PC                              VPS (Docker)                       Minecraft server
┌────────────────┐   login, modpack    ┌──────────────────────────┐       ┌──────────────────┐
│ Launcher       │ ──────────────────► │ Caddy (HTTPS)            │       │ Fabric 1.21.1    │
│  └ Minecraft   │                     │  └ Backend (Node)        │ ◄──── │  + authlib-inj.  │
│    + authlib-  │ ── join server ───────────────────────────────────────► │  + Guard mod     │
│      injector  │                     │      └ PostgreSQL        │       │  + Cobblemon ... │
└────────────────┘                     └──────────────────────────┘       └──────────────────┘
```

## Contents

1. [Repository layout](#repository-layout)
2. [Local development](#local-development)
3. [How login works](#how-login-works)
4. [VPS setup](#vps-setup)
5. [Minecraft server setup](#minecraft-server-setup)
6. [Configure and brand the launcher](#configure-and-brand-the-launcher)
7. [The Silvermons modpack](#the-silvermons-modpack)
8. [Adding or updating a mod](#adding-or-updating-a-mod)
9. [Releasing a new version](#releasing-a-new-version)
10. [GitHub settings](#github-settings)
11. [Security notes](#security-notes)
12. [Troubleshooting](#troubleshooting)

## Repository layout

| Folder            | What it is                                                      |
| ----------------- | --------------------------------------------------------------- |
| `apps/launcher`   | Electron + React launcher players install                       |
| `apps/backend`    | Fastify API: accounts, invites, auth server, modpack, admin API |
| `apps/admin`      | React admin panel (served by the backend at `/admin`)           |
| `packages/shared` | Types and rules shared by the apps (usernames, manifest, paths) |
| `mods/guard`      | Fabric server mod that only lets launcher players join          |
| `infra`           | Docker Compose files for local dev and production               |
| `.github`         | CI (every PR), Release (on tags) and Deploy (manual) workflows  |

## Local development

**You need:** Node.js 22 (`.nvmrc`), pnpm 10 (`corepack enable`), Docker Desktop.
For the guard mod also JDK 25.

```bash
pnpm install                                   # install everything
cp .env.example .env                           # local settings
pnpm --filter @mc/backend generate-key         # paste the output into SIGNING_PRIVATE_KEY in .env
pnpm dev:db                                    # start Postgres in Docker (+ a test database)
pnpm --filter @mc/backend db:deploy            # create the tables
pnpm --filter @mc/backend create-admin YourName   # prints your admin password
pnpm dev:backend                               # API on http://localhost:3000
pnpm dev:admin                                 # admin panel on http://localhost:5173/admin/
```

To try the launcher, create an invite in the admin panel, then run `pnpm dev:launcher`. In dev
mode it uses `apps/launcher/.env.development`, so it talks to `http://localhost:3000` and joins
`localhost` without you editing `launcher.config.ts`.

**Full end-to-end test on Windows** (local Fabric server with authlib-injector and the guard
mod, then log in and join): follow [docs/local-testing.md](docs/local-testing.md).

**Checks** (the same ones CI runs, run them before pushing):

```bash
pnpm check        # lint + typecheck + tests + build
pnpm format       # auto-fix formatting
cd mods/guard && ./gradlew build               # guard mod + its tests
```

**Database changes:** edit `apps/backend/prisma/schema.prisma`, then
`pnpm --filter @mc/backend db:migrate --name what_changed`. Commit the new folder in
`prisma/migrations`. Production applies migrations automatically when the backend starts.

**Git workflow:** create a branch (`feat/...`, `fix/...`), make small commits, open a PR into
`main`, wait for CI to be green, merge.

## How login works

1. The launcher logs in through the backend's **Yggdrasil API** (`/api/yggdrasil`), the same
   protocol Minecraft uses with Mojang. It gets an access token and stores it encrypted
   (Windows DPAPI via Electron `safeStorage`).
2. Minecraft is started with `-javaagent:authlib-injector.jar=https://<domain>/api/yggdrasil`,
   so the game talks to our backend instead of Mojang.
3. The Minecraft server runs `online-mode=true` with the same agent, so it asks our backend
   whether the player really logged in. Only our accounts can join, and bans apply instantly.
4. Before starting the game the launcher reports "launched with modpack version N"; the guard
   mod checks that when the player joins.

## VPS setup

> **Hosting on your own PC instead?** Follow [docs/home-server.md](docs/home-server.md) and skip
> this section, the next one and the **Deploy** workflow.

One small Linux VPS (2 vCPU / 4 GB) is enough for the backend + database. If the Minecraft
server runs on the same machine, add 6-8 GB RAM. These steps assume Ubuntu 24.04.

1. **Domain:** create a DNS `A` record, e.g. `mc.example.com` → your VPS IP.
2. **Install Docker** (as root):
   ```bash
   curl -fsSL https://get.docker.com | sh
   adduser deploy && usermod -aG docker deploy
   ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw allow 25565 && ufw enable
   ```
3. **Deploy key:** on your PC run `ssh-keygen -t ed25519 -f deploy_key -N ""`. Add
   `deploy_key.pub` to `/home/deploy/.ssh/authorized_keys` on the VPS. Keep `deploy_key` for the
   GitHub secret `VPS_SSH_KEY` (see [GitHub settings](#github-settings)), then delete it locally.
4. **Config** (as `deploy`):
   ```bash
   mkdir -p ~/mc-launcher/infra && cd ~/mc-launcher/infra
   # copy infra/.env.production.example from this repo to ./.env, then fill it in:
   nano .env
   ```
   Generate secrets with `openssl rand -hex 32` and the signing key with
   `pnpm --filter @mc/backend generate-key` on your PC. **Generate the signing key once**; if it
   changes, restart the Minecraft server.
5. **Let the VPS download the backend image.** GitHub makes a new image private at first, even for a
   public repo. After the first release open your GitHub profile → **Packages** →
   `mc-launcher-backend` → **Package settings** → **Change visibility** → **Public**. To keep it
   private instead, log in to GHCR once with a GitHub token that
   has `read:packages`: `echo <token> | docker login ghcr.io -u <github-user> --password-stdin`.
6. **First deploy:** make a release (see below), then run the **Deploy** workflow. It copies
   `docker-compose.yml`, `Caddyfile` and `backup.sh` to the VPS and starts everything.
7. **Create your admin:**
   ```bash
   cd ~/mc-launcher/infra
   docker compose exec backend node dist/scripts/create-admin.js YourName
   ```
   It prints your password. Open `https://mc.example.com/admin/` and log in.

**Backups** are written daily to `~/mc-launcher/infra/backups` (kept 14 days). Copy them
off the server now and then, together with `.env` (it holds the signing key). Uploaded modpack
files are not in the backup: keep your prepared modpack folder, so you can upload it again.

To restore (this replaces the current data):

```bash
cd ~/mc-launcher/infra
docker compose stop backend
gunzip -c backups/db-XXXX.sql.gz | docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U mc mc_launcher
docker compose start backend
```

## Minecraft server setup

You can use the optional service in `infra/docker-compose.yml` or any Fabric server you run
yourself. Either way:

1. **authlib-injector:** download `authlib-injector-1.2.8.jar` from
   [its GitHub releases](https://github.com/yushijinhun/authlib-injector/releases) (the same
   version the launcher uses) and start the server with:
   ```
   java -javaagent:authlib-injector.jar=https://mc.example.com/api/yggdrasil -Xmx6G -jar fabric-server-launch.jar nogui
   ```
2. **server.properties:**
   ```
   online-mode=true
   enforce-secure-profile=false
   max-players=20
   ```
   (`enforce-secure-profile=false` because our auth server does not issue Mojang chat-signing keys.)
3. **Mods:** put the server-side mods in `mods/`: Fabric API, Cobblemon and the addons that are
   needed on the server, plus `launcher-guard-<version>.jar` from the GitHub release.
4. **Guard config:** start once, then edit `config/launcher-guard.json`:
   ```json
   {
     "backendUrl": "https://mc.example.com",
     "apiKey": "<GUARD_API_KEY from .env>",
     "enabled": true,
     "timeoutSeconds": 5
   }
   ```
   Restart. The log should say `Launcher guard is active`.

**Using the compose service:** put `authlib-injector.jar` in `~/mc-launcher/infra/minecraft/`
and the mods in `~/mc-launcher/infra/minecraft/mods/`, then
`docker compose --profile minecraft up -d`. The server files live in `infra/minecraft/`.

## Configure and brand the launcher

Everything players see is in **`apps/launcher/launcher.config.ts`**:

```ts
serverName: 'Cobblemon Server',          // window title and login screen
backendUrl: 'https://mc.example.com',    // your domain, no trailing slash
serverAddress: 'play.example.com',       // Minecraft server address (joined automatically)
discordUrl: 'https://discord.gg/...',    // Discord button
```

The installer name and app id are in `apps/launcher/electron-builder.yml` (`productName`,
`appId`). The app icon is `icon.ico` (Windows) and `icon.png` (macOS/Linux) in
`apps/launcher/build/`.

**Design:** colors and fonts are CSS variables at the top of
`apps/launcher/src/renderer/src/styles.css`. The pixel-art meadow is drawn in code in
`apps/launcher/src/renderer/src/scene/`, and its colors follow the player's local time (day,
evening, night).

**Languages:** the launcher is in Russian and English. It starts in the system language, and
players can switch with the RU/EN buttons. All texts are in `apps/launcher/src/i18n/`. To add a
language, copy `en.ts`, translate it, and add it to `languages` in `index.ts`. If you change an
error message in the backend, update `SERVER_ERRORS` in `apps/launcher/src/main/errors.ts` too,
or players will see it untranslated.

Minecraft and Fabric loader versions are **not** in this file: set them in the admin panel
(**Modpack** tab), so they change without a new launcher release.

## The Silvermons modpack

The modpack is built from a CurseForge instance (Silvermons, Cobblemon 1.8.4). Mod files are not
in this repo, because it is public and some of the mods do not allow redistribution. The repo only
has the recipe: `modpack/silvermons.json` says which mods also go on the server and which settings
players start with, and `modpack/options.txt` has the default key bindings.

```bash
node scripts/prepare-modpack.mjs "C:\Users\you\curseforge\minecraft\Instances\Silvermons (Cobblemon)"
```

The script only reads the instance and writes two folders:

- `build/modpack/client`: what players download. Upload it in the admin panel (**Modpack** tab),
  keeping the folder structure.
- `build/modpack/server`: copy `mods/` and `config/` to the Minecraft server and add the guard mod.
  For the local server, `scripts/setup-local-server.ps1` does this for you.

**Default settings:** files under `defaults/` (`defaults/options.txt`, `defaults/config/...`) are
copied to a player's game folder only if the file is not there yet, so players keep their own
graphics settings and key bindings. Files directly in `config/` are replaced whenever the pack ships
a new version of them.

**Java:** Cobblemon starts only on Java 21, not on newer versions. The launcher installs the right
one for players; on the server, check `java -version`.

## Adding or updating a mod

**The whole pack at once** (first setup or a big update): prepare a folder with `mods`, `config`
and so on inside. In the admin panel open **Modpack** → **Upload a whole modpack folder**, choose
it, check the summary and click **Publish to players**. Only new and changed files are uploaded,
and players get everything together as one new version.

**Single files:**

1. Admin panel → **Modpack** → folder `mods` → choose the jar(s) → **Upload**. Uploading a file
   with the same name replaces it. Config files go into `config` (e.g. `config/cobblemon`).
2. The modpack version goes up by one. Players get the change the next time they press
   **Play**; any mod not in the list is deleted from their `mods` folder.
   Outside `mods`, a file the player changed (e.g. a mod's settings) is kept until you upload a
   new version of that file.
3. **Also update the server's `mods` folder** if the mod runs on the server, then restart it.
   Players still on the old version are kicked with "Your modpack is out of date" until they
   press Play again.

To remove a mod, click **Remove** next to it (and remove it from the server too).

## Releasing a new version

1. Merge everything into `main` and make sure CI is green.
2. Tag and push:
   ```bash
   git checkout main && git pull
   git tag v1.0.0
   git push origin v1.0.0
   ```
3. The **Release** workflow builds and publishes:
   - `Cobblemon-Launcher-Setup-1.0.0.exe` + `latest.yml` to GitHub Releases (installed
     launchers update themselves from here),
   - `launcher-guard-1.0.0.jar` to the same release,
   - `ghcr.io/<owner>/mc-launcher-backend:1.0.0` and `:latest`.
     The release stays a hidden draft until all of these are ready. It stops right away if
     `launcher.config.ts` still has example addresses or the tag is not on `main`.
4. Deploy the backend: GitHub → **Actions** → **Deploy** → **Run workflow** → version `1.0.0`.
5. Share the installer link in Discord for new players. The installer is not code-signed, so
   Windows SmartScreen shows "Windows protected your PC" → **More info** → **Run anyway**.

## GitHub settings

**Secrets** (Settings → Secrets and variables → Actions):

| Secret            | Used by | Value                                                                    |
| ----------------- | ------- | ------------------------------------------------------------------------ |
| `VPS_HOST`        | Deploy  | VPS IP or hostname                                                       |
| `VPS_USER`        | Deploy  | `deploy`                                                                 |
| `VPS_SSH_KEY`     | Deploy  | the private `deploy_key`                                                 |
| `VPS_KNOWN_HOSTS` | Deploy  | output of `ssh-keyscan <VPS_HOST>`                                       |
| `RELEASES_TOKEN`  | Release | only if releases go to another repo (token with `contents: write` there) |

**Variables:** `RELEASES_REPO` (optional, e.g. `owner/launcher-releases`) to publish releases in
a separate public repo. Then also set `publish.owner`/`repo` in `electron-builder.yml`.

**Block merging when CI fails** (Settings → Branches → Add rule for `main`): require a pull
request and the status checks _Lint, typecheck, test, build_, _Launcher tests on Windows_,
_Guard mod (Gradle build + JUnit)_ and _Backend Docker image builds_. On a private repo this
needs GitHub Pro (or make the repo public).

**Auto-update and private repos:** installed launchers download updates from GitHub Releases
without a token, so the releases must be public: either a public repo, or `RELEASES_REPO`.

## Security notes

- Passwords are hashed with argon2id; access tokens are stored only as SHA-256 hashes;
  login, registration and admin login are rate-limited; passwords and tokens are never logged.
- The admin session is an httpOnly, SameSite=Strict, https-only cookie.
- Secrets live only in `.env` files on the server and in GitHub Secrets. Never commit them.
- Every download in the launcher is checked against a SHA-256/SHA-1 hash; modpack paths are
  validated on upload **and** in the launcher.
- **Be realistic about the guard:** a determined player with a valid account could fake the
  launcher's "I launched" call and join with a modified client. The guard stops casual misuse.
  The real protection is that only our accounts can join, and admins can ban them.

## Troubleshooting

| Problem                                               | Fix                                                                                            |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Launcher: "Cannot reach the server"                   | Check `backendUrl`, that the domain resolves, and `docker compose ps` on the VPS.              |
| Game closes right away                                | Open game folder → `launcher-logs/game.log`. Often too little RAM or a broken mod.             |
| Kicked: "Please start the game with the launcher"     | Press Play in the launcher (joins via other clients are refused). Launches count for 12 hours. |
| Kicked: "modpack is out of date"                      | Close the game and press Play again.                                                           |
| Server log: `Invalid session` / players can't join    | authlib-injector URL on the server must be exactly `https://<domain>/api/yggdrasil`.           |
| Server: "Launcher guard is OFF"                       | Fill `backendUrl` and `apiKey` in `config/launcher-guard.json`.                                |
| Admin panel says "Admins only"                        | Run `create-admin` for your account (it promotes existing users).                              |
| Backend logs: `Missing required environment variable` | Fill in `infra/.env` on the VPS.                                                               |
