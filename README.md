# MC Launcher

Private launcher system for our Cobblemon server: a Windows launcher, an account/auth backend,
an admin panel and a small server-side guard mod. A full setup guide comes in a later PR.

## Repository layout

| Folder            | What it is                                             |
| ----------------- | ------------------------------------------------------ |
| `apps/launcher`   | Electron + React launcher players install              |
| `apps/backend`    | Fastify API: accounts, invites, auth server, modpack   |
| `apps/admin`      | React admin panel                                      |
| `packages/shared` | Types and helpers used by the apps above               |
| `mods/guard`      | Fabric server mod that only lets launcher players join |
| `infra`           | Docker Compose files                                   |

## Local development

Requirements: Node.js 22 (see `.nvmrc`), pnpm 10 (`corepack enable`), Docker.

```bash
pnpm install          # install everything
cp .env.example .env  # then edit values
pnpm dev:db           # start Postgres in Docker
pnpm dev:backend      # API on http://localhost:3000 (try /health)
pnpm dev:admin        # admin panel on http://localhost:5173
pnpm dev:launcher     # opens the launcher window
```

Before pushing, run the same checks as CI:

```bash
pnpm check            # lint + typecheck + tests + build
pnpm format           # auto-fix formatting
```
