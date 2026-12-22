# Build from the repository root:  docker build -f apps/backend/Dockerfile .
FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile \
 && pnpm --filter @mc/backend... --filter @mc/admin... build \
 && pnpm --filter @mc/backend deploy --prod --legacy /out

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out .
# The admin panel is a static site served by the backend at /admin.
COPY --from=build /repo/apps/admin/dist ./admin
ENV ADMIN_DIR=/app/admin
# The modpack volume takes its owner from this folder. Without it Docker creates the folder as
# root, and the backend (which runs as "node") cannot save uploaded mods.
RUN mkdir -p /data/modpack && chown node:node /data/modpack
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --start-interval=2s \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1
# Apply any new database migrations, then start the API. `exec` lets Node receive Docker's stop
# signal, so it shuts down cleanly instead of being killed after 10 seconds.
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy && exec node dist/server.js"]
