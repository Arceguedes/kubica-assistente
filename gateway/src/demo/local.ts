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
 * Pedido feito nesta máquina, sem passar pelo túnel. O cloudflared também
 * chega de 127.0.0.1, por isso pedido com cabeçalho de proxy não conta.
 */
export function pedidoLocal(req: Request): boolean {
  const local = LOCAL.has(req.socket?.remoteAddress ?? '');
  return local && !DE_FORA.some((h) => req.headers[h] !== undefined);
}
