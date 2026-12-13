import {
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { PagamentosService } from './pagamentos.service.js';

@Controller()
export class PagamentosController {
  constructor(private readonly pagamentos: PagamentosService) {}

  /** Botão "Gerar link": cria (uma vez) o link de pagamento do pedido. */
  @Post('pedidos/:id/confirmar')
  @HttpCode(200)
  confirmar(@Param('id', ParseUUIDPipe) id: string) {
    return this.pagamentos.gerarLink(id);
  }

  /** Só com PAGAMENTO_PROVEDOR=falso: dados da página "Pagar (teste)" do gateway. */
  @Get('pagamentos/teste/:pedidoId')
  pagamentoTeste(@Param('pedidoId', ParseUUIDPipe) pedidoId: string) {
    return this.pagamentos.pagamentoTeste(pedidoId);
  }

  /** Só com PAGAMENTO_PROVEDOR=falso: simula a cliente pagando (demo). */
  @Post('pagamentos/:id/simular-pago')
  @HttpCode(200)
  async simularPago(@Param('id', ParseUUIDPipe) id: string) {
    if (this.pagamentos.provedorNome !== 'falso') {
      throw new NotFoundException();
    }
    const p = await this.pagamentos.registrarPago(id);
    return { pagamentoId: p.id, estado: p.estado };
  }
}
