import {
  CanActivate, createParamDecorator, ExecutionContext, ForbiddenException, Injectable,
  SetMetadata, UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import jwt from 'jsonwebtoken';
import { PrismaService } from './prisma.service';
import { can, Perm } from './permissions';

export type AuthUser = { id: string; tenantId: string; role: Role; email: string; name: string };

export const COOKIE = 'wl_session';
export const jwtSecret = () => {
  const s = process.env.JWT_SECRET;
  // Em produção a ausência/fraqueza do segredo derruba a inicialização, nunca cai num valor padrão.
  if (process.env.NODE_ENV === 'production' && (!s || s.length < 32)) throw new Error('JWT_SECRET ausente ou com menos de 32 caracteres (obrigatório em produção)');
  return s || 'dev-only-secret';
};
export const SESSION_HOURS = 12;

export function signSession(u: { id: string; tenantId: string; sessionEpoch: number }, hours = SESSION_HOURS) {
  return jwt.sign({ sub: u.id, tid: u.tenantId, ep: u.sessionEpoch }, jwtSecret(), { expiresIn: `${hours}h` });
}

export const Public = () => SetMetadata('public', true);
export const Need = (...perms: Perm[]) => SetMetadata('perms', perms);
export const CurrentUser = createParamDecorator((_d, ctx: ExecutionContext): AuthUser => ctx.switchToHttp().getRequest().user);

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private prisma: PrismaService, private reflector: Reflector) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    const isPublic = this.reflector.getAllAndOverride<boolean>('public', [ctx.getHandler(), ctx.getClass()]);
    if (isPublic) return true;

    // Defesa CSRF: em requisições mutáveis, Origin (quando presente) deve ser o do frontend
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const origin = req.headers.origin as string | undefined;
      const allowed = (process.env.WEB_ORIGIN || 'http://localhost:3015').split(',');
      if (origin && !allowed.includes(origin)) throw new ForbiddenException({ code: 'CSRF', message: 'Origem não permitida' });
    }

    const header = req.headers.authorization as string | undefined;
    const token: string | undefined = req.cookies?.[COOKIE] || (header?.startsWith('Bearer ') ? header.slice(7) : undefined);
    if (!token) throw new UnauthorizedException({ code: 'UNAUTHENTICATED', message: 'Sessão não encontrada' });
    let payload: any;
    try {
      payload = jwt.verify(token, jwtSecret());
    } catch (e: any) {
      throw new UnauthorizedException({ code: e?.name === 'TokenExpiredError' ? 'SESSION_EXPIRED' : 'INVALID_SESSION', message: 'Sessão expirada ou inválida' });
    }
    const user = await this.prisma.user.findUnique({ where: { id: payload.sub }, include: { tenant: { select: { active: true } } } });
    if (!user || !user.active || !user.tenant.active || user.sessionEpoch !== payload.ep || user.tenantId !== payload.tid) {
      throw new UnauthorizedException({ code: 'SESSION_REVOKED', message: 'Sessão encerrada ou usuário desativado' });
    }
    req.user = { id: user.id, tenantId: user.tenantId, role: user.role, email: user.email, name: user.name } satisfies AuthUser;

    const perms = this.reflector.getAllAndOverride<Perm[]>('perms', [ctx.getHandler(), ctx.getClass()]);
    if (perms?.length && !perms.every((p) => can(user.role, p))) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Seu perfil não possui permissão para esta ação' });
    }
    return true;
  }
}
