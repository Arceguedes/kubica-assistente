import {
  Controller,
  Get,
  Header,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import { VicCliente } from '../whatsapp/vic.cliente.js';
import { paginaNaoEncontrada, paginaPagar } from './pagar.pagina.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Página "Pagar (teste)" do link do pagamento falso (GET /pagar/:pedidoId).
 * O botão chama POST /pagar/:pedidoId, que chama a mesma rota de
 * simular-pago da VIC: pedido pago, evento, aviso na conversa e painel.
 * Só existe com PAGAMENTO_PROVEDOR=falso (o mesmo arquivo de variáveis da
 * VIC); com outro provedor, 404. A VIC confere de novo do lado dela.
 */
@Controller('pagar')
export class PagarController {
  private readonly ativo: boolean;

  constructor(
    config: ConfigService,
    private readonly vic: VicCliente,
  ) {
    const provedor = (config.get<string>('PAGAMENTO_PROVEDOR') || 'falso')
      .trim()
      .toLowerCase();
    this.ativo = provedor === 'falso';
  }

  @Get(':pedidoId')
  @Header('Cache-Control', 'no-store')
  async pagina(
    @Param('pedidoId') pedidoId: string,
    @Res() res: Response,
  ): Promise<void> {
    this.conferir(pedidoId);
    const dados = await this.vic.pagamentoTeste(pedidoId);
    res.type('html');
    if (!dados) {
      res.status(404).send(paginaNaoEncontrada());
      return;
    }
    res.send(paginaPagar(dados));
  }

  @Post(':pedidoId')
  @HttpCode(200)
  async pagar(
    @Param('pedidoId') pedidoId: string,
  ): Promise<{ estado: string }> {
    this.conferir(pedidoId);
    const dados = await this.vic.pagamentoTeste(pedidoId);
    if (!dados) throw new NotFoundException();
    // Já pago: a VIC também ignora o aviso repetido; aqui nem chama.
    if (dados.estado !== 'aguardando') return { estado: dados.estado };
    return this.vic.simularPago(dados.pagamentoId);
  }

  private conferir(pedidoId: string): void {
    if (!this.ativo || !UUID.test(pedidoId)) throw new NotFoundException();
  }
}
