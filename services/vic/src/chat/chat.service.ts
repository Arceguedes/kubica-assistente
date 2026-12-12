import { Inject, Injectable } from '@nestjs/common';
import { ModeloLinguagem, type Mensagem } from '../ia/modelo-linguagem.js';
import { SYSTEM_PROMPT } from '../prompt.js';
import { ChatRepository, type MensagemSalva } from './chat.repository.js';

export const MAX_TOKENS = 600;

@Injectable()
export class ChatService {
  constructor(
    private readonly repo: ChatRepository,
    @Inject(ModeloLinguagem) private readonly modelo: ModeloLinguagem,
  ) {}

  /**
   * Devolve a resposta da IA aos pedaços (streaming).
   * Lê o histórico do banco a cada chamada e só grava pergunta e resposta
   * quando a resposta termina inteira. Nada fica na memória do processo.
   */
  async *responder(
    conversaId: string,
    mensagem: string,
  ): AsyncGenerator<string, void, void> {
    const historico = await this.repo.ultimas(conversaId, 20);
    const mensagens = montarMensagens(historico, mensagem);

    let resposta = '';
    for await (const evento of this.modelo.conversar({
      sistema: SYSTEM_PROMPT,
      mensagens,
      ferramentas: [],
      maxTokens: MAX_TOKENS,
    })) {
      if (evento.tipo === 'texto') {
        resposta += evento.texto;
        yield evento.texto;
      }
    }

    if (resposta.trim()) {
      await this.repo.gravarTroca(conversaId, mensagem, resposta);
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
