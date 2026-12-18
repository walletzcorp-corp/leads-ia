import { BadRequestException, Body, Controller, Get, HttpCode, Injectable, Module, Post, Req, Res, UnauthorizedException } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { z } from 'zod';
import { AuthUser, COOKIE, CurrentUser, Public, SESSION_HOURS, signSession } from '../../common/auth';
import { AuditService } from '../../common/audit.service';
import { PrismaService } from '../../common/prisma.service';
import { ROLE_PERMS } from '../../common/permissions';
import { parse } from '../../common/zod';
import { log } from '../../common/logger';

export const passwordSchema = z
  .string()
  .min(10, 'A senha deve ter pelo menos 10 caracteres')
  .regex(/[A-Za-z]/, 'A senha deve conter letras')
  .regex(/\d/, 'A senha deve conter números');

const registerSchema = z.object({
  companyName: z.string().trim().min(2).max(120),
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email(),
  password: passwordSchema,
  accept: z.boolean().optional(), // aceite dos termos/política (registrado na auditoria)
});
const loginSchema = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1) });
const forgotSchema = z.object({ email: z.string().trim().toLowerCase().email() });
const resetSchema = z.object({ token: z.string().min(20), password: passwordSchema });

const authLimit = () => Number(process.env.AUTH_RATE_LIMIT ?? 10);
const MAX_FAILS = 5;
const LOCK_MINUTES = 15;
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
export const slugify = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'empresa';

@Injectable()
export class AuthService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  cookieOptions() {
    return { httpOnly: true, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production', maxAge: SESSION_HOURS * 3600 * 1000, path: '/' };
  }

  async register(input: z.infer<typeof registerSchema>, ip?: string) {
    if (await this.prisma.user.findUnique({ where: { email: input.email } })) {
      throw new BadRequestException({ code: 'EMAIL_IN_USE', message: 'Este e-mail já está cadastrado' });
    }
    const base = slugify(input.companyName);
    let slug = base;
    for (let i = 2; await this.prisma.tenant.findUnique({ where: { slug } }); i++) slug = `${base}-${i}`;
    const passwordHash = await bcrypt.hash(input.password, 11);
    const user = await this.prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({ data: { name: input.companyName, slug, kind: 'CLIENT' } });
      return tx.user.create({ data: { tenantId: tenant.id, email: input.email, name: input.name, passwordHash, role: 'COMPANY_ADMIN' } });
    });
    await this.audit.log({ tenantId: user.tenantId, userId: user.id, action: 'tenant.register', entity: 'Tenant', entityId: user.tenantId, ip, meta: { termsAccepted: input.accept === true, acceptedAt: new Date().toISOString() } });
    return user;
  }

  async login(email: string, password: string, ip?: string) {
    const user = await this.prisma.user.findUnique({ where: { email } });
    const fail = () => new UnauthorizedException({ code: 'INVALID_CREDENTIALS', message: 'E-mail ou senha inválidos' });
    if (!user) { await bcrypt.compare(password, '$2a$11$0000000000000000000000000000000000000000000000000000.'); throw fail(); }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new UnauthorizedException({ code: 'ACCOUNT_LOCKED', message: 'Conta temporariamente bloqueada por tentativas inválidas. Tente novamente mais tarde.' });
    }
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      const fails = user.failedLogins + 1;
      await this.prisma.user.update({ where: { id: user.id }, data: { failedLogins: fails, lockedUntil: fails >= MAX_FAILS ? new Date(Date.now() + LOCK_MINUTES * 60000) : null } });
      await this.audit.log({ tenantId: user.tenantId, userId: user.id, action: 'auth.login_failed', ip });
      throw fail();
    }
    if (!user.active) throw new UnauthorizedException({ code: 'USER_DISABLED', message: 'Usuário desativado. Contate o administrador da empresa.' });
    const tenant = await this.prisma.tenant.findUnique({ where: { id: user.tenantId } });
    if (!tenant?.active) throw new UnauthorizedException({ code: 'TENANT_DISABLED', message: 'Empresa desativada.' });
    const updated = await this.prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() } });
    await this.audit.log({ tenantId: user.tenantId, userId: user.id, action: 'auth.login', ip });
    return updated;
  }

  async forgot(email: string) {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || !user.active) return null;
    const token = crypto.randomBytes(32).toString('hex');
    await this.prisma.passwordReset.create({ data: { userId: user.id, tokenHash: sha(token), expiresAt: new Date(Date.now() + 30 * 60000) } });
    await this.audit.log({ tenantId: user.tenantId, userId: user.id, action: 'auth.reset_requested' });
    // Entrega por e-mail depende de SMTP (pendência de integração). Nunca registramos o token em logs.
    log('info', 'reset requested (delivery not configured)', { userId: user.id });
    return token;
  }

  async reset(token: string, password: string) {
    const pr = await this.prisma.passwordReset.findUnique({ where: { tokenHash: sha(token) } });
    if (!pr || pr.usedAt || pr.expiresAt < new Date()) throw new BadRequestException({ code: 'INVALID_TOKEN', message: 'Link de recuperação inválido ou expirado' });
    const passwordHash = await bcrypt.hash(password, 11);
    await this.prisma.$transaction([
      this.prisma.passwordReset.update({ where: { id: pr.id }, data: { usedAt: new Date() } }),
      this.prisma.user.update({ where: { id: pr.userId }, data: { passwordHash, failedLogins: 0, lockedUntil: null, sessionEpoch: { increment: 1 } } }),
    ]);
  }
}

