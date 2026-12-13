import { Inject, Injectable, Logger } from '@nestjs/common';
import type { MensagemSalva } from '../chat/chat.repository.js';
import { MODELO_RAPIDO } from '../ia/ia.module.js';
import type { ModeloLinguagem } from '../ia/modelo-linguagem.js';
import { mascararTelefones } from '../lgpd/mascarar.js';

/** Pergunta fixa do número do pedido (o código reconhece a resposta por ela). */
export const PERGUNTA_NUMERO_PEDIDO =
  'Poderia me informar o número do seu pedido, por favor? Se não tiver à mão, tudo bem.';
export const RECONHECIMENTO_PADRAO =
  'Sinto muito pelo problema com o seu pedido.';
export const AGRADECIMENTO = 'Obrigada!';
export const MAX_RECONHECIMENTO = 160;

export const PROMPT_RECONHECIMENTO = `Você é a VIC, atendente da Kubica, loja de impressão 3D. A cliente relatou um problema com um pedido.
Escreva só 1 frase curta (até 15 palavras), em português do Brasil, reconhecendo o problema dela com empatia.
Exemplo: "Sinto muito que a peça chegou quebrada."
Não prometa troca, reembolso, prazo ou valor. Não peça dados. Não faça perguntas. Nada além da frase.`;

const NUMERO_COM_CONTEXTO =
  /(?:pedido|n[º°o]\.?|n[úu]mero|#)\s*(?:do\s+pedido\s*)?(?:[:é]\s*)?#?\s*(\d{2,10})\b/i;
const SO_NUMERO = /^\s*#?\s*(\d{2,10})\s*[.!]?\s*$/;

/** Número do pedido citado pela cliente ("pedido 1234", "#1234" ou só "1234"). */
export function extrairNumeroPedido(texto: string): string | undefined {
  return (NUMERO_COM_CONTEXTO.exec(texto) ?? SO_NUMERO.exec(texto))?.[1];
}

/** A última resposta do bot pediu o número do pedido. */
export function aguardandoNumeroPedido(historico: MensagemSalva[]): boolean {
  const ultima = [...historico].reverse().find((m) => m.papel === 'assistant');
  return ultima?.texto.trim().endsWith(PERGUNTA_NUMERO_PEDIDO) ?? false;
}

/** Número do pedido nesta mensagem ou nas anteriores da cliente. */
export function numeroNaConversa(
  historico: MensagemSalva[],
  mensagem: string,
): string | undefined {
  for (const texto of [
    mensagem,
    ...historico
      .filter((m) => m.papel === 'user')
      .map((m) => m.texto)
      .reverse(),
  ]) {
    const n = extrairNumeroPedido(texto);
    if (n) return n;
  }
  return undefined;
}

/** 1 frase de empatia pelo modelo rápido; falhou, vale a frase padrão. */
@Injectable()
export class Reconhecimento {
  private readonly logger = new Logger('Reconhecimento');

  constructor(
    @Inject(MODELO_RAPIDO) private readonly modelo: ModeloLinguagem,
  ) {}

  async frase(mensagem: string): Promise<string> {
    try {
      let texto = '';
      for await (const evento of this.modelo.conversar({
        sistema: PROMPT_RECONHECIMENTO,
        mensagens: [
          {
            papel: 'usuario',
            partes: [{ tipo: 'texto', texto: mascararTelefones(mensagem) }],
          },
        ],
        ferramentas: [],
        maxTokens: 100,
      })) {
        if (evento.tipo === 'texto') texto += evento.texto;
      }
      return limparReconhecimento(texto) ?? RECONHECIMENTO_PADRAO;
    } catch (err) {
      this.logger.warn(
        `reconhecimento falhou (${err instanceof Error ? err.message : 'erro'}); frase padrão`,
      );
      return RECONHECIMENTO_PADRAO;
    }
  }
}

/** Primeira linha, sem aspas, curta, terminada em ponto e sem pergunta. */
export function limparReconhecimento(texto: string): string | undefined {
  const linha = texto
    .split('\n')
    .map((l) =>
      l
        .trim()
        .replace(/^["“”']+|["“”']+$/g, '')
        .trim(),
    )
    .find(Boolean);
  if (!linha || linha.includes('?') || linha.length > MAX_RECONHECIMENTO)
    return undefined;
  return /[.!]$/.test(linha) ? linha : `${linha}.`;
}
