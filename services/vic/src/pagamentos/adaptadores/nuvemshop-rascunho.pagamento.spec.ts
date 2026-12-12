import type { Pedido } from '../../pedidos/pedidos.repository.js';
import { NUVEMSHOP_API } from '../../nuvemshop/cliente-nuvemshop.js';
import {
  corpoRascunho,
  decimal,
  NuvemshopRascunhoPagamento,
} from './nuvemshop-rascunho.pagamento.js';

const PEDIDO: Pedido = {
  id: '11111111-2222-3333-4444-555555555555',
  conversaId: 'c1',
  agente: 'vic',
  estado: 'resumo',
  uf: 'CE',
  contato: { nome: 'Ana', sobrenome: 'Souza', email: 'ana@exemplo.com' },
  subtotalCentavos: 3980,
  freteCentavos: 1590,
  freteACombinar: false,
  totalCentavos: 5570,
  itens: [
    {
      refProduto: '1234',
      refVariacao: '101',
      nome: 'Chaveiro Pikachu',
      variacao: 'Amarelo',
      quantidade: 2,
      precoUnitCentavos: 1990,
    },
  ],
};

function resposta(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), { status });
}

function montar(...respostas: Response[]) {
  const fetch = vi.fn<typeof globalThis.fetch>();
  for (const r of respostas) fetch.mockResolvedValueOnce(r);
  const pagamento = new NuvemshopRascunhoPagamento({
    lojaId: '999',
    token: 'token-secreto',
    userAgent: 'Kubica VIC (teste)',
    fetch,
  });
  return { fetch, pagamento };
}

describe('NuvemshopRascunhoPagamento (fetch simulado)', () => {
  it('POST /draft_orders com os campos exigidos, sem telefone, frete em texto', async () => {
    const { fetch, pagamento } = montar(
      resposta({ id: 39138283, checkout_url: 'https://loja/checkout/x' }, 201),
    );

    const link = await pagamento.gerarLink(PEDIDO);

    expect(link).toEqual({
      referencia: '39138283',
      url: 'https://loja/checkout/x',
    });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe(`${NUVEMSHOP_API}/999/draft_orders`);
    expect(init?.method).toBe('POST');
    expect(init?.headers).toMatchObject({
      Authorization: 'Bearer token-secreto',
      'User-Agent': 'Kubica VIC (teste)',
    });
    expect(JSON.parse(init?.body as string)).toEqual({
      contact_name: 'Ana',
      contact_lastname: 'Souza',
      contact_email: 'ana@exemplo.com',
      payment_status: 'unpaid',
      products: [{ variant_id: 101, quantity: 2 }],
      shipping: { cost: '15.90' },
    });
  });

  it('frete a combinar vai com cost "0.00"', () => {
    expect(
      corpoRascunho({ ...PEDIDO, freteCentavos: 0, freteACombinar: true })
        .shipping,
    ).toEqual({ cost: '0.00' });
  });

  it('variação que não é da Nuvemshop: erro claro', () => {
    expect(() =>
      corpoRascunho({
        ...PEDIDO,
        itens: [{ ...PEDIDO.itens[0], refVariacao: 'fidget-cubo-azul' }],
      }),
    ).toThrow('CATALOGO_PROVEDOR=nuvemshop');
  });

  it('confirmar chama POST /draft_orders/{id}/confirm', async () => {
    const { fetch, pagamento } = montar(resposta({ id: 1 }));

    await pagamento.confirmar('39138283');

    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe(`${NUVEMSHOP_API}/999/draft_orders/39138283/confirm`);
    expect(init?.method).toBe('POST');
  });

  it('erro HTTP sem token nem e-mail na mensagem', async () => {
    const { pagamento } = montar(resposta({ error: 'x' }, 422));
    const erro = (await pagamento
      .gerarLink(PEDIDO)
      .catch((e: unknown) => e)) as Error;
    expect(erro.message).toContain('422');
    expect(erro.message).not.toMatch(/token-secreto|ana@exemplo/);
  });

  it.each([
    [0, '0.00'],
    [5, '0.05'],
    [1590, '15.90'],
    [123456, '1234.56'],
  ])('decimal(%i) = %s', (c, t) => expect(decimal(c)).toBe(t));
});
