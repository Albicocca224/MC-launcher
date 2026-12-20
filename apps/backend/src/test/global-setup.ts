import { execSync } from 'node:child_process';
import { TEST_DATABASE_URL } from './helpers.js';

/** Brings the test database schema up to date before the tests run. */
export default function setup() {
  execSync('pnpm exec prisma migrate deploy', {
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
    stdio: 'inherit',
  });
}
