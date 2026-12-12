import type { Ferramenta } from '../ia/modelo-linguagem.js';

/**
 * Uma ferramenta que um agente pode chamar.
 * Os argumentos vão para o log: campos com dado pessoal (nome, e-mail...)
 * precisam estar em `camposPessoais`, e saem mascarados.
 */
export interface FerramentaExecutavel {
  definicao: Ferramenta;
  /** Argumentos com dado pessoal: mascarados no log (nunca vão para o modelo de novo). */
  camposPessoais?: readonly string[];
  executar(
    argumentos: Record<string, unknown>,
    contexto?: ContextoFerramenta,
  ): Promise<string>;
}

/** Botão que o código põe na resposta (no WhatsApp, botão interativo). */
export interface Acao {
  tipo: 'gerar_link';
  pedidoId: string;
  titulo: string;
}

/**
 * O que as ferramentas mandam direto para a cliente, sem passar pelo modelo:
 * textos montados pelo código (ex.: resumo do pedido) e botões.
 */
export class SaidaConversa {
  readonly anexos: string[] = [];
  readonly acoes: Acao[] = [];
}

/** O que o código (não o modelo) informa à ferramenta. */
export interface ContextoFerramenta {
  conversaId: string;
  saida?: SaidaConversa;
}

/** Erro esperado (ex.: argumento inválido): volta ao modelo com erro: true. */
export class ErroFerramenta extends Error {
  override name = 'ErroFerramenta';
}
