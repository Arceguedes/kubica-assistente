import type { Catalogo, ProdutoCatalogo, Variacao } from '../catalogo.js';
import { Embeddings } from '../embeddings/embeddings.js';
import {
  GuardaEmbeddings,
  type Semelhante,
} from '../embeddings/produto-embeddings.repository.js';
import { BuscaCatalogo, personalizado } from './busca-catalogo.js';
import {
  BuscaSemantica,
  LIMIAR_PADRAO,
  PAUSA_APOS_FALHA_MS,
} from './busca-semantica.js';
import { buscarPorPalavra, termos } from './palavra.js';

const v = (estoque: number | null): Variacao => ({
  id: 'v',
  nome: '',
  precoCentavos: 1000,
  estoque,
});
const p = (
  id: string,
  extra: Partial<ProdutoCatalogo> = {},
): ProdutoCatalogo => ({
  id,
  nome: id,
  tags: [],
  categorias: [],
  variacoes: [v(1)],
  ...extra,
});

const PRODUTOS = [
  p('Clicker Fidget', {
    descricao: 'Botão que faz clique',
    tags: ['ansiedade'],
  }),
  p('Chaveiro Naruto', { tags: ['Animê'], categorias: ['Chaveiros'] }),
  p('Luminária Lua', { categorias: ['Decoração'] }),
  p('Dragão Articulado', { descricao: 'anime dragon' }),
];

/** Embeddings simulados: cada texto vira um vetor fixo da tabela. */
class EmbeddingsFalso extends Embeddings {
  readonly modelo = 'falso';
  readonly documentosPedidos: string[] = [];
  falhar = false;
  constructor(private readonly vetores: Record<string, number[]>) {
    super();
  }
  private vetor(t: string) {
    for (const [chave, vet] of Object.entries(this.vetores))
      if (t.includes(chave)) return vet;
    return [0, 0, 1];
  }
  documentos(textos: string[]) {
    if (this.falhar) return Promise.reject(new Error('ECONNREFUSED'));
    this.documentosPedidos.push(...textos);
    return Promise.resolve(textos.map((t) => this.vetor(t)));
  }
  consulta(texto: string) {
    if (this.falhar) return Promise.reject(new Error('ECONNREFUSED'));
    return Promise.resolve(this.vetor(texto));
  }
}

/** Guarda em memória, com o mesmo cosseno do pgvector. */
class GuardaMemoria extends GuardaEmbeddings {
  readonly linhas = new Map<string, { hash: string; vetor: number[] }>();
  hashes() {
    return Promise.resolve(
      new Map([...this.linhas].map(([id, l]) => [id, l.hash])),
    );
  }
  salvar(
    _f: string,
    _m: string,
    itens: { produtoId: string; hash: string; vetor: number[] }[],
  ) {
    for (const i of itens)
      this.linhas.set(i.produtoId, { hash: i.hash, vetor: i.vetor });
    return Promise.resolve();
  }
  semelhantes(
    _f: string,
    _m: string,
    vetor: number[],
    ids: string[],
    limite: number,
  ) {
    const cos = (a: number[], b: number[]) =>
      a.reduce((s, x, i) => s + x * b[i], 0) /
      Math.sqrt(
        a.reduce((s, x) => s + x * x, 0) * b.reduce((s, x) => s + x * x, 0),
      );
    return Promise.resolve(
      [...this.linhas]
        .filter(([id]) => ids.includes(id))
        .map(([produtoId, l]): Semelhante => ({
          produtoId,
          similaridade: cos(vetor, l.vetor),
        }))
        .sort((a, b) => b.similaridade - a.similaridade)
        .slice(0, limite),
    );
  }
}

const catalogo = (produtos: ProdutoCatalogo[]): Catalogo =>
  ({
    fonte: 'teste',
    listar: () => Promise.resolve(produtos),
    obter: vi.fn(),
  }) as unknown as Catalogo;

describe('camada de palavra', () => {
  it('sem acento nem maiúscula, em nome, tags e categorias (não na descrição)', () => {
    expect(buscarPorPalavra(PRODUTOS, 'ANIME').map((x) => x.id)).toEqual([
      'Chaveiro Naruto',
    ]);
    expect(buscarPorPalavra(PRODUTOS, 'decoracao').map((x) => x.id)).toEqual([
      'Luminária Lua',
    ]);
    expect(buscarPorPalavra(PRODUTOS, 'chaveiros').map((x) => x.id)).toEqual([
      'Chaveiro Naruto',
    ]);
    expect(buscarPorPalavra(PRODUTOS, 'clique')).toEqual([]);
  });

  it('termos curtos ficam de fora; plural vira singular', () => {
    expect(termos('um clickers de Anime')).toEqual(['clicker', 'anime']);
  });
});

