import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ConversasRepository,
  type Canal,
} from '../conversas/conversas.repository.js';
import { EventosService } from '../eventos/eventos.service.js';
import {
  AGRADECIMENTO,
  aguardandoNumeroPedido,
  numeroNaConversa,
  PERGUNTA_NUMERO_PEDIDO,
  Reconhecimento,
} from '../pessoa/problema-pedido.js';
import {
  SaidaConversa,
  type Acao,
  type Imagem,
} from '../ferramentas/ferramenta.js';
import {
  APRESENTACAO,
  FRASE_EQUIPE,
  FRASE_ORCAMENTO,
  FRASE_ROBO,
  PERGUNTA_INICIAL,
  TITULO_BOTAO_EQUIPE,
} from '../frases.js';
import { nomeDoPerfil, ufPeloDdd } from '../canais/contexto-contato.js';
import type { FimLaco } from '../ia/laco-ferramentas.js';
import type { Mensagem } from '../ia/modelo-linguagem.js';
import {
  PessoaService,
  type MotivoPassagem,
} from '../pessoa/pessoa.service.js';
import {
  AGENTES,
  type Agente,
  type ContextoTurno,
  type NomeAgente,
} from '../roteador/agente.js';
import {
  Classificador,
  type Classificacao,
} from '../roteador/classificador.js';
import { rotear } from '../roteador/roteador.js';
import { ChatRepository, type MensagemSalva } from './chat.repository.js';

export interface OpcoesResposta {
  canal?: Canal;
  contato?: string;
  /**
   * WhatsApp: os botões vêm aqui (o gateway manda como botão interativo).
   * Sem isto (canal api), cada botão vira uma linha de texto.
   */
  acoes?: Acao[];
  /** Fotos de produto (o gateway manda como imagem); sem isto, linha de texto. */
  imagens?: Imagem[];
  /** WhatsApp: nome do perfil da cliente (contacts[].profile.name). */
  nomePerfil?: string;
}

/** Variáveis que mudam a conversa (lidas do ambiente). */
export interface ConfigConversa {
  hexAtiva: boolean;
  /** wa.me do WhatsApp humano (botão do FRASE_ORCAMENTO); vazio = sem botão. */
  whatsappHumano?: string;
  linkPrivacidade?: string;
}

export function lerConfigConversa(
  get: (chave: string) => string | undefined,
): ConfigConversa {
  const numero = (get('WHATSAPP_HUMANO') ?? '').replace(/\D/g, '');
  const link = (get('LINK_PRIVACIDADE') ?? '').trim();
  return {
    hexAtiva: (get('HEX_ATIVA') ?? '').trim().toLowerCase() === 'true',
    ...(numero ? { whatsappHumano: `https://wa.me/${numero}` } : {}),
    ...(link ? { linkPrivacidade: link } : {}),
  };
}

/** Mensagem que é só cumprimento ("oi", "bom dia", "oie, tudo bem?"). */
export function soSaudacao(mensagem: string): boolean {
  const t = mensagem
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return /^(o+i+e*|o+la+|opa+|ei+|e ai|eai|bo+m dia+|boa tarde+|boa noite+|hey|hello|hi)( vic| kubica)?( tudo (bem|bom|certo)| td (bem|bom))?$/.test(
    t,
  );
}

/**
 * Mensagem que só pergunta se a Vic é robô, bot, IA, assistente virtual ou
 * pessoa ("você é um robô?", "é IA?", "é gente?"). Com outro assunto junto
 * ("você é robô? tem chaveiro?") ou pedido de pessoa ("quero falar com uma
 * pessoa"), não: segue o fluxo normal.
 */
export function soPerguntaSeERobo(mensagem: string): boolean {
  const t = mensagem
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const quem =
    '(robo|robozinho|bot|chatbot|ia|uma ia|inteligencia artificial|uma inteligencia artificial|assistente virtual|' +
    'pessoa de verdade|pessoa real|pessoa|gente|gente de verdade|humana|humano|maquina|uma maquina)';
  const padrao = new RegExp(
    `^((oi|ola|opa|vic|ei|me diz|me fala|so uma pergunta|pergunta) )*` +
      `((voce|vc|tu|isso|aqui) )?((e|eh|sera que e|sera que voce e|e mesmo) )?((um|uma) )?` +
      `${quem}( mesmo| de verdade| ou (pessoa|gente|humana|humano|robo|bot|ia))?$`,
  );
  return padrao.test(t);
}

