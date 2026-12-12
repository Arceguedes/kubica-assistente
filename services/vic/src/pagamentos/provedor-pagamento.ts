import type { Pedido } from '../pedidos/pedidos.repository.js';

export interface LinkPagamento {
  /** Id do pagamento no provedor (ex.: id do rascunho na Nuvemshop). */
  referencia: string;
  url: string;
}

/**
 * Porta de pagamento. Trocar de meio de pagamento = adaptador novo +
 * PAGAMENTO_PROVEDOR no ambiente.
 */
export abstract class ProvedorPagamento {
  abstract readonly nome: string;

  /** Cria a cobrança do pedido e devolve o link para a cliente pagar. */
  abstract gerarLink(pedido: Pedido): Promise<LinkPagamento>;

  /** Chamado só depois de pago: fecha a cobrança no provedor. */
  abstract confirmar(referencia: string): Promise<void>;
}
