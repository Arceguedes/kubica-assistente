import {
  ClienteNuvemshop,
  type ConfigNuvemshop,
} from '../../nuvemshop/cliente-nuvemshop.js';
import { NOMES_UF } from '../../pedidos/contato.js';
import type { Endereco } from '../../pedidos/dados-pedido.js';
import type { Pedido } from '../../pedidos/pedidos.repository.js';
import {
  ProvedorPagamento,
  type LinkPagamento,
} from '../provedor-pagamento.js';

/**
 * Pagamento pelo pedido rascunho da Nuvemshop (API 2025-03).
 * Conferido em https://tiendanube.github.io/api-documentation/resources/draft-order:
 * - POST /draft_orders exige contact_name, contact_lastname, contact_email,
 *   payment_status e products[{variant_id (inteiro), quantity (inteiro > 0)}];
 *   contact_phone é opcional e não é mandado.
 * - shipping.cost é texto ("15.90"); frete a combinar e retirada vão com "0.00".
 * - shipping.shipping_address (opcional) tem address, number, floor,
 *   locality, city, province e zipcode. A documentação lista os campos sem
 *   exemplo; vai como objeto, province com o nome do estado e zipcode só com
 *   os 8 dígitos. Não há campo de retirada no pedido: retirada vai sem
 *   endereço.
 * - A resposta (201) traz id e checkout_url.
 * - POST /draft_orders/{id}/confirm converte o rascunho em pedido; a
 *   documentação não diz pré-condição, então o código só chama depois de pago.
 * - Não diz: se pagar o checkout_url já cria o pedido, nem se o link expira.
 */
export class NuvemshopRascunhoPagamento extends ProvedorPagamento {
  readonly nome = 'nuvemshop-rascunho';
  private readonly api: ClienteNuvemshop;

  constructor(config: ConfigNuvemshop) {
    super();
    this.api = new ClienteNuvemshop(config);
  }

  async gerarLink(pedido: Pedido): Promise<LinkPagamento> {
    const r = await this.api.post<{ id: number; checkout_url: string }>(
      '/draft_orders',
      corpoRascunho(pedido),
    );
    if (!r?.id || !r.checkout_url) {
      throw new Error('Nuvemshop não devolveu id e checkout_url do rascunho');
    }
    return { referencia: String(r.id), url: r.checkout_url };
  }

  async confirmar(referencia: string): Promise<void> {
    if (!/^\d+$/.test(referencia)) throw new Error('Referência inválida');
    await this.api.post(`/draft_orders/${referencia}/confirm`);
  }
}

export function corpoRascunho(pedido: Pedido): Record<string, unknown> {
  if (!pedido.contato) throw new Error('Pedido sem contato');
  return {
    contact_name: pedido.contato.nome,
    contact_lastname: pedido.contato.sobrenome,
    contact_email: pedido.contato.email,
    payment_status: 'unpaid',
    products: pedido.itens.map((i) => {
      if (!/^\d+$/.test(i.refVariacao)) {
        throw new Error(
          `Variação "${i.refVariacao}" não é da Nuvemshop: use CATALOGO_PROVEDOR=nuvemshop`,
        );
      }
      return { variant_id: Number(i.refVariacao), quantity: i.quantidade };
    }),
    shipping: {
      cost: decimal(pedido.freteCentavos),
      ...(pedido.entrega
        ? { shipping_address: enderecoNuvemshop(pedido.entrega) }
        : {}),
    },
  };
}

/** Endereço no formato do shipping_address do rascunho. */
export function enderecoNuvemshop(e: Endereco): Record<string, string> {
  return {
    address: e.rua,
    number: e.numero,
    floor: e.complemento ?? '',
    locality: e.bairro,
    city: e.cidade,
    province: NOMES_UF[e.uf] ?? e.uf,
    zipcode: e.cep,
  };
}

/** 1590 → "15.90" (texto, sem float). */
export function decimal(centavos: number): string {
  return `${Math.floor(centavos / 100)}.${String(centavos % 100).padStart(2, '0')}`;
}
