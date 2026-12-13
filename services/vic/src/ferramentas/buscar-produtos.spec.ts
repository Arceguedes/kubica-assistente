import type { Produto } from '../catalogo/catalogo.js';
import {
  criarBuscarProdutos,
  MAX_OPCOES,
  paraAlternativas,
  paraOpcoes,
} from './buscar-produtos.js';
import { ErroFerramenta } from './ferramenta.js';

/** Busca fixa: devolve a lista na ordem, respeitando o limite. */
class CatalogoFixo {
  constructor(
    private readonly produtos: Produto[],
    private readonly emEstoque: Produto[] = [],
  ) {}
  buscar(_texto: string, limite: number) {
    return Promise.resolve({
      produtos: this.produtos.slice(0, limite),
      camadas: [],
    });
  }
  alternativas(_texto: string, limite: number) {
    return Promise.resolve(this.emEstoque.slice(0, limite));
  }
}

const p = (id: string, ...estoques: (number | null)[]): Produto => ({
  id,
  nome: `Produto ${id}`,
  variacoes: estoques.map((estoque, i) => ({
    id: `${id}-${i}`,
    nome: i === 0 ? '' : `Cor ${i}`,
    precoCentavos: 3990 + i,
    estoque,
  })),
});

describe('buscar_produtos', () => {
  const eventos = { registrar: vi.fn().mockResolvedValue(undefined) };
  beforeEach(() => eventos.registrar.mockClear());

  it('no máximo 3 produtos, nunca variação esgotada, preço formatado', async () => {
    const f = criarBuscarProdutos(
      new CatalogoFixo([
        p('a', 0, 2),
        p('b', 0),
        p('c', null),
        p('d', 1),
        p('e', 5),
      ]),
      eventos,
    );

    const { produtos } = JSON.parse(
      await f.executar({ busca: 'qualquer' }, { conversaId: 'c1' }),
    );

    expect(produtos).toHaveLength(MAX_OPCOES);
    expect(produtos.map((x: { id: string }) => x.id)).toEqual(['a', 'c', 'd']);
    expect(produtos[0].variacoes).toEqual([
      { id: 'a-1', nome: 'Cor 1', preco: 'R$ 39,91' },
    ]);
    // Produto de uma variação só: sem lista e sem "única" (a Vic não cita).
    expect(produtos[1]).toEqual({
      id: 'c',
      nome: 'Produto c',
      variacao_id: 'c-0',
      preco: 'R$ 39,90',
    });
    expect(JSON.stringify(produtos)).not.toContain('única');
    expect(JSON.stringify(produtos)).not.toMatch(/estoque|precoCentavos|3990/);
  });

  it('grava o evento opcoes_mostradas com os ids', async () => {
    const f = criarBuscarProdutos(new CatalogoFixo([p('a', 1)]), eventos);

    await f.executar({ busca: 'x y' }, { conversaId: 'c1' });

    expect(eventos.registrar).toHaveBeenCalledWith({
      conversaId: 'c1',
      tipo: 'opcoes_mostradas',
      dados: { produtos: ['a'] },
    });
  });

  it('sem resultado: "nenhum produto para <termo>" e até 3 alternativas próximas (vêm da busca)', async () => {
    const f = criarBuscarProdutos(
      new CatalogoFixo(
        [p('a', 0)],
        [p('x', 9), p('y', null), p('w', 2), p('k', 1)],
      ),
      eventos,
    );

    const r = JSON.parse(
      await f.executar({ busca: 'anime' }, { conversaId: 'c1' }),
    );

    expect(r.produtos).toEqual([]);
    expect(r.aviso).toBe('nenhum produto para "anime"');
    expect(r.alternativas.map((x: { id: string }) => x.id)).toEqual([
      'x',
      'y',
      'w',
    ]);
    // Só id, nome e preço: a lista cabe numa mensagem de 280 caracteres.
    expect(r.alternativas[0]).toEqual({
      id: 'x',
      nome: expect.any(String),
      preco: 'R$ 39,90',
    });
    expect(r.instrucao).toContain('até 280 caracteres');
    expect(r.instrucao).toContain('ofereça estas alternativas');
    expect(eventos.registrar).toHaveBeenCalledWith({
      conversaId: 'c1',
      tipo: 'opcoes_mostradas',
      dados: { produtos: ['x', 'y', 'w'], alternativas: true },
    });
  });

  it('nada próximo: sem lista; pergunta o tema com cortesia, sem equipe e sem evento', async () => {
    const f = criarBuscarProdutos(new CatalogoFixo([], []), eventos);

    const r = JSON.parse(
      await f.executar({ busca: 'anime' }, { conversaId: 'c1' }),
    );

    expect(r.alternativas).toEqual([]);
    expect(r.instrucao).toContain('Não liste produto nenhum');
    expect(r.instrucao).toContain(
      'Poderia nos contar qual tema ou tipo de peça você curte?',
    );
    expect(r.instrucao).toContain('Não chame a equipe');
    expect(eventos.registrar).not.toHaveBeenCalled();
  });

  it('busca vazia é erro', async () => {
    const f = criarBuscarProdutos(new CatalogoFixo([]), eventos);
    await expect(f.executar({ busca: ' ' })).rejects.toBeInstanceOf(
      ErroFerramenta,
    );
  });

  it('promoção aparece como "de R$ X por R$ Y"; sem promoção, só o preço', async () => {
    const promo: Produto = {
      id: 'promo',
      nome: 'Promo',
      variacoes: [
        {
          id: 'p1',
          nome: 'Azul',
          precoCentavos: 2990,
          precoOriginalCentavos: 3990,
          estoque: 3,
        },
        {
          id: 'p2',
          nome: 'Rosa',
          precoCentavos: 3990,
          precoOriginalCentavos: 3990,
          estoque: 3,
        },
      ],
    };
    const f = criarBuscarProdutos(new CatalogoFixo([promo]), eventos);

    const { produtos } = JSON.parse(
      await f.executar({ busca: 'promo' }, { conversaId: 'c1' }),
    );

    expect(
      produtos[0].variacoes.map((v: { preco: string }) => v.preco),
    ).toEqual(['de R$ 39,90 por R$ 29,90', 'R$ 39,90']);
  });
});

