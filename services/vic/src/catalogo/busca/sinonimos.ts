import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Produto, Variacao } from '../catalogo.js';
import { frase } from './palavra.js';

export interface EntradaSinonimos {
  /** Começo do nome do produto na loja. */
  nome: string;
  apelidos?: string[];
  /** Apelidos de uma variação (nome como a loja mostra, ex.: "Cor: Bege"). */
  variacoes?: { nome: string; apelidos: string[] }[];
}

export const ARQUIVO_SINONIMOS = join(
  import.meta.dirname,
  '..',
  '..',
  '..',
  'data',
  'sinonimos.json',
);

/**
 * Apelidos de data/sinonimos.json, lidos pelo código (a IA não vê). As tags
 * da loja continuam sendo a fonte principal; aqui fica o que tag não
 * resolve: apelido de variação e apelido de frase inteira.
 */
export class Sinonimos {
  private readonly entradas: (EntradaSinonimos & { chave: string })[];

  constructor(entradas: EntradaSinonimos[] = []) {
    this.entradas = entradas.map((e) => ({ ...e, chave: frase(e.nome) }));
  }

  static doArquivo(arquivo = ARQUIVO_SINONIMOS): Sinonimos {
    const dados = JSON.parse(readFileSync(arquivo, 'utf8')) as {
      produtos?: EntradaSinonimos[];
    };
    return new Sinonimos(dados.produtos ?? []);
  }

  private entrada(p: Pick<Produto, 'nome'>) {
    const nome = frase(p.nome);
    return this.entradas.find(
      (e) => nome === e.chave || nome.startsWith(`${e.chave} `),
    );
  }

  /** Apelidos do produto (sem os das variações). */
  doProduto(p: Pick<Produto, 'nome'>): string[] {
    return this.entrada(p)?.apelidos ?? [];
  }

  /** Apelidos de uma variação do produto. */
  daVariacao(p: Pick<Produto, 'nome'>, v: Pick<Variacao, 'nome'>): string[] {
    const nome = frase(v.nome);
    return (
      this.entrada(p)?.variacoes?.find((x) => frase(x.nome) === nome)
        ?.apelidos ?? []
    );
  }
}