describe('busca híbrida', () => {
  const VETORES = {
    'search_query: anime': [1, 0, 0],
    Naruto: [1, 0, 0],
    'Dragão Articulado': [0.8, 0.6, 0], // cosseno 0,8 com "anime"
    'Clicker Fidget': [0.5, 0.866, 0], // cosseno 0,5: abaixo do limiar
    anime: [1, 0, 0],
  };

  function montar(produtos = PRODUTOS) {
    const embeddings = new EmbeddingsFalso(VETORES);
    const guarda = new GuardaMemoria();
    let agora = 0;
    const semantica = new BuscaSemantica(
      embeddings,
      guarda,
      LIMIAR_PADRAO,
      () => agora,
    );
    return {
      busca: new BuscaCatalogo(catalogo(produtos), semantica),
      embeddings,
      guarda,
      avancar: (ms: number) => (agora += ms),
    };
  }

  it('palavra acha só parte das palavras: completa com significado a partir de 0,6, sem repetir', async () => {
    const { busca } = montar();

    const r = await busca.buscar('desenho anime', 9);

    expect(r.produtos.map((x) => x.id)).toEqual([
      'Chaveiro Naruto',
      'Dragão Articulado',
    ]);
    expect(r.camadas).toEqual(['palavra', 'significado']);
    expect(r.produtos[0]).not.toHaveProperty('tags');
  });

  it('todas as palavras num produto: nem chama os embeddings', async () => {
    const produtos = [1, 2, 3].map((i) => p(`Chaveiro ${i}`));
    const { busca, embeddings } = montar(produtos);
    const r = await busca.buscar('chaveiro', 9);
    expect(r).toMatchObject({ camadas: ['palavra'] });
    expect(embeddings.documentosPedidos).toEqual([]);
  });

  it('embedding só é recalculado quando o produto muda', async () => {
    const { busca, embeddings, guarda } = montar();
    await busca.buscar('desenho anime', 9);
    expect(embeddings.documentosPedidos).toHaveLength(4);
    expect(embeddings.documentosPedidos[0]).toBe(
      'Clicker Fidget. Botão que faz clique. ansiedade',
    );

    await busca.buscar('desenho anime', 9);
    expect(embeddings.documentosPedidos).toHaveLength(4);

    const mudado = [
      ...PRODUTOS.slice(0, 3),
      { ...PRODUTOS[3], descricao: 'nova' },
    ];
    const outra = new BuscaCatalogo(
      catalogo(mudado),
      new BuscaSemantica(embeddings, guarda),
    );
    await outra.buscar('desenho anime', 9);
    expect(embeddings.documentosPedidos).toHaveLength(5);
  });

  it('Ollama fora do ar: só a palavra, sem erro, e pausa antes de tentar de novo', async () => {
    const { busca, embeddings, avancar } = montar();
    embeddings.falhar = true;

    const r = await busca.buscar('desenho anime', 9);
    expect(r).toEqual({
      produtos: [expect.objectContaining({ id: 'Chaveiro Naruto' })],
      camadas: ['palavra'],
    });

    embeddings.falhar = false;
    expect((await busca.buscar('desenho anime', 9)).camadas).toEqual([
      'palavra',
    ]);
    avancar(PAUSA_APOS_FALHA_MS);
    expect((await busca.buscar('desenho anime', 9)).camadas).toEqual([
      'palavra',
      'significado',
    ]);
  });

  it('sem camada semântica (adaptador sem embeddings) funciona só com palavra', async () => {
    const r = await new BuscaCatalogo(catalogo(PRODUTOS)).buscar(
      'geladeira',
      9,
    );
    expect(r).toEqual({ produtos: [], camadas: [] });
  });
});

describe('alternativas (busca sem resultado)', () => {
  // Cosseno com "search_query: goku": Dragão 0,8; Clicker Personalizado 0,9;
  // Esgotado 0,9; Luminária 0,5 (abaixo do limiar de 0,6).
  const VETORES = {
    goku: [1, 0, 0],
    geladeira: [0, 0, 1],
    'Dragão Articulado': [0.8, 0.6, 0],
    'Clicker Personalizado': [0.9, 0.436, 0],
    'Esgotado Anime': [0.9, 0.436, 0],
    'Luminária Lua': [0.5, 0.866, 0],
  };
  const PRODUTOS_ALT = [
    p('Dragão Articulado'),
    p('Clicker Personalizado com a Sua Arte'),
    p('Esgotado Anime', { variacoes: [v(0)] }),
    p('Luminária Lua'),
  ];
  const montar = () =>
    new BuscaCatalogo(
      catalogo(PRODUTOS_ALT),
      new BuscaSemantica(new EmbeddingsFalso(VETORES), new GuardaMemoria()),
    );

  it('só os próximos pelo significado acima do limiar, em estoque e nunca personalizados', async () => {
    const r = await montar().alternativas('goku', 3);
    expect(r.map((x) => x.id)).toEqual(['Dragão Articulado']);
  });

  it('nenhum acima do limiar: lista vazia (a Vic pergunta o tema)', async () => {
    expect(await montar().alternativas('geladeira', 3)).toEqual([]);
  });

  it('sem camada de significado: lista vazia', async () => {
    expect(
      await new BuscaCatalogo(catalogo(PRODUTOS_ALT)).alternativas('goku', 3),
    ).toEqual([]);
  });

  it('personalizado: pelo nome, tag ou categoria', () => {
    expect(
      personalizado({
        nome: 'Clicker Personalizado com a Sua Arte ou Logo',
        tags: [],
        categorias: [],
      }),
    ).toBe(true);
    expect(
      personalizado({ nome: 'Placa', tags: ['sob medida'], categorias: [] }),
    ).toBe(true);
    expect(
      personalizado({
        nome: 'Expositor para Artistas',
        tags: [],
        categorias: [],
      }),
    ).toBe(false);
  });
});
