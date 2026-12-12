import { timingSafeEqual } from 'node:crypto';
import {
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';

/**
 * Com PAINEL_TOKEN definido, exige o token (Authorization: Bearer ou
 * ?token= no navegador). Sem PAINEL_TOKEN, o painel fica aberto: só para
 * rodar local.
 */
@Injectable()
export class PainelGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(ctx: ExecutionContext): boolean {
    const esperado = this.config.get<string>('PAINEL_TOKEN');
    if (!esperado) return true;
    const req = ctx.switchToHttp().getRequest<Request>();
    const cabecalho = req.headers.authorization?.replace(/^Bearer\s+/i, '');
    const recebido =
      cabecalho || (typeof req.query.token === 'string' ? req.query.token : '');
    if (!iguais(recebido, esperado)) throw new UnauthorizedException();
    return true;
  }
}

function iguais(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
