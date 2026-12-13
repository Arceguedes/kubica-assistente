import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import type pg from 'pg';
import { PG_POOL } from '../database/database.module.js';

export const DIAS_RETENCAO = 90;

/**
 * LGPD: apaga conversas paradas há mais de 90 dias. Mensagens, eventos e
 * passagens para pessoa caem junto (ON DELETE CASCADE).
 * Pedidos e pagamentos só perdem o contato; valores e datas ficam para o
 * painel.
 */
@Injectable()
export class LimpezaService {
  private readonly logger = new Logger(LimpezaService.name);

  constructor(@Inject(PG_POOL) private readonly pool: pg.Pool) {}

  @Cron('0 3 * * *', { name: 'limpeza-lgpd', timeZone: 'America/Fortaleza' })
  async rodar(): Promise<void> {
    try {
      const apagadas = await this.apagarAntigas();
      this.logger.log(`limpeza LGPD: ${apagadas} conversa(s) apagada(s)`);
    } catch (err) {
      this.logger.error(
        `limpeza LGPD falhou: ${err instanceof Error ? err.message : 'erro'}`,
      );
    }
  }

  async apagarAntigas(dias = DIAS_RETENCAO): Promise<number> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const antigas = `SELECT id FROM conversas
        WHERE ultima_mensagem_em < clock_timestamp() - make_interval(days => $1)`;
      // Pedidos ficam (valores e datas para o painel); só contato e endereço
      // saem. dados_pedido cai junto com a conversa (ON DELETE CASCADE).
      await client.query(
        `UPDATE pedidos
            SET contato_nome = NULL, contato_sobrenome = NULL, contato_email = NULL,
                entrega = NULL
          WHERE conversa_id IN (${antigas})`,
        [dias],
      );
      const { rowCount } = await client.query(
        `DELETE FROM conversas WHERE id IN (${antigas})`,
        [dias],
      );
      await client.query('COMMIT');
      return rowCount ?? 0;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }
}
