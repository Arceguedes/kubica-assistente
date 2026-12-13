import { Inject, Injectable } from '@nestjs/common';
import type pg from 'pg';
import { PG_POOL } from '../database/database.module.js';

export type Canal = 'api' | 'whatsapp' | 'demo';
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

  /** Conversa em andamento desse contato no canal (a mais recente). */
  async emAndamentoDoContato(
    canal: Canal,
    contato: string,
  ): Promise<string | undefined> {
    const { rows } = await this.pool.query<{ id: string }>(
      `SELECT id FROM conversas
        WHERE canal = $1 AND contato = $2 AND estado <> 'encerrada'
        ORDER BY ultima_mensagem_em DESC LIMIT 1`,
      [canal, contato],
    );
    return rows[0]?.id;
  }

  async contatoDe(id: string): Promise<string | undefined> {
    const { rows } = await this.pool.query<{ contato: string | null }>(
      'SELECT contato FROM conversas WHERE id = $1',
      [id],
    );
    return rows[0]?.contato ?? undefined;
  }

  /** Canal e contato (wa_id no WhatsApp) da conversa, para avisos. */
  async canalEContato(
    id: string,
  ): Promise<{ canal: Canal; contato: string | null } | undefined> {
    const { rows } = await this.pool.query<{
      canal: Canal;
      contato: string | null;
    }>('SELECT canal, contato FROM conversas WHERE id = $1', [id]);
    return rows[0];
  }
}
