import { Inject, Injectable } from '@nestjs/common';
import type pg from 'pg';
import { PG_POOL } from '../database/database.module.js';

export const ETAPAS_FUNIL = [
  'mensagem_recebida',
  'opcoes_mostradas',
  'resumo_pedido',
  'link_gerado',
  'pago',
] as const;
export type EtapaFunil = (typeof ETAPAS_FUNIL)[number];

/** Motivos de passagem que são o plano B (a IA não deu conta). */
export const MOTIVOS_PLANO_B = [
  'falha_ia',
  'resposta_vazia',
  'limite_ferramentas',
];

export interface PassagemAberta {
  id: string;
  conversaId: string;
  agente: string;
  motivo: string;
  fatos: Record<string, unknown>;
  resumo: string | null;
  avisadoEm: Date;
}

export interface NumerosPainel {
  conversas: number;
  funil: Record<EtapaFunil, number>;
  intencoes: Record<string, number>;
  passagens: Record<string, number>;
  respostas: { total: number; mediaMs: number | null; p90Ms: number | null };
  pedidos: { pagos: number; receitaCentavos: number };
}

/** Só leitura, sem dado pessoal (nada de contato, nome ou e-mail). */
@Injectable()
export class PainelRepository {
  constructor(@Inject(PG_POOL) private readonly pool: pg.Pool) {}

  async numeros(dias: number): Promise<NumerosPainel> {
    const desde = 'clock_timestamp() - make_interval(days => $1)';
    const [conversas, funil, intencoes, passagens, respostas, pedidos] =
      await Promise.all([
        this.pool.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM conversas WHERE criado_em >= ${desde}`,
          [dias],
        ),
        this.pool.query<{ tipo: EtapaFunil; n: number }>(
          `SELECT tipo, count(DISTINCT conversa_id)::int AS n FROM eventos
            WHERE criado_em >= ${desde} AND tipo = ANY($2) GROUP BY tipo`,
          [dias, ETAPAS_FUNIL],
        ),
        this.pool.query<{ intencao: string; n: number }>(
          `SELECT dados->>'intencao' AS intencao, count(*)::int AS n FROM eventos
            WHERE criado_em >= ${desde} AND tipo = 'intencao' GROUP BY 1`,
          [dias],
        ),
        this.pool.query<{ motivo: string; n: number }>(
          `SELECT motivo, count(*)::int AS n FROM passagens_pessoa
            WHERE criado_em >= ${desde} GROUP BY motivo`,
          [dias],
        ),
        this.pool.query<{
          total: number;
          media: number | null;
          p90: number | null;
        }>(
          `SELECT count(*)::int AS total, round(avg(duracao_ms))::int AS media,
                  round(percentile_cont(0.9) WITHIN GROUP (ORDER BY duracao_ms))::int AS p90
             FROM eventos WHERE criado_em >= ${desde} AND tipo = 'resposta_enviada'`,
          [dias],
        ),
        // Pedidos ficam depois da limpeza de 90 dias (só perdem o contato).
        this.pool.query<{ pagos: number; receita: number }>(
          `SELECT count(*)::int AS pagos, coalesce(sum(total_centavos), 0)::int AS receita
             FROM pedidos WHERE estado = 'pago' AND atualizado_em >= ${desde}`,
          [dias],
        ),
      ]);
    return {
      conversas: conversas.rows[0].n,
      funil: Object.fromEntries(
        ETAPAS_FUNIL.map((e) => [
          e,
          funil.rows.find((r) => r.tipo === e)?.n ?? 0,
        ]),
      ) as Record<EtapaFunil, number>,
      intencoes: Object.fromEntries(
        intencoes.rows.map((r) => [r.intencao, r.n]),
      ),
      passagens: Object.fromEntries(passagens.rows.map((r) => [r.motivo, r.n])),
      respostas: {
        total: respostas.rows[0].total,
        mediaMs: respostas.rows[0].media,
        p90Ms: respostas.rows[0].p90,
      },
      pedidos: {
        pagos: pedidos.rows[0].pagos,
        receitaCentavos: pedidos.rows[0].receita,
      },
    };
  }

  /** Fila da equipe: passagens não resolvidas, a mais antiga primeiro. */
  async fila(limite = 50): Promise<PassagemAberta[]> {
    const { rows } = await this.pool.query<PassagemAberta>(
      `SELECT id::text, conversa_id AS "conversaId", agente, motivo, fatos, resumo,
              avisado_em AS "avisadoEm"
         FROM passagens_pessoa WHERE resolvido_em IS NULL
        ORDER BY avisado_em LIMIT $1`,
      [limite],
    );
    return rows;
  }

  /** A equipe resolveu: fecha as passagens e devolve a conversa ao bot. */
  async resolver(conversaId: string): Promise<boolean> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const { rowCount } = await client.query(
        `UPDATE passagens_pessoa SET resolvido_em = clock_timestamp()
          WHERE conversa_id = $1 AND resolvido_em IS NULL`,
        [conversaId],
      );
      await client.query(
        `UPDATE conversas SET estado = 'bot' WHERE id = $1 AND estado = 'aguardando_pessoa'`,
        [conversaId],
      );
      await client.query('COMMIT');
      return (rowCount ?? 0) > 0;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }
}
