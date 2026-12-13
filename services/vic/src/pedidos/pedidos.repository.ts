import { Inject, Injectable } from '@nestjs/common';
import type pg from 'pg';
import { PG_POOL } from '../database/database.module.js';
import type { Endereco } from './dados-pedido.js';

export type EstadoPedido =
  'resumo' | 'link_gerado' | 'pago' | 'cancelado' | 'expirado';

export interface ItemPedido {
  refProduto: string;
  refVariacao: string;
  nome: string;
  variacao: string;
  quantidade: number;
  precoUnitCentavos: number;
}

export interface Contato {
  nome: string;
  sobrenome: string;
  email: string;
}

export interface Pedido {
  id: string;
  conversaId: string | null;
  agente: string;
  estado: EstadoPedido;
  uf: string;
  contato: Contato | null;
  /** Endereço de entrega; null na retirada (ou depois da limpeza de 90 dias). */
  entrega: Endereco | null;
  retirada: boolean;
  subtotalCentavos: number;
  freteCentavos: number;
  freteACombinar: boolean;
  totalCentavos: number;
  itens: ItemPedido[];
  /** Quando o resumo foi montado (vem do banco). */
  criadoEm?: Date;
}

interface LinhaPedido {
  id: string;
  conversa_id: string | null;
  agente: string;
  estado: EstadoPedido;
  uf: string;
  contato_nome: string | null;
  contato_sobrenome: string | null;
  contato_email: string | null;
  entrega: Endereco | null;
  retirada: boolean;
  subtotal_centavos: number;
  frete_centavos: number;
  frete_a_combinar: boolean;
  total_centavos: number;
  criado_em?: Date;
}

@Injectable()
export class PedidosRepository {
  constructor(@Inject(PG_POOL) private readonly pool: pg.Pool) {}

  /** Grava o pedido novo e cancela os resumos anteriores da mesma conversa. */
  async criar(pedido: Pedido): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      if (pedido.conversaId) {
        await client.query(
          `UPDATE pedidos SET estado = 'cancelado', atualizado_em = clock_timestamp()
            WHERE conversa_id = $1 AND estado = 'resumo'`,
          [pedido.conversaId],
        );
      }
      await client.query(
        `INSERT INTO pedidos (id, conversa_id, agente, estado, uf, contato_nome,
           contato_sobrenome, contato_email, subtotal_centavos, frete_centavos,
           frete_a_combinar, total_centavos, entrega, retirada)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
        [
          pedido.id,
          pedido.conversaId,
          pedido.agente,
          pedido.estado,
          pedido.uf,
          pedido.contato?.nome ?? null,
          pedido.contato?.sobrenome ?? null,
          pedido.contato?.email ?? null,
          pedido.subtotalCentavos,
          pedido.freteCentavos,
          pedido.freteACombinar,
          pedido.totalCentavos,
          pedido.entrega ? JSON.stringify(pedido.entrega) : null,
          pedido.retirada,
        ],
      );
      for (const item of pedido.itens) {
        await client.query(
          `INSERT INTO pedido_itens (pedido_id, ref_produto, ref_variacao, nome,
             variacao, quantidade, preco_unit_centavos)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            pedido.id,
            item.refProduto,
            item.refVariacao,
            item.nome,
            item.variacao,
            item.quantidade,
            item.precoUnitCentavos,
          ],
        );
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  async obter(id: string): Promise<Pedido | undefined> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return undefined;
    const { rows } = await this.pool.query<LinhaPedido>(
      'SELECT * FROM pedidos WHERE id = $1',
      [id],
    );
    if (!rows[0]) return undefined;
    const { rows: itens } = await this.pool.query<ItemPedido>(
      `SELECT ref_produto AS "refProduto", ref_variacao AS "refVariacao", nome,
              variacao, quantidade, preco_unit_centavos AS "precoUnitCentavos"
         FROM pedido_itens WHERE pedido_id = $1 ORDER BY id`,
      [id],
    );
    return paraPedido(rows[0], itens);
  }

  /** Pedido mais recente da conversa que ainda não foi cancelado nem expirou. */
  async abertoDaConversa(conversaId: string): Promise<Pedido | undefined> {
    const { rows } = await this.pool.query<{ id: string }>(
      `SELECT id FROM pedidos
        WHERE conversa_id = $1 AND estado IN ('resumo', 'link_gerado', 'pago')
        ORDER BY criado_em DESC LIMIT 1`,
      [conversaId],
    );
    return rows[0] ? this.obter(rows[0].id) : undefined;
  }

  async mudarEstado(id: string, estado: EstadoPedido): Promise<void> {
    await this.pool.query(
      'UPDATE pedidos SET estado = $2, atualizado_em = clock_timestamp() WHERE id = $1',
      [id, estado],
    );
  }
}

function paraPedido(l: LinhaPedido, itens: ItemPedido[]): Pedido {
  return {
    id: l.id,
    conversaId: l.conversa_id,
    agente: l.agente,
    estado: l.estado,
    uf: l.uf,
    contato:
      l.contato_nome && l.contato_sobrenome && l.contato_email
        ? {
            nome: l.contato_nome,
            sobrenome: l.contato_sobrenome,
            email: l.contato_email,
          }
        : null,
    entrega: l.entrega ?? null,
    retirada: Boolean(l.retirada),
    subtotalCentavos: l.subtotal_centavos,
    freteCentavos: l.frete_centavos,
    freteACombinar: l.frete_a_combinar,
    totalCentavos: l.total_centavos,
    itens,
    ...(l.criado_em ? { criadoEm: new Date(l.criado_em) } : {}),
  };
}
