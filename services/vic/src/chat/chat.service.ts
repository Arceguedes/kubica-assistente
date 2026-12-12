import { Inject, Injectable, Logger } from '@nestjs/common';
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
import { SaidaConversa, type Acao } from '../ferramentas/ferramenta.js';
import { AVISO_LGPD, FRASE_EQUIPE } from '../frases.js';
import type { FimLaco } from '../ia/laco-ferramentas.js';
import type { Mensagem } from '../ia/modelo-linguagem.js';
import {
  PessoaService,
  type MotivoPassagem,
} from '../pessoa/pessoa.service.js';
import { AGENTES, type Agente, type NomeAgente } from '../roteador/agente.js';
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

  constructor(
    private readonly repo: ChatRepository,
    private readonly conversas: ConversasRepository,
    private readonly eventos: EventosService,
    private readonly pessoa: PessoaService,
    private readonly classificador: Classificador,
    @Inject(AGENTES) agentes: Agente[],
    private readonly reconhecimento: Reconhecimento,
  ) {
    this.agentes = new Map(agentes.map((a) => [a.nome, a]));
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

    let resposta = '';
    if (!conversa.avisoLgpdEm) {
      resposta = `${AVISO_LGPD}\n\n`;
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
    const destino = rotear(intencao, [...this.agentes.keys()]);
    const nomeAgente = destino.tipo === 'agente' ? destino.agente : null;
    await this.conversas.marcarIntencao(conversaId, intencao, nomeAgente);
    await this.eventos.registrar({
      conversaId,
      tipo: 'intencao',
      agente: nomeAgente ?? 'vic',
      dados: { intencao, origem },
    });

    let texto = '';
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
    } else if (destino.tipo === 'pessoa' || !agente) {
      // Problema, pedido de pessoa ou orçamento sem HEX: frase fixa, sem IA.
      texto = destino.tipo === 'pessoa' ? destino.frase : FRASE_EQUIPE;
      motivo = destino.tipo === 'pessoa' ? destino.motivo : 'falha_ia';
      yield texto;
    } else {
      let fim: FimLaco | 'falha_ia' = 'ok';
      try {
        const passos = agente.responder({
          conversaId,
          mensagem,
          mensagens: montarMensagens(historico, mensagem),
          saida,
          intencao,
        });
        for (;;) {
          const passo = await passos.next();
          if (passo.done) {
            fim = passo.value;
            break;
          }
          texto += passo.value;
          yield passo.value;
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
        // Resumo e botões montados pelo código vão depois do texto da IA.
        const extra = [...saida.anexos];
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

    const agenteFinal = nomeAgente ?? 'vic';
    await this.repo.gravarTroca(conversaId, mensagem, resposta, agenteFinal);
    if (!conversa.avisoLgpdEm) await this.conversas.marcarAvisoLgpd(conversaId);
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
}

/** Quando a conversa vai para pessoa (undefined = segue com o bot). */
export function motivoPlanoB(
  fim: FimLaco | 'falha_ia',
  texto: string,
  saida?: SaidaConversa,
): MotivoPassagem | undefined {
  if (fim === 'falha_ia') return 'falha_ia';
  if (fim === 'limite_ferramentas') return 'limite_ferramentas';
  if (!texto.trim() && !saida?.anexos.length) return 'resposta_vazia';
  if (texto.trim() === FRASE_EQUIPE) return 'ia_pediu_equipe';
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
  return `[${acao.titulo}] POST /pedidos/${acao.pedidoId}/confirmar`;
}
