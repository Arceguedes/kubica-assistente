import type { Pedido } from '../../pedidos/pedidos.repository.js';
import {
  ProvedorPagamento,
  type LinkPagamento,
} from '../provedor-pagamento.js';

/**
 * Pagamento de mentira, para a demo e os testes (a loja está pausada).
 * O link aponta para a própria API; o pagamento é simulado com
 * POST /pagamentos/:id/simular-pago.
 */
export class FalsoPagamento extends ProvedorPagamento {
  readonly nome = 'falso';
  readonly confirmados: string[] = [];

  constructor(private readonly baseUrl = 'http://localhost:3001') {
    super();
  }

  gerarLink(pedido: Pedido): Promise<LinkPagamento> {
    const referencia = `falso-${pedido.id}`;
    return Promise.resolve({
      referencia,
      url: `${this.baseUrl}/pagar/${referencia}`,
    });
  }

  confirmar(referencia: string): Promise<void> {
    this.confirmados.push(referencia);
    return Promise.resolve();
  }
}
