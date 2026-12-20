# Launcher Guard (server mod)

Server-side Fabric mod (Minecraft 1.21.1, Java 21) that only lets players in who started the
game through our launcher with the current modpack version. Others are disconnected during
login with a friendly message.

## How it works

1. When a player presses **Play**, the launcher tells the backend
   `POST /api/launcher/launch { manifestVersion }`.
2. When the player logs in, this mod asks `GET /api/guard/check?uuid=...` (with a secret key).
3. The backend says no if the player never launched (or more than 12 hours ago), if their
   modpack version is outdated, or if they are banned.
4. If the backend can't be reached, the player is not let in ("fail closed").

**Honest limits:** a determined player with a valid account could send step 1 themselves and
join with a different client. This guard stops casual misuse; the real protection is that only
accounts from our backend can join (authlib-injector + online mode), plus bans.

## Install

1. Build: `./gradlew build` (or download `launcher-guard-*.jar` from a GitHub release).
2. Copy `build/libs/launcher-guard-<version>.jar` into the server's `mods/` folder
   (Fabric API must be installed too).
3. Start the server once; it creates `config/launcher-guard.json`.
4. Fill in `backendUrl` and `apiKey` (same as `GUARD_API_KEY` in the backend `.env`), restart.

## Develop

Building needs **JDK 25** (Fabric's Gradle plugin requires it); the mod itself is compiled for
Java 21, which is what the Minecraft server runs.

```bash
./gradlew test    # unit tests
./gradlew build   # jar in build/libs/
```
