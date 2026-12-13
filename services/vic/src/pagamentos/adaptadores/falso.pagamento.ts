import type { Pedido } from '../../pedidos/pedidos.repository.js';
import {
  ProvedorPagamento,
  type LinkPagamento,
} from '../provedor-pagamento.js';

/**
 * Pagamento de mentira, para a demo e os testes (a loja está pausada).
 * O link abre a página "Pagar (teste)" do gateway (GET /pagar/:pedidoId),
 * cujo botão chama POST /pagamentos/:id/simular-pago.
 */
export class FalsoPagamento extends ProvedorPagamento {
  readonly nome = 'falso';
  readonly confirmados: string[] = [];

  constructor(private readonly baseUrl = 'http://localhost:3000') {
    super();
  }

  gerarLink(pedido: Pedido): Promise<LinkPagamento> {
    const referencia = `falso-${pedido.id}`;
    return Promise.resolve({
      referencia,
      url: `${this.baseUrl.replace(/\/+$/, '')}/pagar/${pedido.id}`,
    });
  }

  confirmar(referencia: string): Promise<void> {
    this.confirmados.push(referencia);
    return Promise.resolve();
  }
}