@Controller('auth')
export class AuthController {
  constructor(private svc: AuthService, private prisma: PrismaService) {}

  @Public() @Throttle({ default: { limit: authLimit, ttl: 60000 } }) @Post('register')
  async register(@Body() body: unknown, @Res({ passthrough: true }) res: any, @Req() req: any) {
    const user = await this.svc.register(parse(registerSchema, body), req.ip);
    res.cookie(COOKIE, signSession(user), this.svc.cookieOptions());
    return this.me(user.id);
  }

  @Public() @Throttle({ default: { limit: authLimit, ttl: 60000 } }) @HttpCode(200) @Post('login')
  async login(@Body() body: unknown, @Res({ passthrough: true }) res: any, @Req() req: any) {
    const { email, password } = parse(loginSchema, body);
    const user = await this.svc.login(email, password, req.ip);
    res.cookie(COOKIE, signSession(user), this.svc.cookieOptions());
    return this.me(user.id);
  }

  @Post('logout') @HttpCode(200)
  async logout(@Res({ passthrough: true }) res: any, @CurrentUser() u: AuthUser) {
    await this.prisma.user.update({ where: { id: u.id }, data: { sessionEpoch: { increment: 1 } } });
    res.clearCookie(COOKIE, { path: '/' });
    return { ok: true };
  }

  @Public() @Throttle({ default: { limit: () => Math.max(1, Math.floor(authLimit() / 2)), ttl: 60000 } }) @HttpCode(202) @Post('forgot')
  async forgot(@Body() body: unknown) {
    const { email } = parse(forgotSchema, body);
    const token = await this.svc.forgot(email);
    // Somente em homologação sem SMTP: devolve o link para permitir o fluxo completo.
    const expose = process.env.DEV_EXPOSE_RESET_LINK === '1' && process.env.NODE_ENV !== 'production';
    return { message: 'Se o e-mail estiver cadastrado, enviaremos instruções de recuperação.', ...(expose && token ? { devToken: token } : {}) };
  }

  @Public() @Throttle({ default: { limit: authLimit, ttl: 60000 } }) @HttpCode(200) @Post('reset')
  async reset(@Body() body: unknown) {
    const { token, password } = parse(resetSchema, body);
    await this.svc.reset(token, password);
    return { ok: true };
  }

  @Get('me')
  async meRoute(@CurrentUser() u: AuthUser) {
    return this.me(u.id);
  }

  private async me(id: string) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id }, include: { tenant: true } });
    return {
      user: { id: u.id, name: u.name, email: u.email, role: u.role },
      tenant: { id: u.tenant.id, name: u.tenant.name, slug: u.tenant.slug, kind: u.tenant.kind, onboardedAt: u.tenant.onboardedAt },
      permissions: ROLE_PERMS[u.role as Role],
    };
  }
}

@Module({ controllers: [AuthController], providers: [AuthService] })
export class AuthModule {}
