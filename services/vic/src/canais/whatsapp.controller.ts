import { randomUUID } from 'node:crypto';
import {
  Body,
  Controller,
  HttpCode,
  HttpException,
  Logger,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ChatService } from '../chat/chat.service.js';
import { ConversasRepository } from '../conversas/conversas.repository.js';
import type { Acao } from '../ferramentas/ferramenta.js';
import { FRASE_EQUIPE } from '../frases.js';
import { PagamentosService } from '../pagamentos/pagamentos.service.js';
import { PedidosRepository } from '../pedidos/pedidos.repository.js';
import { CanalGuard } from './canal.guard.js';
import { BotaoWhatsappDto, MensagemWhatsappDto } from './whatsapp.dto.js';

/** Mensagens mais longas que isso são cortadas (o POST /chat aceita 500). */
export const LIMITE_MENSAGEM = 500;
const PREFIXO_GERAR_LINK = 'gerar_link:';

export interface BotaoResposta {
  /** Volta no clique (interactive.button_reply.id). */
  id: string;
  titulo: string;
}

export interface RespostaCanal {
  texto: string;
  botoes: BotaoResposta[];
}

export const idDoBotao = (acao: Acao): string =>
  `${PREFIXO_GERAR_LINK}${acao.pedidoId}`;

/**
 * Entrada do WhatsApp (só o gateway chama). A conversa é achada pelo wa_id;
 * a resposta volta inteira, com os botões à parte. O clique em "Gerar link"
 * só vale se o pedido for da conversa desse mesmo wa_id.
 */
@Controller('canais/whatsapp')
@UseGuards(CanalGuard)
export class WhatsappController {
  private readonly logger = new Logger('CanalWhatsApp');

  constructor(
    private readonly chat: ChatService,
    private readonly conversas: ConversasRepository,
    private readonly pedidos: PedidosRepository,
    private readonly pagamentos: PagamentosService,
  ) {}

  @Post('mensagem')
  @HttpCode(200)
  async mensagem(@Body() dto: MensagemWhatsappDto): Promise<RespostaCanal> {
    const conversaId =
      (await this.conversas.emAndamentoDoContato('whatsapp', dto.waId)) ??
      randomUUID();
    const acoes: Acao[] = [];
    let texto = '';
    for await (const pedaco of this.chat.responder(
      conversaId,
      dto.mensagem.slice(0, LIMITE_MENSAGEM),
      { canal: 'whatsapp', contato: dto.waId, acoes },
    )) {
      texto += pedaco;
    }
    return {
      texto,
      botoes: acoes.map((a) => ({ id: idDoBotao(a), titulo: a.titulo })),
    };
  }

  @Post('botao')
  @HttpCode(200)
  async botao(@Body() dto: BotaoWhatsappDto): Promise<RespostaCanal> {
    if (!dto.botaoId.startsWith(PREFIXO_GERAR_LINK)) {
      return { texto: '', botoes: [] };
    }
    const pedidoId = dto.botaoId.slice(PREFIXO_GERAR_LINK.length);
    const pedido = /^[0-9a-f-]{36}$/i.test(pedidoId)
      ? await this.pedidos.obter(pedidoId)
      : undefined;
    const dono = pedido?.conversaId
      ? await this.conversas.contatoDe(pedido.conversaId)
      : undefined;
    if (!pedido || dono !== dto.waId) {
      // Botão de outra pessoa ou inventado: não gera nada.
      this.logger.warn(
        `botão recusado: pedido ${pedidoId} não é desse contato`,
      );
      return {
        texto: 'Não achei esse pedido. Me diga o que você quer comprar.',
        botoes: [],
      };
    }
    try {
      const link = await this.pagamentos.gerarLink(pedido.id);
      return { texto: link.mensagem, botoes: [] };
    } catch (err) {
      // Resumo vencido (409) tem texto para a cliente; o resto, a equipe.
      if (err instanceof HttpException && err.getStatus() === 409) {
        return { texto: err.message, botoes: [] };
      }
      return { texto: FRASE_EQUIPE, botoes: [] };
    }
  }
}
