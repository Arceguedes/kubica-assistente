import {
  Catalogo,
  disponivel,
  paraProduto,
  type Produto,
  type ProdutoCatalogo,
} from '../catalogo.js';
import type { BuscaSemantica } from './busca-semantica.js';
import { buscarPorPalavra } from './palavra.js';

/** Abaixo disso a camada de palavra pede ajuda à de significado. */
export const MINIMO_POR_PALAVRA = 3;

export interface ResultadoBusca {
  produtos: Produto[];
  camadas: ('palavra' | 'significado')[];
}

/** Busca híbrida, igual para qualquer adaptador de catálogo. */
export class BuscaCatalogo {
  constructor(
    readonly catalogo: Catalogo,
    private readonly semantica?: BuscaSemantica,
  ) {}

  async buscar(texto: string, limite: number): Promise<ResultadoBusca> {
    const todos = await this.catalogo.listar();
    const porPalavra = buscarPorPalavra(todos, texto);
    const camadas: ResultadoBusca['camadas'] = porPalavra.length
      ? ['palavra']
      : [];
    let achados: ProdutoCatalogo[] = porPalavra;
    if (porPalavra.length < MINIMO_POR_PALAVRA && this.semantica) {
      const ja = new Set(porPalavra.map((p) => p.id));
      const porId = new Map(todos.map((p) => [p.id, p]));
      const extras = (
        await this.semantica.buscar(this.catalogo.fonte, todos, texto, limite)
      )
        .filter((s) => !ja.has(s.produtoId))
        .map((s) => porId.get(s.produtoId))
        .filter((p): p is ProdutoCatalogo => p !== undefined);
      if (extras.length) camadas.push('significado');
      achados = [...porPalavra, ...extras];
    }
    return { produtos: achados.slice(0, limite).map(paraProduto), camadas };
  }

  /** Produtos em estoque, os de maior estoque primeiro (sem limite conta como maior). */
  async alternativas(limite: number): Promise<Produto[]> {
    const todos = await this.catalogo.listar();
    return todos
      .map((p) => ({ p, estoque: estoqueTotal(p) }))
      .filter((x) => x.estoque > 0)
      .sort((a, b) => b.estoque - a.estoque)
      .slice(0, limite)
      .map((x) => paraProduto(x.p));
  }
}

function estoqueTotal(p: Produto): number {
  return p.variacoes
    .filter(disponivel)
    .reduce((s, v) => s + (v.estoque === null ? Infinity : v.estoque), 0);
}
