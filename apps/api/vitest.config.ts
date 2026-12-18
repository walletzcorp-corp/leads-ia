import fs from 'node:fs';
import path from 'node:path';
import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

function loadEnv(): Record<string, string> {
  const out: Record<string, string> = {};
  const file = path.resolve(__dirname, '../../.env');
  if (fs.existsSync(file)) {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"#]*)"?\s*$/);
      if (m) out[m[1]] = m[2].trim();
    }
  }
  return out;
}
const env = loadEnv();

export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' }, jsc: { parser: { syntax: 'typescript', decorators: true }, transform: { legacyDecorator: true, decoratorMetadata: true }, target: 'es2022' } })],
  test: {
    globals: true,
    environment: 'node',
    include: ['test/**/*.spec.ts'],
    testTimeout: 60000,
    hookTimeout: 120000,
    fileParallelism: false,
    globalSetup: ['test/global-setup.ts'],
    env: {
      ...env,
      NODE_ENV: 'test',
      DATABASE_URL: env.TEST_DATABASE_URL || 'postgresql://leads@127.0.0.1:5443/walletz_leads_test',
      JWT_SECRET: 'test-secret',
      WEB_ORIGIN: 'http://localhost:3015',
      DEV_EXPOSE_RESET_LINK: '1',
      JOBS_AUTORUN: '0',
      RATE_LIMIT: '100000',
      AUTH_RATE_LIMIT: '100000',
    },
  },
});
