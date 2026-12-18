import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { log } from './logger';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse();
    const req = host.switchToHttp().getRequest();
    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let body: { code: string; message: string; details?: unknown } = { code: 'INTERNAL', message: 'Erro interno. Tente novamente.' };

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const r = exception.getResponse() as any;
      body = typeof r === 'string' ? { code: 'ERROR', message: r } : { code: r.code ?? 'ERROR', message: Array.isArray(r.message) ? r.message.join('; ') : r.message ?? exception.message, details: r.details };
      if (status === 429) body = { code: 'RATE_LIMIT', message: 'Muitas requisições. Aguarde um instante e tente novamente.' };
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') { status = 409; body = { code: 'CONFLICT', message: 'Registro duplicado' }; }
      else if (exception.code === 'P2025') { status = 404; body = { code: 'NOT_FOUND', message: 'Registro não encontrado' }; }
      else if (exception.code === 'P2023') { status = 400; body = { code: 'VALIDATION', message: 'Identificador inválido' }; }
    }
    if (status >= 500) log('error', 'unhandled', { path: req.url, err: String((exception as any)?.message ?? exception) });
    res.status(status).json({ error: body });
  }
}
