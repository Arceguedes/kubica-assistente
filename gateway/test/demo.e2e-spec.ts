import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { FETCH } from './../src/whatsapp/graph-api.js';

// Valores falsos: process.env tem prioridade sobre o .env da raiz.
const CONVERSA = '0b6f1c9e-3a51-4f7e-9d0a-2f6c1b7e8a90';
const PEDIDO = '11111111-2222-4333-8444-555555555555';

describe('Página /demo (e2e, VIC simulada)', () => {
  let app: INestApplication<App>;
  /** VIC simulada (e Graph API, que a demo nunca deve chamar). */
  const fetcher = vi.fn((url: string) => {
    if (url.endsWith('/canais/demo/mensagem')) {
      return Promise.resolve(
        Response.json({
          texto: '*Resumo do pedido*\nTotal: R$ 29,90',
          botoes: [{ id: `gerar_link:${PEDIDO}`, titulo: 'Gerar link' }],
        }),
      );
    }
    if (url.endsWith('/canais/demo/botao')) {
      return Promise.resolve(
        Response.json({ texto: 'Pronto! Aqui está o link', botoes: [] }),
      );
    }
    return Promise.resolve(new Response('{}', { status: 500 }));
  });

  async function subir(env: Record<string, string> = {}) {
    process.env.CANAL_TOKEN = 'canal-e2e';
    process.env.VIC_URL = 'http://vic.teste';
    process.env.DEMO_TOKEN = '';
    Object.assign(process.env, env);
    const m = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(FETCH)
      .useValue(fetcher)
      .compile();
    app = m.createNestApplication({ rawBody: true, logger: false });
    await app.init();
  }

  // Sem devolver o mock: o vitest chamaria a função devolvida como limpeza.
  beforeEach(() => {
    fetcher.mockClear();
  });
  afterEach(async () => {
    await app.close();
  });

  it('GET /demo devolve a página (cabeçalho, Nova conversa, campo de texto)', async () => {
    await subir();
    const res = await request(app.getHttpServer()).get('/demo').expect(200);
    expect(res.headers['content-type']).toMatch(/^text\/html/);
    expect(res.text).toContain('<h1>VIC · Kubica</h1>');
    expect(res.text).toContain('Nova conversa');
    expect(res.text).toContain('digitando…');
    expect(res.text).toContain('<textarea');
  });

  it('mensagem vai à VIC no canal demo; botão "Gerar link" chama a mesma confirmação', async () => {
    await subir();
    const r1 = await request(app.getHttpServer())
      .post('/demo/mensagem')
      .send({ conversaId: CONVERSA, texto: 'oi, queria comprar um presente' })
      .expect(200);
    expect(r1.body.mensagens).toEqual([
      {
        texto: '*Resumo do pedido*\nTotal: R$ 29,90',
        botoes: [{ id: `gerar_link:${PEDIDO}`, titulo: 'Gerar link' }],
        em: expect.any(String),
      },
    ]);
    const [url, init] = fetcher.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe('http://vic.teste/canais/demo/mensagem');
    expect(init.headers).toMatchObject({ 'x-canal-token': 'canal-e2e' });
    expect(JSON.parse(init.body as string)).toEqual({
      contato: CONVERSA,
      mensagem: 'oi, queria comprar um presente',
    });

    const r2 = await request(app.getHttpServer())
      .post('/demo/mensagem')
      .send({ conversaId: CONVERSA, botaoId: `gerar_link:${PEDIDO}` })
      .expect(200);
    expect(r2.body.mensagens[0].texto).toBe('Pronto! Aqui está o link');
    const [url2, init2] = fetcher.mock.calls[1] as unknown as [
      string,
      RequestInit,
    ];
    expect(url2).toBe('http://vic.teste/canais/demo/botao');
    expect(JSON.parse(init2.body as string)).toEqual({
      contato: CONVERSA,
      botaoId: `gerar_link:${PEDIDO}`,
    });
    // Nada foi para a Graph API.
    expect(
      fetcher.mock.calls.some(([u]) => String(u).includes('graph.facebook')),
    ).toBe(false);
  });

  it('aviso da VIC (pago) cai na caixa da página e sai em /demo/novas', async () => {
    await subir();
    await request(app.getHttpServer())
      .post('/canais/demo/enviar')
      .set('x-canal-token', 'canal-e2e')
      .send({ contato: CONVERSA, texto: 'Pagamento recebido!' })
      .expect(200, { enviado: true });
    const r = await request(app.getHttpServer())
      .get('/demo/novas')
      .query({ conversaId: CONVERSA })
      .expect(200);
    expect(r.body.mensagens.map((m: { texto: string }) => m.texto)).toEqual([
      'Pagamento recebido!',
    ]);
  });

  it('conversaId inválido: 400', async () => {
    await subir();
    await request(app.getHttpServer())
      .post('/demo/mensagem')
      .send({ conversaId: 'abc', texto: 'oi' })
      .expect(400);
  });

  it('pelo túnel (cabeçalho de proxy) sem DEMO_TOKEN: 403', async () => {
    await subir();
    await request(app.getHttpServer())
      .get('/demo')
      .set('cf-connecting-ip', '200.1.2.3')
      .expect(403);
  });

  it('com DEMO_TOKEN: exige o token (na URL ou no cabeçalho)', async () => {
    await subir({ DEMO_TOKEN: 'demo-123' });
    await request(app.getHttpServer()).get('/demo').expect(403);
    await request(app.getHttpServer())
      .get('/demo')
      .query({ token: 'demo-123' })
      .set('cf-connecting-ip', '200.1.2.3')
      .expect(200);
    await request(app.getHttpServer())
      .get('/demo/novas')
      .query({ conversaId: CONVERSA })
      .set('x-demo-token', 'demo-123')
      .expect(200);
  });
});
