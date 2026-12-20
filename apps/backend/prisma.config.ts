// Prisma CLI configuration (used by `prisma migrate`, `prisma generate`, ...).
import { defineConfig } from 'prisma/config';

// In local development, read DATABASE_URL from the repo's .env file (if there is one).
try {
  process.loadEnvFile('../../.env');
} catch {
  // No .env file: fine in Docker and CI, where real environment variables are set.
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: {
    // Not needed for `prisma generate`, only for commands that talk to the database.
    url: process.env.DATABASE_URL ?? '',
  },
});
