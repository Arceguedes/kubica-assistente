import { Inject, Injectable, Logger } from '@nestjs/common';
import type pg from 'pg';
import { PG_POOL } from '../database/database.module.js';

/** Tipos de evento do funil (ver o painel). */
export type TipoEvento =
  | 'mensagem_recebida'
  | 'intencao'
  | 'opcoes_mostradas'
  | 'resumo_pedido'
  | 'link_gerado'
  | 'pago'
  | 'passou_pessoa'
  | 'resposta_enviada';

export interface NovoEvento {
  conversaId: string;
  tipo: TipoEvento;
  agente?: string;
  dados?: Record<string, unknown>;
  duracaoMs?: number;
}

@Injectable()
export class EventosService {
  private readonly logger = new Logger(EventosService.name);

  constructor(@Inject(PG_POOL) private readonly pool: pg.Pool) {}

  /** Grava um evento. Falha aqui nunca derruba o atendimento: só vai para o log. */
  async registrar(evento: NovoEvento): Promise<void> {
    try {
      await this.pool.query(
        `INSERT INTO eventos (conversa_id, agente, tipo, dados, duracao_ms)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          evento.conversaId,
          evento.agente ?? 'vic',
          evento.tipo,
          JSON.stringify(evento.dados ?? {}),
          evento.duracaoMs ?? null,
        ],
      );
    } catch (err) {
      this.logger.error(
        `evento ${evento.tipo} não gravado: ${err instanceof Error ? err.message : 'erro'}`,
      );
    }
  }
}
