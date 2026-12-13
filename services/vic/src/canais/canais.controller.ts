import { randomUUID } from 'node:crypto';
import {
  BadGatewayException,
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
import type { Acao, Imagem } from '../ferramentas/ferramenta.js';
import { TITULO_BOTAO } from '../ferramentas/preparar-pedido.js';
import { FRASE_EQUIPE, FRASE_LINK_FALHOU } from '../frases.js';
import { PagamentosService } from '../pagamentos/pagamentos.service.js';
import {
  PedidosRepository,
  type Pedido,
} from '../pedidos/pedidos.repository.js';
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

/** Botão que abre um endereço (no WhatsApp, cta_url). */
export interface LinkResposta {
  titulo: string;
  url: string;
}

export interface RespostaCanal {
  texto: string;
  botoes: BotaoResposta[];
  /** Fotos de produto, mandadas depois do texto. */
  imagens?: Imagem[];
  link?: LinkResposta;
}

export const idDoBotao = (pedidoId: string): string =>
  `${PREFIXO_GERAR_LINK}${pedidoId}`;

/** "Gerar link" escrito à mão (ou o título do botão virou texto): vale como clique. */
export function textoDoBotao(mensagem: string): boolean {
  return (
    mensagem
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z ]/g, '')
      .replace(/\s+/g, ' ')
      .trim() === TITULO_BOTAO.toLowerCase()
  );
}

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
    const andamento = await this.conversas.emAndamentoDoContato(
      canal,
      dto.contato,
    );
    if (andamento && textoDoBotao(dto.mensagem)) {
      // O clique chegou como texto: confirma o resumo aberto, sem passar pela IA.
      const pedido = await this.pedidos.abertoDaConversa(andamento);
      if (pedido?.estado === 'resumo') return this.confirmar(pedido);
    }
    const conversaId = andamento ?? randomUUID();
    const acoes: Acao[] = [];
    const imagens: Imagem[] = [];
    let texto = '';
    for await (const pedaco of this.chat.responder(
      conversaId,
      dto.mensagem.slice(0, LIMITE_MENSAGEM),
      {
        canal,
        contato: dto.contato,
        acoes,
        imagens,
        ...(dto.nome ? { nomePerfil: dto.nome } : {}),
      },
    )) {
      texto += pedaco;
    }
    const botoes: BotaoResposta[] = [];
    let link: LinkResposta | undefined;
    for (const a of acoes) {
      if (a.tipo === 'gerar_link') {
        botoes.push({ id: idDoBotao(a.pedidoId), titulo: a.titulo });
      } else {
        link ??= { titulo: a.titulo, url: a.url };
      }
    }
    return {
      texto,
      botoes,
      ...(imagens.length ? { imagens } : {}),
      ...(link ? { link } : {}),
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
    return this.confirmar(pedido);
  }

  /**
   * Clique em "Gerar link": sempre confirma o pedido. Resumo vencido ou preço
   * mudado (409): 1 linha oferecendo um resumo novo, sem equipe. Provedor
   * fora (502, a equipe já foi chamada): FRASE_EQUIPE. Outro erro: pede para
   * tocar de novo, com o mesmo botão.
   */
  private async confirmar(pedido: Pedido): Promise<RespostaCanal> {
    try {
      const link = await this.pagamentos.gerarLink(pedido.id);
      return { texto: link.mensagem, botoes: [] };
    } catch (err) {
      if (err instanceof HttpException && err.getStatus() === 409) {
        return { texto: err.message, botoes: [] };
      }
      if (err instanceof BadGatewayException) {
        return { texto: FRASE_EQUIPE, botoes: [] };
      }
      this.logger.error(
        `falha ao confirmar o pedido ${pedido.id}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return {
        texto: FRASE_LINK_FALHOU,
        botoes: [{ id: idDoBotao(pedido.id), titulo: TITULO_BOTAO }],
      };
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
