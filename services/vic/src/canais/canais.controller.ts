import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpException,
  Logger,
  NotFoundException,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ChatService } from '../chat/chat.service.js';
import {
  ConversasRepository,
  type Canal,
} from '../conversas/conversas.repository.js';
import type { Acao } from '../ferramentas/ferramenta.js';
import { FRASE_EQUIPE } from '../frases.js';
import { PagamentosService } from '../pagamentos/pagamentos.service.js';
import { PedidosRepository } from '../pedidos/pedidos.repository.js';
import { CanalGuard } from './canal.guard.js';
import { BotaoCanalDto, MensagemCanalDto } from './canais.dto.js';

/** Mensagens mais longas que isso são cortadas (o POST /chat aceita 500). */
export const LIMITE_MENSAGEM = 500;
const PREFIXO_GERAR_LINK = 'gerar_link:';

/**
 * Canais que chegam pelo gateway e o formato do contato em cada um.
 * whatsapp: wa_id (DDI + DDD + número). demo: id da conversa da página /demo.
 */
export const CONTATO_POR_CANAL = {
  whatsapp: /^\d{8,20}$/,
  demo: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
} as const satisfies Partial<Record<Canal, RegExp>>;
export type CanalGateway = keyof typeof CONTATO_POR_CANAL;

export interface BotaoResposta {
  /** Volta no clique (no WhatsApp, interactive.button_reply.id). */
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
 * Entrada dos canais do gateway (WhatsApp e a página /demo), com as mesmas
 * regras: a conversa é achada pelo contato no canal; a resposta volta
 * inteira, com os botões à parte; o clique em "Gerar link" só vale se o
 * pedido for da conversa desse mesmo contato. Só o gateway chama.
 */
@Controller('canais/:canal')
@UseGuards(CanalGuard)
export class CanaisController {
  private readonly logger = new Logger('Canais');

  constructor(
    private readonly chat: ChatService,
    private readonly conversas: ConversasRepository,
    private readonly pedidos: PedidosRepository,
    private readonly pagamentos: PagamentosService,
  ) {}

  @Post('mensagem')
  @HttpCode(200)
  async mensagem(
    @Param('canal') canalParam: string,
    @Body() dto: MensagemCanalDto,
  ): Promise<RespostaCanal> {
    const canal = conferir(canalParam, dto.contato);
    const conversaId =
      (await this.conversas.emAndamentoDoContato(canal, dto.contato)) ??
      randomUUID();
    const acoes: Acao[] = [];
    let texto = '';
    for await (const pedaco of this.chat.responder(
      conversaId,
      dto.mensagem.slice(0, LIMITE_MENSAGEM),
      { canal, contato: dto.contato, acoes },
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
  async botao(
    @Param('canal') canalParam: string,
    @Body() dto: BotaoCanalDto,
  ): Promise<RespostaCanal> {
    conferir(canalParam, dto.contato);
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
    if (!pedido || dono !== dto.contato) {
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

/** Canal da rota conhecido e contato no formato dele. */
function conferir(canal: string, contato: string): CanalGateway {
  if (!Object.hasOwn(CONTATO_POR_CANAL, canal)) {
    throw new NotFoundException();
  }
  const c = canal as CanalGateway;
  if (!CONTATO_POR_CANAL[c].test(contato)) {
    throw new BadRequestException(`contato inválido para o canal ${c}`);
  }
  return c;
}
