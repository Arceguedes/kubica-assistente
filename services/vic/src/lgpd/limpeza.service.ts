import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import type pg from 'pg';
import { PG_POOL } from '../database/database.module.js';

export const DIAS_RETENCAO = 90;

/**
 * LGPD: apaga conversas paradas há mais de 90 dias. Mensagens, eventos e
 * passagens para pessoa caem junto (ON DELETE CASCADE).
 * Pedidos e pagamentos (etapas 4 e 5) só perdem o contato; valores e datas
 * ficam para o painel.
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
    const { rowCount } = await this.pool.query(
      `DELETE FROM conversas
        WHERE ultima_mensagem_em < clock_timestamp() - make_interval(days => $1)`,
      [dias],
    );
    return rowCount ?? 0;
  }
}