describe('paraOpcoes: foto e link', () => {
  it('foto e link da página não vão para a IA', () => {
    const [comFoto, semFoto] = paraOpcoes([
      {
        id: 'a',
        nome: 'Com foto',
        foto: 'https://cdn.exemplo/a.png',
        link: 'https://loja.exemplo/produtos/a/',
        variacoes: [{ id: 'v', nome: '', precoCentavos: 1000, estoque: null }],
      },
      {
        id: 'b',
        nome: 'Sem foto',
        variacoes: [{ id: 'w', nome: '', precoCentavos: 1000, estoque: null }],
      },
    ]);
    // Foto e link da página não vão para a IA (sem bastidores na conversa).
    for (const x of [comFoto, semFoto]) {
      expect(x).not.toHaveProperty('foto');
      expect(x).not.toHaveProperty('link');
    }
  });
});

describe('paraAlternativas', () => {
  it('até 3, só nome e preço; "a partir de" quando os preços variam; cabe em 280', () => {
    const v = (id: string, preco: number, estoque: number | null = null) => ({
      id,
      nome: id,
      precoCentavos: preco,
      estoque,
    });
    const lista = paraAlternativas([
      {
        id: 'a',
        nome: 'Expositor para Artistas - Cores e Acessórios Customizáveis',
        variacoes: [v('a1', 38000), v('a2', 25000), v('a3', 1000, 0)],
      },
      {
        id: 'b',
        nome: 'Biscoito Kubica - Engrenagem',
        variacoes: [v('b1', 2490), v('b2', 2490)],
      },
      {
        id: 'c',
        nome: 'Clicker Personalizado com a Sua Arte ou Logo',
        variacoes: [v('c1', 8990), v('c2', 16990)],
      },
      { id: 'd', nome: 'Quarto', variacoes: [v('d1', 100)] },
    ]);
    expect(lista).toEqual([
      {
        id: 'a',
        nome: 'Expositor para Artistas - Cores e Acessórios Customizáveis',
        preco: 'a partir de R$ 250,00',
      },
      { id: 'b', nome: 'Biscoito Kubica - Engrenagem', preco: 'R$ 24,90' },
      {
        id: 'c',
        nome: 'Clicker Personalizado com a Sua Arte ou Logo',
        preco: 'a partir de R$ 89,90',
      },
    ]);
    const mensagem = [
      'Não achei boneco do Goku, mas tem estes em estoque:',
      ...lista.map((p) => `*${p.nome}*: ${p.preco}`),
      'Algum te interessa?',
    ].join('\n');
    expect(mensagem.length).toBeLessThanOrEqual(280);
  });
});
