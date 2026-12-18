/**
 * Bootstrap da operação: cria (de forma idempotente) a empresa operadora "Walletz Corp" (kind OWN)
 * e o SUPER_ADMIN. Credenciais SEMPRE vêm do ambiente — nada é fixo no repositório.
 *
 *   SEED_ADMIN_EMAIL=ia@exemplo.com SEED_ADMIN_PASSWORD='...' npm run db:seed
 *
 * Não cria dados de demonstração (use scripts/seed-demo.mjs para isso, apenas em homologação).
 */
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  const name = process.env.SEED_ADMIN_NAME?.trim() || 'Super Administrador';
  const tenantName = process.env.SEED_TENANT_NAME?.trim() || 'Walletz Corp';
  if (!email || !password) throw new Error('Informe SEED_ADMIN_EMAIL e SEED_ADMIN_PASSWORD no ambiente.');
  if (password.length < 10 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) throw new Error('SEED_ADMIN_PASSWORD deve ter ao menos 10 caracteres, com letras e números.');

  const slug = tenantName.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const tenant = await prisma.tenant.upsert({
    where: { slug },
    update: { kind: 'OWN' },
    create: { name: tenantName, slug, kind: 'OWN', onboardedAt: new Date() },
  });
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log(`Usuário já existe (${existing.role}); nada alterado.`);
  } else {
    await prisma.user.create({ data: { tenantId: tenant.id, email, name, role: 'SUPER_ADMIN', passwordHash: await bcrypt.hash(password, 11) } });
    console.log(`SUPER_ADMIN criado na empresa operadora "${tenant.name}".`);
  }
}

main().catch((e) => { console.error(e.message ?? e); process.exit(1); }).finally(() => prisma.$disconnect());
