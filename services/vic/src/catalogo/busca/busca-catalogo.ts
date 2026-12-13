import {
  Catalogo,
  disponivel,
  paraProduto,
  type Produto,
  type ProdutoCatalogo,
} from '../catalogo.js';
import type { BuscaSemantica } from './busca-semantica.js';
import { buscarPorFases, normalizar } from './palavra.js';
import type { Sinonimos } from './sinonimos.js';

export interface ResultadoBusca {
  produtos: Produto[];
  camadas: ('palavra' | 'significado')[];
}

/**
 * Busca híbrida, igual para qualquer adaptador de catálogo. A camada de
 * palavra (com tags e apelidos) decide primeiro: frase inteira ou todas as
 * palavras resolvem sozinhas. Só quando ela acha parte das palavras, ou nada,
 * a camada de significado completa.
 */
export class BuscaCatalogo {
  constructor(
    readonly catalogo: Catalogo,
    private readonly semantica?: BuscaSemantica,
    private readonly sinonimos?: Sinonimos,
  ) {}

  async buscar(texto: string, limite: number): Promise<ResultadoBusca> {
    const todos = await this.catalogo.listar();
    const { fase, produtos: porPalavra } = buscarPorFases(
      todos,
      texto,
      this.sinonimos,
    );
    const camadas: ResultadoBusca['camadas'] = porPalavra.length
      ? ['palavra']
      : [];
    let achados: ProdutoCatalogo[] = porPalavra;
    if ((fase === undefined || fase === 'parte') && this.semantica) {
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

  /**
   * Alternativas de uma busca sem resultado: até `limite` produtos mais
   * próximos pela camada de significado (só acima do limiar), em estoque e
   * nunca personalizados (isso é orçamento). Nenhum passou do limiar, ou sem
   * camada de significado: lista vazia (a Vic pergunta o tema).
   */
  async alternativas(texto: string, limite: number): Promise<Produto[]> {
    if (!this.semantica) return [];
    const todos = await this.catalogo.listar();
    const porId = new Map(todos.map((p) => [p.id, p]));
    const proximos = await this.semantica.buscar(
      this.catalogo.fonte,
      todos,
      texto,
      todos.length,
    );
    return proximos
      .map((s) => porId.get(s.produtoId))
      .filter((p): p is ProdutoCatalogo => p !== undefined)
      .filter((p) => estoqueTotal(p) > 0 && !personalizado(p))
      .slice(0, limite)
      .map(paraProduto);
  }
}

/** Produto personalizado (com a arte da pessoa, sob medida): é orçamento. */
export function personalizado(
  p: Pick<ProdutoCatalogo, 'nome' | 'tags' | 'categorias'>,
): boolean {
  const texto = normalizar([p.nome, ...p.tags, ...p.categorias].join(' '));
  return /personaliz|sob medida|sua arte|seu logo/.test(texto);
}

function estoqueTotal(p: Produto): number {
  return p.variacoes
    .filter(disponivel)
    .reduce((s, v) => s + (v.estoque === null ? Infinity : v.estoque), 0);
}
