import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ConversasRepository,
  type Canal,
} from '../conversas/conversas.repository.js';

/** Canais que o gateway entrega (o canal api não tem para onde mandar). */
const CANAIS_DO_GATEWAY: readonly Canal[] = ['whatsapp', 'demo'];

export const FETCH_AVISO = Symbol('FETCH_AVISO');
export const GATEWAY_URL_PADRAO = 'http://127.0.0.1:3000';

/**
 * Mensagem que o código manda à cliente sem ela ter escrito (hoje, o aviso de
 * pago). No WhatsApp e na página /demo, vai pelo gateway
 * (POST /canais/{canal}/enviar, com x-canal-token); no canal api, não há
 * para onde mandar: a frase só fica gravada na conversa. Falha vira log e false, nunca erro para quem chamou.
 */
@Injectable()
export class AvisoCliente {
  private readonly logger = new Logger('AvisoCliente');
  private readonly gatewayUrl: string;
  private readonly canalToken?: string;

  constructor(
    config: ConfigService,
    @Inject(ConversasRepository)
    private readonly conversas: Pick<ConversasRepository, 'canalEContato'>,
    @Inject(FETCH_AVISO) private readonly fetcher: typeof fetch,
  ) {
    const get = (k: string) => config.get<string>(k)?.trim() || undefined;
    this.gatewayUrl = (get('GATEWAY_URL') ?? GATEWAY_URL_PADRAO).replace(
      /\/+$/,
      '',
    );
    this.canalToken = get('CANAL_TOKEN');
  }

  async avisar(conversaId: string, texto: string): Promise<boolean> {
    try {
      const c = await this.conversas.canalEContato(conversaId);
      if (!c?.contato || !CANAIS_DO_GATEWAY.includes(c.canal)) return false;
      // Sem CANAL_TOKEN, o gateway só aceita aviso da demo vindo desta
      // máquina; o do WhatsApp ele recusaria, então nem tenta.
      if (!this.canalToken && c.canal !== 'demo') {
        this.logger.warn(
          `aviso da conversa ${conversaId} não enviado: CANAL_TOKEN não definido`,
        );
        return false;
      }
      const r = await this.fetcher(
        `${this.gatewayUrl}/canais/${c.canal}/enviar`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(this.canalToken ? { 'x-canal-token': this.canalToken } : {}),
          },
          body: JSON.stringify({ contato: c.contato, texto }),
          signal: AbortSignal.timeout(20_000),
        },
      );
      const enviado =
        r.ok && ((await r.json()) as { enviado?: boolean }).enviado === true;
      if (!enviado) {
        this.logger.warn(
          `aviso da conversa ${conversaId} não enviado (gateway HTTP ${r.status})`,
        );
      }
      return enviado;
    } catch (err) {
      this.logger.error(
        `aviso da conversa ${conversaId}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return false;
    }
  }
}
