# Testing everything on your own Windows PC

This guide runs the whole system on one Windows PC: the backend and database, the admin
panel, a real Fabric server with authlib-injector and the guard mod, and the launcher. At the
end you log in with the launcher and join your local server.

You will have **4 terminals** open at the end (backend, admin panel, Minecraft server,
launcher). Use PowerShell or Windows Terminal, and run every command from the repo folder.

## 1. Install the tools (once)

| Tool                                   | Why                            | Check with      |
| -------------------------------------- | ------------------------------ | --------------- |
| [Git](https://git-scm.com)             | get the code                   | `git --version` |
| [Node.js 22 LTS](https://nodejs.org)   | backend, admin panel, launcher | `node -v`       |
| pnpm (run `corepack enable`)           | installs the packages          | `pnpm -v`       |
| [Docker Desktop](https://docker.com)   | runs Postgres                  | `docker -v`     |
| [Temurin JDK 21](https://adoptium.net) | runs the Minecraft server (21) | `java -version` |

Start Docker Desktop before going on. You don't need to install Java for the _game_: the
launcher downloads its own Java the first time you press Play.

## 2. Backend and database (terminal 1)

```powershell
git clone https://github.com/Albicocca224/MC-launcher.git
cd MC-launcher
pnpm install
copy .env.example .env
pnpm --filter @mc/backend generate-key
```

Open `.env` in your editor and change two lines:

- `SIGNING_PRIVATE_KEY=` paste the long line that `generate-key` printed.
- `GUARD_API_KEY=` type any long random text, such as `local-test-key-123456`.

Then create the database and your admin account, and start the backend:

```powershell
pnpm dev:db
pnpm --filter @mc/backend db:deploy
pnpm --filter @mc/backend create-admin YourName
pnpm dev:backend
```

`create-admin` prints a password, so save it. When the backend is running,
http://localhost:3000/api/yggdrasil shows some JSON. Leave this terminal open.

## 3. Admin panel (terminal 2)

```powershell
pnpm dev:admin
```

Open http://localhost:5173/admin/ and log in with `YourName` and the password from step 2.

- **Invites** → create an invite and copy the code. You need it in step 5.
- **Modpack** (optional): upload mod jars here. Every jar you upload must also go in
  `local-server\mods` (step 4), because the server needs the same mods as the players.
  To start, test with no mods at all. For the real modpack, see
  [The Silvermons modpack](../README.md#the-silvermons-modpack).

## 4. Minecraft server (terminal 3)

The setup script downloads everything the server needs into a `local-server` folder. Git
ignores that folder. The script installs the Fabric server for the versions your backend is
set to, plus authlib-injector, Fabric API, and the guard mod and its config.

**Get the guard mod first.** Pick one of these:

- **Easiest:** on GitHub open **Actions** → the latest green **CI** run on `main` →
  **Artifacts** → download `launcher-guard`. Unzip it, create the folder `local-server\mods`,
  and put the jar inside (not the `-sources` jar).
- **Build it yourself** (needs JDK 25): `cd mods\guard` then `.\gradlew.bat build`, then
  `cd ..\..`. The script finds the jar on its own.

Then run:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup-local-server.ps1
local-server\start.bat
```

The first start takes a minute. It's ready when you see `Done (...)! For help, type "help"`.
The log should also show `Launcher guard is active (backend: http://localhost:3000)`. If it
says the guard is OFF or disabled, check `local-server\config\launcher-guard.json`.

Options: `-Memory 6G` gives the server more RAM. `-ServerDir D:\mc-test` puts the server
somewhere else. Run the script again whenever you change the Minecraft or Fabric version in
the admin panel.

## 5. Launcher (terminal 4)

```powershell
pnpm dev:launcher
```

In dev mode the launcher uses `apps/launcher/.env.development`, so it talks to
`http://localhost:3000` and joins `localhost`. You don't need to edit `launcher.config.ts`.
Release builds ignore that file.

1. Click **Have an invite code? Create an account**, choose a Minecraft name and password, and paste the invite code.
2. Press **Play**. The first time, it downloads Java, Minecraft, Fabric and the modpack
   (a few hundred MB), then starts the game and joins your server.

## 6. What to check

| Test                                                                                      | Expected                                           |
| ----------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Join with the launcher                                                                    | You're in the world with your name                 |
| Server log during that join                                                               | No "failed to verify username" error               |
| Admin panel → Users → ban a second test player (you cannot ban yourself), then join       | Refused; logging in to the launcher shows "banned" |
| Unban, then start Minecraft another way (e.g. the official launcher) and join `localhost` | Refused by the server                              |
| Upload a mod in the admin panel without restarting the launcher, then press Play          | The launcher downloads it first                    |
| Put any extra jar in the game's `mods` folder, press Play                                 | The launcher removes it                            |

The launcher's **Open game folder** button shows where the game files live.

## When something goes wrong

- **"Could not reach http://localhost:3000"** in the setup script: the backend (step 2) isn't
  running.
- **`db:deploy` can't connect:** Docker Desktop isn't running, or port 5432 is already used by
  another Postgres installation on your PC.
- **"Failed to verify username"** when joining: the server wasn't started with `start.bat`
  (authlib-injector is missing), or the backend URL in `start.bat` is wrong.
- **Kicked with "Please start the game with the ... launcher":** you joined without pressing Play in the launcher,
  more than `LAUNCH_VALID_HOURS` ago, or the modpack changed since your last Play.
- **Mod mismatch errors:** the mods in `local-server\mods` and in the admin panel don't match.
  The guard mod is server-only, so it is the one jar that should _not_ be in the admin panel.
- **Start over with a clean database:** `docker compose -f infra/docker-compose.dev.yml down -v`,
  then repeat step 2 from `pnpm dev:db`.
