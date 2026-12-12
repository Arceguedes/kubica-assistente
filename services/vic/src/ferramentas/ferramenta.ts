import type { Ferramenta } from '../ia/modelo-linguagem.js';

/**
 * Uma ferramenta que a VIC pode chamar.
 * Os argumentos vão para o log: nunca defina parâmetros com dados pessoais
 * (nome, telefone, endereço, CPF...).
 */
export interface FerramentaExecutavel {
  definicao: Ferramenta;
  executar(
    argumentos: Record<string, unknown>,
    contexto?: ContextoFerramenta,
  ): Promise<string>;
}

/** O que o código (não o modelo) informa à ferramenta. */
export interface ContextoFerramenta {
  conversaId: string;
}

/** Erro esperado (ex.: argumento inválido): volta ao modelo com erro: true. */
export class ErroFerramenta extends Error {
  override name = 'ErroFerramenta';
}
