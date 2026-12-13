import { BuscaCatalogo } from '../busca/busca-catalogo.js';
import { textoDoProduto } from '../busca/palavra.js';
import {
  CACHE_MS,
  nomeDaVariacao,
  ErroNuvemshop,
  NuvemshopCatalogo,
  NUVEMSHOP_API,
  POR_PAGINA,
} from './nuvemshop.catalogo.js';

function resposta(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), { status });
}

const PRODUTO = {
  id: 1234,
  name: { pt: 'Chaveiro Pikachu', es: 'Llavero Pikachu' },
  description: { pt: '<p>Chaveiro &amp; amigo,<br>5&nbsp;cm</p>' },
  tags: 'pokemon, anime ,presente',
  categories: [{ name: { pt: 'Chaveiros' } }, { name: { pt: 'Geek' } }],
  published: true,
  visibility: 'visible',
  variants: [
    {
      id: 101,
      price: '25.00',
      promotional_price: '19.90',
      stock_management: true,
      stock: 5,
      values: [{ pt: 'Amarelo' }],
    },
    {
      id: 102,
      price: '25.00',
      promotional_price: '0.00',
      stock_management: true,
      stock: 0,
      values: [{ pt: 'Glitter' }],
    },
    {
      id: 103,
      price: '30.00',
      promotional_price: '35.00',
      stock_management: false,
      stock: null,
      values: [{ pt: 'Gigante' }, { pt: 'P' }],
    },
    {
      id: 104,
      price: null,
      promotional_price: null,
      stock_management: true,
      stock: 3,
      values: [{ pt: 'Sob consulta' }],
    },
  ],
};

function montar(...respostas: Response[]) {
  const fetch = vi.fn<typeof globalThis.fetch>();
  for (const r of respostas) fetch.mockResolvedValueOnce(r);
  let agora = 1_000;
  const catalogo = new NuvemshopCatalogo(
    {
      lojaId: '999',
      token: 'token-secreto',
      userAgent: 'Kubica VIC (teste)',
      fetch,
    },
    () => agora,
  );
  return { fetch, catalogo, avancar: (ms: number) => (agora += ms) };
}

