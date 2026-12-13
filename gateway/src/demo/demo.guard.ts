import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';

const LOCAL = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
/** Cabeçalhos de quem passou por proxy ou túnel (ex.: cloudflared). */
const DE_FORA = [
  'x-forwarded-for',
  'cf-connecting-ip',
  'forwarded',
  'x-real-ip',
];

/**
 * A /demo conversa com a VIC (gasta crédito). Com DEMO_TOKEN: exige
 * ?token= ou o cabeçalho x-demo-token. Sem DEMO_TOKEN: só quem abre na
 * própria máquina; pelo túnel, o cloudflared também chega de 127.0.0.1,
 * então requisição com cabeçalho de proxy é recusada.
 */
@Injectable()
export class DemoGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(contexto: ExecutionContext): boolean {
    const req = contexto.switchToHttp().getRequest<Request>();
    const token = this.config.get<string>('DEMO_TOKEN')?.trim();
    if (token) {
      const doCabecalho = req.headers['x-demo-token'];
      const daUrl = req.query?.token;
      const recebido =
        typeof doCabecalho === 'string'
          ? doCabecalho
          : typeof daUrl === 'string'
            ? daUrl
            : '';
      if (igual(recebido, token)) return true;
      throw new ForbiddenException('DEMO_TOKEN inválido');
    }
    const local = LOCAL.has(req.socket.remoteAddress ?? '');
    const porProxy = DE_FORA.some((h) => req.headers[h] !== undefined);
    if (local && !porProxy) return true;
    throw new ForbiddenException(
      'A demo só abre nesta máquina. Para abrir de fora, defina DEMO_TOKEN e use ?token=',
    );
  }
}

function igual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
