import { randomUUID } from 'node:crypto';
import {
  BadGatewayException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { AvisoCliente } from '../avisos/aviso-cliente.js';
import { formatarReais } from '../catalogo/dinheiro.js';
import { ChatRepository } from '../chat/chat.repository.js';
import { EventosService } from '../eventos/eventos.service.js';
import {
  FRASE_EQUIPE,
  FRASE_PAGO,
  FRASE_PRECO_MUDOU,
  FRASE_RESUMO_VENCIDO,
  fraseLink,
} from '../frases.js';
import { PedidosRepository } from '../pedidos/pedidos.repository.js';
import { PedidosService } from '../pedidos/pedidos.service.js';
import { PessoaService } from '../pessoa/pessoa.service.js';
import {
  PagamentosRepository,
  type Pagamento,
} from './pagamentos.repository.js';
import { ProvedorPagamento } from './provedor-pagamento.js';

/** O que a página "Pagar (teste)" mostra: sem nome nem e-mail. */
export interface PagamentoTeste {
  pagamentoId: string;
  estado: Pagamento['estado'];
  itens: { descricao: string; valor: string }[];
  subtotal: string;
  frete: string;
  total: string;
}

export interface LinkGerado {
  pagamentoId: string;
  url: string;
  mensagem: string;
}

/**
 * Botão "Gerar link" e aviso de pago. Valores vêm do pedido gravado (nunca
 * do modelo); um link por pedido; aviso de pago repetido não faz nada.
 */
@Injectable()
export class PagamentosService {
  private readonly logger = new Logger('Pagamentos');

  constructor(
    private readonly repo: PagamentosRepository,
    private readonly pedidos: PedidosRepository,
    @Inject(ProvedorPagamento) private readonly provedor: ProvedorPagamento,
    @Inject(EventosService)
    private readonly eventos: Pick<EventosService, 'registrar'>,
    @Inject(PessoaService)
    private readonly pessoa: Pick<PessoaService, 'passar'>,
    @Inject(ChatRepository)
    private readonly chat: Pick<ChatRepository, 'gravarDoBot'>,
    @Inject(AvisoCliente)
    private readonly aviso: Pick<AvisoCliente, 'avisar'>,
    @Inject(PedidosService)
    private readonly conferencia: Pick<PedidosService, 'conferirResumo'>,
  ) {}

  get provedorNome(): string {
    return this.provedor.nome;
  }

  async gerarLink(pedidoId: string): Promise<LinkGerado> {
    const pedido = await this.pedidos.obter(pedidoId);
    if (!pedido) throw new NotFoundException('Pedido não encontrado');

    const existente = await this.repo.doPedido(pedido.id);
    if (existente) return this.resposta(existente);

    // Resumo trocado, vencido ou com preço/estoque mudado: 1 linha
    // oferecendo um resumo novo (sem equipe), gravada na conversa.
    const situacao =
      pedido.estado === 'resumo'
        ? await this.conferencia.conferirResumo(pedido)
        : 'vencido';
    if (situacao !== 'ok') {
      if (pedido.estado === 'resumo') {
        await this.pedidos.mudarEstado(pedido.id, 'expirado');
      }
      const frase =
        situacao === 'mudou' ? FRASE_PRECO_MUDOU : FRASE_RESUMO_VENCIDO;
      if (pedido.conversaId) {
        await this.chat.gravarDoBot(pedido.conversaId, frase, pedido.agente);
      }
      throw new ConflictException(frase);
    }

    let link;
    try {
      link = await this.provedor.gerarLink(pedido);
    } catch (err) {
      this.logger.error(
        `falha ao gerar link do pedido ${pedido.id}: ${err instanceof Error ? err.message : String(err)}`,
      );
      if (pedido.conversaId) {
        await this.pessoa.passar(
          pedido.conversaId,
          'falha_pagamento',
          pedido.agente,
          {
            pedidoId: pedido.id,
          },
        );
      }
      throw new BadGatewayException(FRASE_EQUIPE);
    }

    const pagamento = await this.repo.criar({
      id: randomUUID(),
      pedidoId: pedido.id,
      provedor: this.provedor.nome,
      referencia: link.referencia,
      url: link.url,
      estado: 'aguardando',
      valorCentavos: pedido.totalCentavos,
    });
    await this.pedidos.mudarEstado(pedido.id, 'link_gerado');
    const r = this.resposta(pagamento);
    if (pedido.conversaId) {
      await this.chat.gravarDoBot(pedido.conversaId, r.mensagem, pedido.agente);
      await this.eventos.registrar({
        conversaId: pedido.conversaId,
        agente: pedido.agente,
        tipo: 'link_gerado',
        dados: { pedidoId: pedido.id, provedor: this.provedor.nome },
      });
    }
    return r;
  }

  /**
   * Pagamento confirmado pelo provedor (ou simulado na demo).
   * Só depois de pago chama provedor.confirmar (na Nuvemshop, o
   * POST /draft_orders/{id}/confirm, que converte o rascunho em pedido).
   */
  async registrarPago(pagamentoId: string): Promise<Pagamento> {
    const pagamento = await this.repo.obter(pagamentoId);
    if (!pagamento) throw new NotFoundException('Pagamento não encontrado');
    if (!(await this.repo.marcarPago(pagamento.id))) {
      return (await this.repo.obter(pagamento.id)) ?? pagamento;
    }
    const pedido = await this.pedidos.obter(pagamento.pedidoId);
    await this.pedidos.mudarEstado(pagamento.pedidoId, 'pago');
    const conversaId = pedido?.conversaId;
    const agente = pedido?.agente ?? 'vic';
    if (conversaId) {
      await this.eventos.registrar({
        conversaId,
        agente,
        tipo: 'pago',
        dados: {
          pedidoId: pagamento.pedidoId,
          valorCentavos: pagamento.valorCentavos,
        },
      });
      await this.chat.gravarDoBot(conversaId, FRASE_PAGO, agente);
      // No WhatsApp, a cliente recebe o aviso (pelo gateway); falha só vai ao log.
      await this.aviso.avisar(conversaId, FRASE_PAGO);
    }

    let ok = true;
    try {
      await this.provedor.confirmar(pagamento.referencia);
    } catch (err) {
      ok = false;
      // Pago, mas o pedido não foi criado na loja: a equipe resolve à mão.
      this.logger.error(
        `pedido ${pagamento.pedidoId} pago, mas a confirmação falhou: ${err instanceof Error ? err.message : String(err)}`,
      );
      if (conversaId) {
        await this.pessoa.passar(conversaId, 'falha_confirmacao', agente, {
          pedidoId: pagamento.pedidoId,
        });
      }
    }
    await this.repo.marcarConfirmacao(pagamento.id, ok);
    return (await this.repo.obter(pagamento.id)) ?? pagamento;
  }

  /**
   * Dados da página "Pagar (teste)" do gateway. Só existe com o pagamento
   * falso; com outro provedor (ex.: nuvemshop-rascunho), 404.
   */
  async pagamentoTeste(pedidoId: string): Promise<PagamentoTeste> {
    if (this.provedor.nome !== 'falso') throw new NotFoundException();
    const pedido = await this.pedidos.obter(pedidoId);
    const pagamento = pedido && (await this.repo.doPedido(pedido.id));
    if (!pedido || !pagamento) {
      throw new NotFoundException('Link de pagamento não encontrado');
    }
    return {
      pagamentoId: pagamento.id,
      estado: pagamento.estado,
      itens: pedido.itens.map((i) => ({
        descricao: `${i.quantidade}x ${i.nome}${i.variacao ? ` (${i.variacao})` : ''}`,
        valor: formatarReais(i.precoUnitCentavos * i.quantidade),
      })),
      subtotal: formatarReais(pedido.subtotalCentavos),
      frete: pedido.freteACombinar
        ? 'a combinar'
        : formatarReais(pedido.freteCentavos),
      total: formatarReais(pagamento.valorCentavos),
    };
  }

  private resposta(p: Pagamento): LinkGerado {
    return { pagamentoId: p.id, url: p.url, mensagem: fraseLink(p.url) };
  }
}
