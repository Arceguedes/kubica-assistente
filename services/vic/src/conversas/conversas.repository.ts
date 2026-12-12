import { Inject, Injectable } from '@nestjs/common';
import type pg from 'pg';
import { PG_POOL } from '../database/database.module.js';

export type Canal = 'api' | 'whatsapp';
export type EstadoConversa = 'bot' | 'aguardando_pessoa' | 'encerrada';

export interface Conversa {
  id: string;
  estado: EstadoConversa;
  intencao: string | null;
  avisoLgpdEm: Date | null;
}

@Injectable()
export class ConversasRepository {
  constructor(@Inject(PG_POOL) private readonly pool: pg.Pool) {}

  /** Cria a conversa na 1ª mensagem ou atualiza a última atividade. */
  async garantir(
    id: string,
    canal: Canal = 'api',
    contato?: string,
  ): Promise<Conversa> {
    const { rows } = await this.pool.query<Conversa>(
      `INSERT INTO conversas (id, canal, contato) VALUES ($1, $2, $3)
       ON CONFLICT (id) DO UPDATE
         SET ultima_mensagem_em = clock_timestamp(),
             contato = COALESCE(conversas.contato, EXCLUDED.contato)
       RETURNING id, estado, intencao, aviso_lgpd_em AS "avisoLgpdEm"`,
      [id, canal, contato ?? null],
    );
    return rows[0];
  }

  async marcarAvisoLgpd(id: string): Promise<void> {
    await this.pool.query(
      'UPDATE conversas SET aviso_lgpd_em = clock_timestamp() WHERE id = $1 AND aviso_lgpd_em IS NULL',
      [id],
    );
  }

  async mudarEstado(id: string, estado: EstadoConversa): Promise<void> {
    await this.pool.query('UPDATE conversas SET estado = $2 WHERE id = $1', [
      id,
      estado,
    ]);
  }

  async marcarIntencao(
    id: string,
    intencao: string,
    agente: string | null,
  ): Promise<void> {
    await this.pool.query(
      'UPDATE conversas SET intencao = $2, agente = COALESCE($3, agente) WHERE id = $1',
      [id, intencao, agente],
    );
  }
}
