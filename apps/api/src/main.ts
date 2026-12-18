import 'reflect-metadata';
import { createApp } from './bootstrap';
import { log } from './common/logger';

async function main() {
  const app = await createApp();
  const port = Number(process.env.API_PORT || 4010);
  await app.listen(port, '0.0.0.0');
  log('info', 'api started', { port });
}
main().catch((e) => { console.error(e); process.exit(1); });