describe('NuvemshopCatalogo (fetch simulado)', () => {
  it('lista os publicados com Bearer e User-Agent, página por página', async () => {
    const pagina1 = Array.from({ length: POR_PAGINA }, (_, i) => ({
      ...PRODUTO,
      id: i + 1,
    }));
    const { fetch, catalogo } = montar(
      resposta(pagina1),
      resposta([{ ...PRODUTO, id: 9999 }]),
    );

    const todos = await catalogo.listar();

    expect(todos).toHaveLength(POR_PAGINA + 1);
    expect(fetch).toHaveBeenCalledTimes(2);
    const [url, init] = fetch.mock.calls[1];
    expect(url).toBe(
      `${NUVEMSHOP_API}/999/products?published=true&per_page=200&page=2`,
    );
    expect(init?.headers).toMatchObject({
      Authorization: 'Bearer token-secreto',
      'User-Agent': 'Kubica VIC (teste)',
    });
  });

  it('404 depois da última página encerra a lista', async () => {
    const pagina1 = Array.from({ length: POR_PAGINA }, (_, i) => ({
      ...PRODUTO,
      id: i + 1,
    }));
    const { catalogo } = montar(
      resposta(pagina1),
      resposta({ description: 'Last page is 1' }, 404),
    );
    expect(await catalogo.listar()).toHaveLength(POR_PAGINA);
  });

  it('traduz: nome pt, descrição sem HTML, tags, categorias, promoção, estoque', async () => {
    const { catalogo } = montar(resposta([PRODUTO]));

    const [p] = await catalogo.listar();

    expect(p).toEqual({
      id: '1234',
      nome: 'Chaveiro Pikachu',
      descricao: 'Chaveiro & amigo, 5 cm',
      tags: ['pokemon', 'anime', 'presente'],
      categorias: ['Chaveiros', 'Geek'],
      variacoes: [
        {
          id: '101',
          nome: 'Amarelo',
          precoCentavos: 1990,
          precoOriginalCentavos: 2500,
          estoque: 5,
        },
        { id: '102', nome: 'Glitter', precoCentavos: 2500, estoque: 0 },
        { id: '103', nome: 'Gigante / P', precoCentavos: 3000, estoque: null },
      ],
    });
  });

  it('1ª foto (menor position, só https) e link da página (canonical_url)', async () => {
    const { catalogo } = montar(
      resposta([
        {
          ...PRODUTO,
          images: [
            { src: 'https://cdn.exemplo/2.png', position: 2 },
            { src: 'http://cdn.exemplo/0.png', position: 0 },
            { src: 'https://cdn.exemplo/1.png', position: 1 },
          ],
          canonical_url: 'https://loja.exemplo/produtos/pikachu/',
        },
      ]),
    );
    const [p] = await catalogo.listar();
    expect(p.foto).toBe('https://cdn.exemplo/1.png');
    expect(p.link).toBe('https://loja.exemplo/produtos/pikachu/');
  });

  it('tags da loja: todas entram (3 produtos reais) e vão para o texto do embedding', async () => {
    const reais = [
      {
        id: 353249019,
        name: { pt: 'Cookie Napolitano 2.0' },
        tags: 'biscoito,biscoito gatinho,clicker,clique,comida,cookie,desenho,doce,fidget,geek,presente,sensorial,steven universe,steven universo',
      },
      {
        id: 353319517,
        name: { pt: 'Biscoito Kubica - Engrenagem' },
        tags: 'biscoito,biscoito oreo,comida,engrenagem,fidget,giro,morango,oreo,presente,sensorial',
      },
      {
        id: 347131933,
        name: { pt: 'Pocket Land' },
        tags: 'asmr,autismo,autismo adolescente,autismo adulto,autorregulacao,brinquedo sensorial,cubo,fidget toy,fidgets,games,geek,minecraft,nerd,objeto sensorial,presente,sensorial,tdah',
      },
    ].map((r) => ({ ...PRODUTO, ...r }));
    const { catalogo } = montar(resposta(reais));
    const lidos = await catalogo.listar();
    expect(lidos.map((p) => [p.nome, p.tags])).toEqual([
      [
        'Cookie Napolitano 2.0',
        [
          'biscoito',
          'biscoito gatinho',
          'clicker',
          'clique',
          'comida',
          'cookie',
          'desenho',
          'doce',
          'fidget',
          'geek',
          'presente',
          'sensorial',
          'steven universe',
          'steven universo',
        ],
      ],
      [
        'Biscoito Kubica - Engrenagem',
        [
          'biscoito',
          'biscoito oreo',
          'comida',
          'engrenagem',
          'fidget',
          'giro',
          'morango',
          'oreo',
          'presente',
          'sensorial',
        ],
      ],
      [
        'Pocket Land',
        [
          'asmr',
          'autismo',
          'autismo adolescente',
          'autismo adulto',
          'autorregulacao',
          'brinquedo sensorial',
          'cubo',
          'fidget toy',
          'fidgets',
          'games',
          'geek',
          'minecraft',
          'nerd',
          'objeto sensorial',
          'presente',
          'sensorial',
          'tdah',
        ],
      ],
    ]);
    for (const p of lidos) {
      const texto = textoDoProduto(p);
      for (const tag of p.tags) expect(texto).toContain(tag);
    }
  });

  it('tag nova na loja vale na busca sozinha depois do cache (5 min), sem mudar código', async () => {
    let agora = 0;
    const fetch = vi.fn<typeof globalThis.fetch>();
    fetch
      .mockResolvedValueOnce(resposta([{ ...PRODUTO, tags: 'pokemon' }]))
      .mockResolvedValueOnce(
        resposta([{ ...PRODUTO, tags: 'pokemon,brilha no escuro' }]),
      );
    const catalogo = new NuvemshopCatalogo(
      { lojaId: '1', token: 't', userAgent: 'ua', fetch },
      () => agora,
    );
    const busca = new BuscaCatalogo(catalogo);
    expect((await busca.buscar('brilha no escuro', 9)).produtos).toHaveLength(
      0,
    );
    agora += CACHE_MS;
    expect(
      (await busca.buscar('brilha no escuro', 9)).produtos.map((p) => p.id),
    ).toEqual(['1234']);
  });

  it('ignora escondido e sem variação com preço', async () => {
    const { catalogo } = montar(
      resposta([
        { ...PRODUTO, id: 1, published: false },
        { ...PRODUTO, id: 2, visibility: 'hidden' },
        { ...PRODUTO, id: 3, variants: [PRODUTO.variants[3]] },
        { ...PRODUTO, id: 4 },
      ]),
    );
    expect((await catalogo.listar()).map((p) => p.id)).toEqual(['4']);
  });

  it('cache de 5 minutos; erro não fica no cache', async () => {
    const { fetch, catalogo, avancar } = montar(
      resposta({ error: 'x' }, 500),
      resposta([PRODUTO]),
      resposta([PRODUTO, { ...PRODUTO, id: 2 }]),
    );

    await expect(catalogo.listar()).rejects.toBeInstanceOf(ErroNuvemshop);
    expect(await catalogo.listar()).toHaveLength(1);
    avancar(CACHE_MS - 1);
    expect(await catalogo.listar()).toHaveLength(1);
    avancar(1);
    expect(await catalogo.listar()).toHaveLength(2);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('erro HTTP sem o token na mensagem', async () => {
    const { catalogo } = montar(resposta({ error: 'x' }, 429));
    const erro = (await catalogo
      .listar()
      .catch((e: unknown) => e)) as ErroNuvemshop;
    expect(erro.status).toBe(429);
    expect(erro.message).not.toContain('token-secreto');
  });

  it('obter: 404 → undefined; id não numérico nem chama a API', async () => {
    const { fetch, catalogo } = montar(resposta({}, 404));
    expect(await catalogo.obter('1234')).toBeUndefined();
    expect(await catalogo.obter('abc')).toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('estoque: null = sem limite (com ou sem controle); 0 = esgotado, inclusive pré-venda', async () => {
    const { catalogo } = montar(
      resposta([
        {
          ...PRODUTO,
          tags: 'pré-venda',
          variants: [
            {
              ...PRODUTO.variants[0],
              id: 1,
              stock_management: true,
              stock: null,
            },
            {
              ...PRODUTO.variants[0],
              id: 2,
              stock_management: false,
              stock: 7,
            },
            { ...PRODUTO.variants[0], id: 3, stock_management: true, stock: 0 },
          ],
        },
      ]),
    );
    const [p] = await catalogo.listar();
    expect(p.variacoes.map((v) => [v.id, v.estoque])).toEqual([
      ['1', null],
      ['2', null],
      ['3', 0],
    ]);
  });

  it('variação com o nome do atributo: "Quantidade de botões: 2", "Cor: Preto / Tamanho: P"', async () => {
    const { catalogo } = montar(
      resposta([
        {
          ...PRODUTO,
          attributes: [{ pt: 'Quantidade de botões' }],
          variants: [{ ...PRODUTO.variants[0], values: [{ pt: '2' }] }],
        },
        {
          ...PRODUTO,
          id: 2,
          attributes: [{ pt: 'Cor' }, { es: 'Tamaño', pt: 'Tamanho' }],
          variants: [
            { ...PRODUTO.variants[0], values: [{ pt: 'Preto' }, { pt: 'P' }] },
          ],
        },
      ]),
    );
    const nomes = (await catalogo.listar()).map((p) => p.variacoes[0].nome);
    expect(nomes).toEqual([
      'Quantidade de botões: 2',
      'Cor: Preto / Tamanho: P',
    ]);
  });

  it('nomeDaVariacao: sem atributo fica só o valor; valor vazio some', () => {
    expect(nomeDaVariacao([], ['Azul'])).toBe('Azul');
    expect(nomeDaVariacao(['Cor', 'Tamanho'], ['Azul', ''])).toBe('Cor: Azul');
    expect(nomeDaVariacao(['Cor'], [])).toBe('');
  });
});
