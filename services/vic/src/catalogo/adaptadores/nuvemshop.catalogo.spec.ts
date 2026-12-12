import {
  ErroNuvemshop,
  NuvemshopCatalogo,
  NUVEMSHOP_API,
} from './nuvemshop.catalogo.js';

function resposta(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const PRODUTO = {
  id: 1234,
  name: { pt: 'Chaveiro Pikachu', es: 'Llavero Pikachu' },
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
      promotional_price: null,
      stock_management: true,
      stock: 0,
      values: [{ pt: 'Glitter' }],
    },
    {
      id: 103,
      price: '30.00',
      promotional_price: null,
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
  const catalogo = new NuvemshopCatalogo({
    lojaId: '999',
    token: 'token-secreto',
    userAgent: 'Kubica VIC (teste)',
    fetch,
  });
  return { fetch, catalogo };
}

describe('NuvemshopCatalogo (fetch simulado)', () => {
  it('chama GET /products?q= com Authorization Bearer e User-Agent', async () => {
    const { fetch, catalogo } = montar(resposta([PRODUTO]));

    await catalogo.buscar('pikachu', 3);

    const [url, init] = fetch.mock.calls[0];
    expect(url as string).toBe(
      `${NUVEMSHOP_API}/999/products?q=pikachu&per_page=30`,
    );
    expect(init?.headers).toMatchObject({
      Authorization: 'Bearer token-secreto',
      'User-Agent': 'Kubica VIC (teste)',
    });
  });

  it('traduz produto: nome em pt, preço promocional em centavos, estoque infinito, sem price null', async () => {
    const { catalogo } = montar(resposta([PRODUTO]));

    const [p] = await catalogo.buscar('pikachu', 3);

    expect(p).toEqual({
      id: '1234',
      nome: 'Chaveiro Pikachu',
      variacoes: [
        { id: '101', nome: 'Amarelo', precoCentavos: 1990, estoque: 5 },
        { id: '102', nome: 'Glitter', precoCentavos: 2500, estoque: 0 },
        { id: '103', nome: 'Gigante / P', precoCentavos: 3000, estoque: null },
      ],
    });
  });

  it('ignora produto não publicado ou escondido e respeita o limite', async () => {
    const { catalogo } = montar(
      resposta([
        { ...PRODUTO, id: 1, published: false },
        { ...PRODUTO, id: 2, visibility: 'hidden' },
        { ...PRODUTO, id: 3 },
        { ...PRODUTO, id: 4 },
      ]),
    );

    const r = await catalogo.buscar('x', 1);

    expect(r.map((p) => p.id)).toEqual(['3']);
  });

  it('erro HTTP vira ErroNuvemshop sem o token na mensagem', async () => {
    const { catalogo } = montar(resposta({ error: 'x' }, 429));

    const erro = await catalogo.buscar('x', 3).catch((e: unknown) => e);

    expect(erro).toBeInstanceOf(ErroNuvemshop);
    expect((erro as ErroNuvemshop).status).toBe(429);
    expect(String((erro as Error).message)).not.toContain('token-secreto');
  });

  it('obter: 404 → undefined; id não numérico nem chama a API', async () => {
    const { fetch, catalogo } = montar(resposta({}, 404));
    expect(await catalogo.obter('1234')).toBeUndefined();
    expect(await catalogo.obter('abc')).toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
