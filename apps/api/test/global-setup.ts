import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export default function setup() {
  const envFile = path.resolve(__dirname, '../../../.env');
  let url = 'postgresql://leads@127.0.0.1:5443/walletz_leads_test';
  if (fs.existsSync(envFile)) {
    const m = fs.readFileSync(envFile, 'utf8').match(/^TEST_DATABASE_URL="?([^"\r\n]+)"?/m);
    if (m) url = m[1];
  }
  if (!/_test\b/.test(url)) throw new Error('Os testes só podem rodar em banco cujo nome termine com _test');
  execSync('npx prisma migrate deploy', { cwd: path.resolve(__dirname, '..'), env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
}
