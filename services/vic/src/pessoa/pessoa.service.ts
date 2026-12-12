import { Inject, Injectable, Logger } from '@nestjs/common';
import type pg from 'pg';
import { ConversasRepository } from '../conversas/conversas.repository.js';
import { PG_POOL } from '../database/database.module.js';
import { EventosService } from '../eventos/eventos.service.js';

export type MotivoPassagem =
  | 'falha_ia'
  | 'resposta_vazia'
  | 'limite_ferramentas'
  | 'ia_pediu_equipe'
  | 'problema'
  | 'pessoa'
  | 'orcamento'
  | 'falha_pagamento'
  | 'falha_confirmacao';

/**
 * Passa a conversa para a equipe: pausa o bot, registra a passagem e avisa.
 * Por enquanto o aviso é só log + lista no painel (WhatsApp exige template).
 */
@Injectable()
export class PessoaService {
  private readonly logger = new Logger(PessoaService.name);

  constructor(
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    private readonly conversas: ConversasRepository,
    private readonly eventos: EventosService,
  ) {}

  async passar(
    conversaId: string,
    motivo: MotivoPassagem,
    agente = 'vic',
    fatos: Record<string, unknown> = {},
  ): Promise<void> {
    await this.conversas.mudarEstado(conversaId, 'aguardando_pessoa');
    await this.pool.query(
      `INSERT INTO passagens_pessoa (conversa_id, agente, motivo, fatos, avisado_em)
       VALUES ($1, $2, $3, $4, clock_timestamp())`,
      [conversaId, agente, motivo, JSON.stringify(fatos)],
    );
    await this.eventos.registrar({
      conversaId,
      agente,
      tipo: 'passou_pessoa',
      dados: { motivo },
    });
    // Sem dado pessoal: só o id da conversa e o motivo.
    this.logger.warn(`conversa ${conversaId} aguardando pessoa (${motivo})`);
  }
}
