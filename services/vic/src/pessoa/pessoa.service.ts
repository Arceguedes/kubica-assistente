import { Inject, Injectable, Logger } from '@nestjs/common';
import type pg from 'pg';
import { formatarReais } from '../catalogo/dinheiro.js';
import { ConversasRepository } from '../conversas/conversas.repository.js';
import { PG_POOL } from '../database/database.module.js';
import { EventosService } from '../eventos/eventos.service.js';
import {
  PedidosRepository,
  type Pedido,
} from '../pedidos/pedidos.repository.js';
import { ResumoPassagem, type TrechoConversa } from './resumo-passagem.js';

export type MotivoPassagem =
  | 'falha_ia'
  | 'resposta_vazia'
  | 'limite_ferramentas'
  | 'ia_pediu_equipe'
  | 'problema'
  | 'problema_pedido'
  | 'pessoa'
  | 'orcamento'
  | 'falha_pagamento'
  | 'falha_confirmacao';

/** Mensagens que entram no resumo da IA. */
export const MENSAGENS_NO_RESUMO = 12;

/**
 * Passa a conversa para a equipe: pausa o bot, registra a passagem com os
 * fatos (montados pelo código, sem dado pessoal) e avisa. O resumo de 2
 * linhas da IA vem depois, sem atrasar a resposta da cliente.
 * Por enquanto o aviso é só log + lista no painel (WhatsApp exige template).
 */
@Injectable()
export class PessoaService {
  private readonly logger = new Logger(PessoaService.name);
  private readonly resumosPendentes = new Set<Promise<void>>();

  constructor(
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    private readonly conversas: ConversasRepository,
    private readonly eventos: EventosService,
    private readonly pedidos: PedidosRepository,
    private readonly resumo: ResumoPassagem,
  ) {}

  async passar(
    conversaId: string,
    motivo: MotivoPassagem,
    agente = 'vic',
    extras: Record<string, unknown> = {},
  ): Promise<void> {
    await this.conversas.mudarEstado(conversaId, 'aguardando_pessoa');
    const fatos = await this.fatos(conversaId, motivo, agente, extras);
    const {
      rows: [passagem],
    } = await this.pool.query<{ id: string }>(
      `INSERT INTO passagens_pessoa (conversa_id, agente, motivo, fatos, avisado_em)
       VALUES ($1, $2, $3, $4, clock_timestamp()) RETURNING id`,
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

    const p = this.gravarResumo(String(passagem.id), conversaId, fatos).finally(
      () => this.resumosPendentes.delete(p),
    );
    this.resumosPendentes.add(p);
  }

  /** Para testes e desligamento: espera os resumos em andamento. */
  async aguardarResumos(): Promise<void> {
    await Promise.all(this.resumosPendentes);
  }

  /** Fatos que o código sabe (nunca a IA): motivo, intenção, pedido aberto. */
  private async fatos(
    conversaId: string,
    motivo: MotivoPassagem,
    agente: string,
    extras: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const {
      rows: [conversa],
    } = await this.pool.query<{ canal: string; intencao: string | null }>(
      'SELECT canal, intencao FROM conversas WHERE id = $1',
      [conversaId],
    );
    const pedido = await this.pedidos.abertoDaConversa(conversaId);
    return {
      motivo,
      agente,
      canal: conversa?.canal ?? null,
      intencao: conversa?.intencao ?? null,
      ...extras,
      ...(pedido ? { pedido: fatosDoPedido(pedido) } : {}),
    };
  }

  private async gravarResumo(
    passagemId: string,
    conversaId: string,
    fatos: Record<string, unknown>,
  ): Promise<void> {
    try {
      const { rows } = await this.pool.query<TrechoConversa>(
        `SELECT papel, texto FROM (
           SELECT papel, texto, id FROM mensagens WHERE conversa_id = $1
           ORDER BY id DESC LIMIT $2) t ORDER BY id`,
        [conversaId, MENSAGENS_NO_RESUMO],
      );
      const resumo = await this.resumo.resumir(rows, fatos);
      if (!resumo) return;
      await this.pool.query(
        'UPDATE passagens_pessoa SET resumo = $2 WHERE id = $1',
        [passagemId, resumo],
      );
    } catch (err) {
      this.logger.warn(
        `não gravou o resumo da passagem ${passagemId}: ${err instanceof Error ? err.message : 'erro'}`,
      );
    }
  }
}

/** Pedido para a equipe, sem contato (o nome e o e-mail ficam só no pedido). */
export function fatosDoPedido(p: Pedido): Record<string, unknown> {
  return {
    id: p.id,
    estado: p.estado,
    uf: p.uf,
    itens: p.itens.map(
      (i) =>
        `${i.quantidade}x ${i.nome}${i.variacao ? ` (${i.variacao})` : ''}`,
    ),
    total: p.freteACombinar
      ? `${formatarReais(p.totalCentavos)} + frete a combinar`
      : formatarReais(p.totalCentavos),
  };
}
