import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { FETCH } from './../src/whatsapp/graph-api.js';

// Valores falsos: process.env tem prioridade sobre o .env da raiz.
const PEDIDO = '11111111-2222-4333-8444-555555555555';
const PAGAMENTO = '99999999-8888-4777-8666-555555555555';
const CONVERSA = '0b6f1c9e-3a51-4f7e-9d0a-2f6c1b7e8a90';

describe('Página "Pagar (teste)" (e2e, VIC simulada)', () => {
  let app: INestApplication<App>;
  let estado = 'aguardando';
  /** VIC simulada. */
  const fetcher = vi.fn((url: string) => {
    if (url.endsWith(`/pagamentos/teste/${PEDIDO}`)) {
      return Promise.resolve(
        Response.json({
          pagamentoId: PAGAMENTO,
          estado,
          itens: [
            {
              descricao:
                '1x Clicker Barra de Chocolate (Quantidade de botões: 2)',
              valor: 'R$ 29,90',
            },
          ],
          subtotal: 'R$ 29,90',
          frete: 'a combinar',
          total: 'R$ 29,90',
        }),
      );
    }
    if (url.endsWith(`/pagamentos/${PAGAMENTO}/simular-pago`)) {
      estado = 'confirmado';
      return Promise.resolve(Response.json({ estado }));
    }
    return Promise.resolve(new Response('{}', { status: 404 }));
  });

  async function subir(env: Record<string, string> = {}) {
    process.env.VIC_URL = 'http://vic.teste';
    process.env.CANAL_TOKEN = '';
    process.env.PAGAMENTO_PROVEDOR = 'falso';
    Object.assign(process.env, env);
    const m = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(FETCH)
      .useValue(fetcher)
      .compile();
    app = m.createNestApplication({ rawBody: true, logger: false });
    await app.init();
  }

  beforeEach(() => {
    fetcher.mockClear();
    estado = 'aguardando';
  });
  afterEach(async () => {
    await app.close();
  });

  const chamadas = () => fetcher.mock.calls.map(([u]) => String(u));

  it('GET mostra que é simulado, os itens, o total e o botão Pagar', async () => {
    await subir();
    const res = await request(app.getHttpServer())
      .get(`/pagar/${PEDIDO}`)
      .expect(200);
    expect(res.headers['content-type']).toMatch(/^text\/html/);
    expect(res.text).toContain('<h1>Pagar (teste)</h1>');
    expect(res.text).toContain('Pagamento simulado.');
    expect(res.text).toContain('Nenhum dinheiro é cobrado');
    expect(res.text).toContain('1x Clicker Barra de Chocolate');
    expect(res.text).toContain('R$ 29,90');
    expect(res.text).toMatch(
      /<button id="pagar" type="button">Pagar<\/button>/,
    );
  });

  it('POST (botão Pagar) chama a mesma rota de simular-pago da VIC', async () => {
    await subir();
    await request(app.getHttpServer())
      .post(`/pagar/${PEDIDO}`)
      .expect(200, { estado: 'confirmado' });
    expect(chamadas()).toEqual([
      `http://vic.teste/pagamentos/teste/${PEDIDO}`,
      `http://vic.teste/pagamentos/${PAGAMENTO}/simular-pago`,
    ]);
    const [, init] = fetcher.mock.calls[1] as unknown as [string, RequestInit];
    expect(init.method).toBe('POST');
  });

  it('já pago: a página mostra "Pago" e o POST não paga de novo', async () => {
    await subir();
    estado = 'confirmado';
    const res = await request(app.getHttpServer())
      .get(`/pagar/${PEDIDO}`)
      .expect(200);
    expect(res.text).toContain('Este pedido já foi pago.');
    await request(app.getHttpServer())
      .post(`/pagar/${PEDIDO}`)
      .expect(200, { estado: 'confirmado' });
    expect(chamadas().some((u) => u.includes('simular-pago'))).toBe(false);
  });

  it('link que a VIC não conhece: página de não encontrado (404)', async () => {
    await subir();
    const res = await request(app.getHttpServer())
      .get('/pagar/22222222-3333-4444-8555-666666666666')
      .expect(404);
    expect(res.text).toContain('Link não encontrado');
  });

  it('com PAGAMENTO_PROVEDOR=nuvemshop-rascunho, a página não existe', async () => {
    await subir({ PAGAMENTO_PROVEDOR: 'nuvemshop-rascunho' });
    await request(app.getHttpServer()).get(`/pagar/${PEDIDO}`).expect(404);
    await request(app.getHttpServer()).post(`/pagar/${PEDIDO}`).expect(404);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('aviso de pago da demo sem CANAL_TOKEN: aceito nesta máquina, recusado pelo túnel', async () => {
    await subir();
    await request(app.getHttpServer())
      .post('/canais/demo/enviar')
      .send({ contato: CONVERSA, texto: 'Pagamento recebido!' })
      .expect(200, { enviado: true });
    await request(app.getHttpServer())
      .post('/canais/demo/enviar')
      .set('cf-connecting-ip', '200.1.2.3')
      .send({ contato: CONVERSA, texto: 'Pagamento recebido!' })
      .expect(503);
    await request(app.getHttpServer())
      .post('/canais/whatsapp/enviar')
      .send({ contato: '5585999991234', texto: 'oi' })
      .expect(503);
    const r = await request(app.getHttpServer())
      .get('/demo/novas')
      .query({ conversaId: CONVERSA })
      .expect(200);
    expect(r.body.mensagens).toHaveLength(1);
  });
});
