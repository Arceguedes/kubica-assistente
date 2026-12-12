import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Catalogo, type Produto } from '../catalogo.js';

interface ProdutoArquivo extends Produto {
  tags?: string[];
}

const ARQUIVO = join(
  import.meta.dirname,
  '..',
  '..',
  '..',
  'data',
  'catalogo.json',
);

function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Catálogo lido de data/catalogo.json (demo e testes, sem API). */
export class ArquivoCatalogo extends Catalogo {
  private produtos?: Promise<ProdutoArquivo[]>;

  constructor(private readonly arquivo = ARQUIVO) {
    super();
  }

  private carregar(): Promise<ProdutoArquivo[]> {
    this.produtos ??= readFile(this.arquivo, 'utf8').then(
      (t) => (JSON.parse(t) as { produtos: ProdutoArquivo[] }).produtos,
    );
    return this.produtos;
  }

  async buscar(texto: string, limite: number): Promise<Produto[]> {
    const termos = normalizar(texto)
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3);
    const produtos = await this.carregar();
    return produtos
      .map((p) => {
        const alvo = normalizar(
          [
            p.nome,
            p.descricao ?? '',
            ...(p.tags ?? []),
            ...p.variacoes.map((v) => v.nome),
          ].join(' '),
        );
        const pontos = termos.filter((t) => alvo.includes(t)).length;
        return { p, pontos };
      })
      .filter(({ pontos }) => pontos > 0)
      .sort((a, b) => b.pontos - a.pontos)
      .slice(0, limite)
      .map(({ p }) => semTags(p));
  }

  async obter(id: string): Promise<Produto | undefined> {
    const p = (await this.carregar()).find((x) => x.id === id);
    return p && semTags(p);
  }
}

function semTags({ tags: _tags, ...produto }: ProdutoArquivo): Produto {
  return produto;
}