/** Tira o "Oi!"/"Olá!" do começo do texto da IA (a apresentação já cumprimentou). */
export function semCumprimento(texto: string): string {
  return texto.replace(/^\s*(o+i+e*|ol[aá]+|opa+)\b[\s!,.]*/i, '');
}

/**
 * Entrada única de mensagens (POST /chat hoje, WhatsApp pelo gateway depois),
 * igual para todos os agentes. Regras que ficam no código:
 * aviso de LGPD na 1ª resposta, bot calado quando a conversa espera pessoa,
 * roteamento pela intenção e plano B sem IA (falha, resposta vazia ou
 * ferramenta demais → FRASE_EQUIPE e conversa passada para pessoa).
 * Só texto vai para a cliente e para o banco.
 */
@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);
  private readonly agentes: Map<NomeAgente, Agente>;
  private readonly config: ConfigConversa;

  constructor(
    private readonly repo: ChatRepository,
    private readonly conversas: ConversasRepository,
    private readonly eventos: EventosService,
    private readonly pessoa: PessoaService,
    private readonly classificador: Classificador,
    @Inject(AGENTES) agentes: Agente[],
    private readonly reconhecimento: Reconhecimento,
    @Optional() config?: ConfigService,
  ) {
    this.agentes = new Map(agentes.map((a) => [a.nome, a]));
    this.config = lerConfigConversa((k) => config?.get<string>(k));
  }

  async *responder(
    conversaId: string,
    mensagem: string,
    opcoes: OpcoesResposta = {},
  ): AsyncGenerator<string, void, void> {
    const inicio = Date.now();
    const conversa = await this.conversas.garantir(
      conversaId,
      opcoes.canal,
      opcoes.contato,
    );
    await this.eventos.registrar({ conversaId, tipo: 'mensagem_recebida' });

    if (conversa.estado === 'aguardando_pessoa') {
      // Bot pausado: a mensagem fica guardada para a equipe e ninguém responde.
      await this.repo.gravarMensagem(conversaId, mensagem);
      return;
    }

    const primeira = !conversa.avisoLgpdEm;
    let resposta = '';
    const fixa =
      primeira && soSaudacao(mensagem)
        ? // Só "oi": a apresentação com a pergunta inicial (uma saudação só).
          `${APRESENTACAO} ${PERGUNTA_INICIAL}`
        : soPerguntaSeERobo(mensagem)
          ? // Só "é robô?": a verdade numa frase fixa, antes do classificador.
            primeira
            ? `${APRESENTACAO}\n\n${FRASE_ROBO}`
            : FRASE_ROBO
          : undefined;
    if (fixa) {
      // Resposta fixa, sem IA.
      resposta = fixa;
      yield resposta;
      await this.eventos.registrar({
        conversaId,
        tipo: 'intencao',
        agente: 'vic',
        dados: { intencao: 'duvida', origem: 'regra' },
      });
      await this.repo.gravarTroca(conversaId, mensagem, resposta, 'vic');
      if (primeira) await this.conversas.marcarAvisoLgpd(conversaId);
      await this.eventos.registrar({
        conversaId,
        agente: 'vic',
        tipo: 'resposta_enviada',
        duracaoMs: Date.now() - inicio,
      });
      return;
    }
    if (primeira) {
      resposta = `${APRESENTACAO}\n\n`;
      yield resposta;
    }

    const historico = await this.repo.ultimas(conversaId, 20);
    // Resposta à pergunta do número do pedido: continua no problema.
    const respondeuNumero =
      conversa.intencao === 'problema' && aguardandoNumeroPedido(historico);
    const { intencao, origem }: Classificacao = respondeuNumero
      ? { intencao: 'problema', origem: 'contexto' }
      : await this.classificador.classificar(
          historico,
          mensagem,
          conversa.intencao,
        );
    const destino = rotear(
      intencao,
      [...this.agentes.keys()],
      this.config.hexAtiva,
    );
    const nomeAgente = destino.tipo === 'agente' ? destino.agente : null;
    await this.conversas.marcarIntencao(conversaId, intencao, nomeAgente);
    await this.eventos.registrar({
      conversaId,
      tipo: 'intencao',
      agente: nomeAgente ?? 'vic',
      dados: { intencao, origem },
    });

    let texto = '';
    let semEnvio = '';
    let motivo: MotivoPassagem | undefined;
    let fatos: Record<string, unknown> = { intencao };
    const saida = new SaidaConversa();
    const agente = nomeAgente ? this.agentes.get(nomeAgente) : undefined;
    if (destino.tipo === 'problema') {
      // Reconhece, pede o número (uma vez só) e passa para a equipe.
      const numero = numeroNaConversa(historico, mensagem);
      if (!numero && !respondeuNumero) {
        texto = `${await this.reconhecimento.frase(mensagem)} ${PERGUNTA_NUMERO_PEDIDO}`;
      } else {
        const abertura = respondeuNumero
          ? AGRADECIMENTO
          : await this.reconhecimento.frase(mensagem);
        texto = `${abertura} ${FRASE_EQUIPE}`;
        motivo = 'problema_pedido';
        fatos = { intencao, numeroPedido: numero ?? null };
      }
      yield texto;
    } else if (destino.tipo === 'orcamento') {
      // Orçamento sem HEX: frase fixa com o botão do WhatsApp humano; o bot segue.
      texto = FRASE_ORCAMENTO;
      yield texto;
      const extra = this.botaoEquipe(opcoes);
      if (extra) {
        texto += extra;
        yield extra;
      }
    } else if (destino.tipo === 'pessoa' || !agente) {
      // Problema, pedido de pessoa ou orçamento sem HEX: frase fixa, sem IA.
      texto = destino.tipo === 'pessoa' ? destino.frase : FRASE_EQUIPE;
      motivo = destino.tipo === 'pessoa' ? destino.motivo : 'falha_ia';
      yield texto;
    } else {
      let fim: FimLaco | 'falha_ia' = 'ok';
      const contexto: ContextoTurno = {
        ...(opcoes.canal ? { canal: opcoes.canal } : {}),
        primeiraMensagem: primeira,
        ...(this.config.linkPrivacidade
          ? { linkPrivacidade: this.config.linkPrivacidade }
          : {}),
      };
      const nome = nomeDoPerfil(opcoes.nomePerfil);
      if (nome) contexto.nomePerfil = nome;
      const uf =
        opcoes.canal === 'whatsapp' && opcoes.contato
          ? ufPeloDdd(opcoes.contato)
          : undefined;
      if (uf) contexto.ufPresumida = uf;
      // Na 1ª mensagem, segura o começo do texto para tirar um "Oi!" repetido.
      let inicioIa = primeira ? '' : undefined;
      try {
        const passos = agente.responder({
          conversaId,
          mensagem,
          mensagens: montarMensagens(historico, mensagem),
          saida,
          intencao,
          contexto,
        });
        for (;;) {
          const passo = await passos.next();
          if (passo.done) {
            fim = passo.value;
            break;
          }
          let pedaco = passo.value;
          // Com foto, a legenda da imagem fala com a cliente: o texto da IA não vai.
          if (saida.imagens.length > 0) continue;
          if (inicioIa !== undefined) {
            inicioIa += pedaco;
            if (inicioIa.trim().length < 12) continue;
            pedaco = semCumprimento(inicioIa);
            inicioIa = undefined;
          }
          texto += pedaco;
          yield pedaco;
        }
        if (inicioIa && saida.imagens.length === 0) {
          const pedaco = semCumprimento(inicioIa);
          texto += pedaco;
          if (pedaco) yield pedaco;
        }
      } catch (err) {
        fim = 'falha_ia';
        this.logger.error(
          `IA falhou na conversa ${conversaId}: ${err instanceof Error ? err.message : 'erro'}`,
        );
      }
      motivo = motivoPlanoB(fim, texto, saida);
      if (motivo && motivo !== 'ia_pediu_equipe') {
        const frase = (texto.trim() ? '\n\n' : '') + FRASE_EQUIPE;
        texto += frase;
        yield frase;
      } else {
        // A IA respondeu a frase do orçamento: o código põe o botão.
        if (texto.trim() === FRASE_ORCAMENTO) {
          const extra = this.botaoEquipe(opcoes);
          if (extra) {
            texto += extra;
            yield extra;
          }
        }
        // Resumo, fotos e botões montados pelo código vão depois do texto da IA.
        const extra = [...saida.anexos];
        if (opcoes.imagens) {
          opcoes.imagens.push(...saida.imagens);
          // A imagem vai à parte, mas o histórico guarda a legenda (o que a
          // cliente leu): sem isso, a IA vê um turno vazio e manda a foto de novo.
          if (saida.imagens.length > 0) {
            semEnvio = saida.imagens.map((i) => i.legenda).join('\n\n');
          }
        } else extra.push(...saida.imagens.map(textoDaImagem));
        if (opcoes.acoes) opcoes.acoes.push(...saida.acoes);
        else extra.push(...saida.acoes.map(textoDaAcao));
        if (extra.length > 0) {
          const bloco = (texto.trim() ? '\n\n' : '') + extra.join('\n\n');
          texto += bloco;
          yield bloco;
        }
      }
    }
    resposta += texto;
    // Guardado no histórico, mas já enviado por outro meio (legenda da foto).
    if (semEnvio) resposta += (resposta.trim() ? '\n\n' : '') + semEnvio;

    const agenteFinal = nomeAgente ?? 'vic';
    await this.repo.gravarTroca(conversaId, mensagem, resposta, agenteFinal);
    if (primeira) await this.conversas.marcarAvisoLgpd(conversaId);
    if (motivo) {
      await this.pessoa.passar(conversaId, motivo, agenteFinal, fatos);
    }
    await this.eventos.registrar({
      conversaId,
      agente: agenteFinal,
      tipo: 'resposta_enviada',
      duracaoMs: Date.now() - inicio,
    });
  }
  /** Botão "Falar com a equipe" (wa.me/WHATSAPP_HUMANO), se a variável tiver valor. */
  private botaoEquipe(opcoes: OpcoesResposta): string {
    if (!this.config.whatsappHumano) return '';
    const acao: Acao = {
      tipo: 'url',
      url: this.config.whatsappHumano,
      titulo: TITULO_BOTAO_EQUIPE,
    };
    if (opcoes.acoes) {
      opcoes.acoes.push(acao);
      return '';
    }
    return `\n\n${textoDaAcao(acao)}`;
  }
}

