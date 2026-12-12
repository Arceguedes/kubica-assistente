import { Inject, Injectable, Logger } from '@nestjs/common';
import { ErroFerramenta } from '../ferramentas/ferramenta.js';
import { RegistroFerramentas } from '../ferramentas/registro.js';
import {
  ModeloLinguagem,
  type Mensagem,
  type Parte,
} from '../ia/modelo-linguagem.js';
import { FRASE_EQUIPE, SYSTEM_PROMPT } from '../prompt.js';
import { ChatRepository, type MensagemSalva } from './chat.repository.js';

export const MAX_TOKENS = 600;
/** Rodadas de ferramenta por resposta. Passou disso, chama a equipe. */
export const MAX_RODADAS_FERRAMENTA = 3;

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

  constructor(
    private readonly repo: ChatRepository,
    @Inject(ModeloLinguagem) private readonly modelo: ModeloLinguagem,
    @Inject(RegistroFerramentas)
    private readonly ferramentas: RegistroFerramentas,
  ) {}

  /**
   * Devolve a resposta da IA aos pedaços (streaming), com o laço de
   * ferramenta. Só texto vai para a cliente e para o banco.
   * Lê o histórico do banco a cada chamada e só grava pergunta e resposta
   * quando a resposta termina inteira. Nada fica na memória do processo.
   */
  async *responder(
    conversaId: string,
    mensagem: string,
  ): AsyncGenerator<string, void, void> {
    const historico = await this.repo.ultimas(conversaId, 20);
    const mensagens = montarMensagens(historico, mensagem);
    const definicoes = this.ferramentas.definicoes();

    let resposta = '';
    for (let rodada = 0; ; rodada++) {
      const partes: Parte[] = [];
      let pediuFerramenta = false;

      for await (const evento of this.modelo.conversar({
        sistema: SYSTEM_PROMPT,
        mensagens,
        ferramentas: definicoes,
        maxTokens: MAX_TOKENS,
      })) {
        if (evento.tipo === 'texto') {
          resposta += evento.texto;
          const ultima = partes.at(-1);
          if (ultima?.tipo === 'texto') ultima.texto += evento.texto;
          else partes.push({ tipo: 'texto', texto: evento.texto });
          yield evento.texto;
        } else if (evento.tipo === 'fim') {
          pediuFerramenta = evento.motivo === 'ferramenta';
        } else {
          partes.push(evento);
        }
      }

      const chamadas = partes.filter((p) => p.tipo === 'chamada_ferramenta');
      if (!pediuFerramenta || chamadas.length === 0) break;

      if (rodada >= MAX_RODADAS_FERRAMENTA) {
        const frase = (resposta.trim() ? '\n\n' : '') + FRASE_EQUIPE;
        resposta += frase;
        yield frase;
        break;
      }

      mensagens.push({ papel: 'assistente', partes });
      const resultados: Parte[] = [];
      for (const c of chamadas) resultados.push(await this.executar(c));
      mensagens.push({ papel: 'usuario', partes: resultados });
    }

    if (!resposta.trim()) {
      // Modelo não disse nada (recusa, limite...): não deixa a cliente no vácuo.
      resposta = FRASE_EQUIPE;
      yield FRASE_EQUIPE;
    }
    await this.repo.gravarTroca(conversaId, mensagem, resposta);
  }

  private async executar(
    chamada: Extract<Parte, { tipo: 'chamada_ferramenta' }>,
  ): Promise<Parte> {
    const { id, nome, argumentos } = chamada;
    // Só nome e argumentos (as ferramentas não recebem dados pessoais).
    this.logger.log(`ferramenta ${nome} ${JSON.stringify(argumentos)}`);
    const ferramenta = this.ferramentas.buscar(nome);
    if (!ferramenta) {
      return {
        tipo: 'resultado_ferramenta',
        id,
        conteudo: `Ferramenta desconhecida: ${nome}`,
        erro: true,
      };
    }
    try {
      const conteudo = await ferramenta.executar(argumentos);
      return { tipo: 'resultado_ferramenta', id, conteudo };
    } catch (err) {
      if (!(err instanceof ErroFerramenta)) {
        this.logger.error(`ferramenta ${nome} falhou`, err as Error);
      }
      return {
        tipo: 'resultado_ferramenta',
        id,
        conteudo:
          err instanceof ErroFerramenta
            ? err.message
            : 'Erro interno ao consultar. Não invente a resposta.',
        erro: true,
      };
    }
  }
}

/** A conversa tem que começar com uma mensagem da cliente. */
export function montarMensagens(
  historico: MensagemSalva[],
  mensagem: string,
): Mensagem[] {
  const inicio = historico.findIndex((m) => m.papel === 'user');
  const util = inicio === -1 ? [] : historico.slice(inicio);
  return [
    ...util.map(
      (m): Mensagem => ({
        papel: m.papel === 'user' ? 'usuario' : 'assistente',
        partes: [{ tipo: 'texto', texto: m.texto }],
      }),
    ),
    { papel: 'usuario', partes: [{ tipo: 'texto', texto: mensagem }] },
  ];
}
