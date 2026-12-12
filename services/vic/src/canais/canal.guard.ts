import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';

const LOCAL = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

/**
 * Rotas que só o gateway chama. Com CANAL_TOKEN: exige o cabeçalho
 * x-canal-token igual. Sem CANAL_TOKEN: só aceita chamada da própria máquina.
 */
@Injectable()
export class CanalGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(contexto: ExecutionContext): boolean {
    const req = contexto.switchToHttp().getRequest<Request>();
    const token = this.config.get<string>('CANAL_TOKEN')?.trim();
    if (token) {
      const recebido = Buffer.from(String(req.headers['x-canal-token'] ?? ''));
      const esperado = Buffer.from(token);
      if (
        recebido.length === esperado.length &&
        timingSafeEqual(recebido, esperado)
      ) {
        return true;
      }
      throw new UnauthorizedException();
    }
    if (LOCAL.has(req.socket.remoteAddress ?? '')) return true;
    throw new UnauthorizedException();
  }
}