/** Quando a conversa vai para pessoa (undefined = segue com o bot). */
export function motivoPlanoB(
  fim: FimLaco | 'falha_ia',
  texto: string,
  saida?: SaidaConversa,
): MotivoPassagem | undefined {
  if (fim === 'falha_ia') return 'falha_ia';
  if (fim === 'limite_ferramentas') return 'limite_ferramentas';
  if (!texto.trim() && !saida?.anexos.length && !saida?.imagens.length) {
    return 'resposta_vazia';
  }
  // A IA chamou a equipe (sozinha ou no fim da resposta): passa para pessoa.
  if (texto.trim().endsWith(FRASE_EQUIPE)) return 'ia_pediu_equipe';
  return undefined;
}

/** A conversa tem que começar com uma mensagem da cliente. */
export function montarMensagens(
  historico: MensagemSalva[],
  mensagem: string,
): Mensagem[] {
  const inicio = historico.findIndex((m) => m.papel === 'user');
  const util = inicio === -1 ? [] : historico.slice(inicio);
  return [
    ...util.map((m): Mensagem => ({
      papel: m.papel === 'user' ? 'usuario' : 'assistente',
      partes: [{ tipo: 'texto', texto: m.texto }],
    })),
    { papel: 'usuario', partes: [{ tipo: 'texto', texto: mensagem }] },
  ];
}

/**
 * Botão no canal api (curl): uma linha com a rota que o botão chama.
 * No WhatsApp, o gateway transforma a ação em botão interativo.
 */
export function textoDaAcao(acao: Acao): string {
  return acao.tipo === 'url'
    ? `[${acao.titulo}] ${acao.url}`
    : `[${acao.titulo}] POST /pedidos/${acao.pedidoId}/confirmar`;
}

/** Foto no canal api: uma linha com a URL e a legenda. */
export function textoDaImagem(imagem: Imagem): string {
  return `[Foto] ${imagem.url}\n${imagem.legenda}`;
}
