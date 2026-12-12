import { Inject, Injectable, Logger } from '@nestjs/common';
import { MODELO_RAPIDO } from '../ia/ia.module.js';
import type { ModeloLinguagem } from '../ia/modelo-linguagem.js';
import { mascararTelefones } from '../lgpd/mascarar.js';

export const PROMPT_RESUMO = `Você resume, para a equipe da Kubica (loja de impressão 3D), uma conversa que o bot passou para uma pessoa.
Escreva exatamente 2 linhas curtas, sem título e sem marcadores:
1. O que a cliente quer ou qual é o problema.
2. O que a equipe precisa fazer agora.
Não diga que o bot falhou ou não conseguiu resolver: o motivo da passagem está nos fatos (ex.: problema_pedido = problema com um pedido, que a equipe resolve).
Não escreva nome, e-mail, telefone nem outro dado pessoal. Não invente valores, prazos ou produtos que não estejam na conversa.`;

export const MAX_LINHA = 200;

export interface TrechoConversa {
  papel: 'user' | 'assistant';
  texto: string;
}

/** Resumo de 2 linhas da passagem para pessoa, pelo modelo rápido. */
@Injectable()
export class ResumoPassagem {
  private readonly logger = new Logger('ResumoPassagem');

  constructor(
    @Inject(MODELO_RAPIDO) private readonly modelo: ModeloLinguagem,
  ) {}

  /** Devolve undefined se a IA falhar ou vier vazia: o painel mostra só os fatos. */
  async resumir(
    trechos: TrechoConversa[],
    fatos: Record<string, unknown>,
  ): Promise<string | undefined> {
    const conversa = trechos
      .map((t) => `${t.papel === 'user' ? 'Cliente' : 'Loja'}: ${t.texto}`)
      .join('\n');
    const entrada = mascararTelefones(
      `Fatos (do sistema): ${JSON.stringify(fatos)}\n\nConversa:\n${conversa || '(vazia)'}`,
    );
    try {
      let texto = '';
      for await (const evento of this.modelo.conversar({
        sistema: PROMPT_RESUMO,
        mensagens: [
          { papel: 'usuario', partes: [{ tipo: 'texto', texto: entrada }] },
        ],
        ferramentas: [],
        maxTokens: 200,
      })) {
        if (evento.tipo === 'texto') texto += evento.texto;
      }
      return limparResumo(texto);
    } catch (err) {
      this.logger.warn(
        `resumo falhou (${err instanceof Error ? err.message : 'erro'}); fica só com os fatos`,
      );
      return undefined;
    }
  }
}

/** Até 2 linhas não vazias, sem marcador, cortadas, sem telefone ou e-mail. */
export function limparResumo(texto: string): string | undefined {
  const linhas = texto
    .split('\n')
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim())
    .filter(Boolean)
    .slice(0, 2)
    .map((l) =>
      mascararTelefones(
        l.length > MAX_LINHA ? `${l.slice(0, MAX_LINHA - 1)}…` : l,
      ),
    );
  return linhas.length ? linhas.join('\n') : undefined;
}
