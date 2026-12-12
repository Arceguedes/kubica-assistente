import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  Catalogo,
  paraProduto,
  type Produto,
  type ProdutoCatalogo,
} from '../catalogo.js';

type ProdutoArquivo = Omit<ProdutoCatalogo, 'tags' | 'categorias'> & {
  tags?: string[];
  categorias?: string[];
};

const ARQUIVO = join(
  import.meta.dirname,
  '..',
  '..',
  '..',
  'data',
  'catalogo.json',
);

/** Catálogo lido de data/catalogo.json (demo e testes, sem API). */
export class ArquivoCatalogo extends Catalogo {
  readonly fonte = 'arquivo';
  private produtos?: Promise<ProdutoCatalogo[]>;

  constructor(private readonly arquivo = ARQUIVO) {
    super();
  }

  listar(): Promise<ProdutoCatalogo[]> {
    this.produtos ??= readFile(this.arquivo, 'utf8').then((t) =>
      (JSON.parse(t) as { produtos: ProdutoArquivo[] }).produtos.map((p) => ({
        ...p,
        tags: p.tags ?? [],
        categorias: p.categorias ?? [],
        // Preço cheio só vale se for maior que o de venda (promoção).
        variacoes: p.variacoes.map(({ precoOriginalCentavos, ...v }) =>
          precoOriginalCentavos !== undefined &&
          precoOriginalCentavos > v.precoCentavos
            ? { ...v, precoOriginalCentavos }
            : v,
        ),
      })),
    );
    return this.produtos;
  }

  async obter(id: string): Promise<Produto | undefined> {
    const p = (await this.listar()).find((x) => x.id === id);
    return p && paraProduto(p);
  }
}
