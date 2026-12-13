import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { FETCH } from './../src/whatsapp/graph-api.js';

// Valores falsos: process.env tem prioridade sobre o .env da raiz.
const CANAL_TOKEN = 'canal-de-teste-789';

describe('Aviso da VIC pelo WhatsApp (e2e, Graph API simulada)', () => {
  let app: INestApplication<App>;
  const fetcher = vi.fn();

  async function subir(canalToken: string) {
    process.env.CANAL_TOKEN = canalToken;
    process.env.WHATSAPP_TOKEN = 'tok-teste';
    process.env.WHATSAPP_PHONE_NUMBER_ID = '123456789';
    process.env.WHATSAPP_API_VERSION = 'v23.0';
    const m = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(FETCH)
      .useValue(fetcher)
      .compile();
    app = m.createNestApplication({ rawBody: true, logger: false });
    await app.init();
  }

  beforeEach(() => {
    fetcher.mockReset();
    fetcher.mockResolvedValue(new Response('{}', { status: 200 }));
  });

  afterEach(async () => {
    await app.close();
  });

  it('com o token certo, manda o texto pela Graph API', async () => {
    await subir(CANAL_TOKEN);
    const res = await request(app.getHttpServer())
      .post('/canais/whatsapp/enviar')
      .set('x-canal-token', CANAL_TOKEN)
      .send({ contato: '5585999991234', texto: 'Pagamento recebido!' })
      .expect(200);

    expect(res.body).toEqual({ enviado: true });
    const [url, init] = fetcher.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://graph.facebook.com/v23.0/123456789/messages');
    expect(JSON.parse(init.body as string)).toEqual({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: '5585999991234',
      type: 'text',
      text: { preview_url: true, body: 'Pagamento recebido!' },
    });
  });

  it('token errado: 401 e nada enviado', async () => {
    await subir(CANAL_TOKEN);
    await request(app.getHttpServer())
      .post('/canais/whatsapp/enviar')
      .set('x-canal-token', 'errado')
      .send({ contato: '5585999991234', texto: 'oi' })
      .expect(401);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('wa_id inválido: 400', async () => {
    await subir(CANAL_TOKEN);
    await request(app.getHttpServer())
      .post('/canais/whatsapp/enviar')
      .set('x-canal-token', CANAL_TOKEN)
      .send({ contato: '+55 85 9999', texto: 'oi' })
      .expect(400);
  });

  it('sem CANAL_TOKEN no gateway: rota desligada (503)', async () => {
    await subir('');
    await request(app.getHttpServer())
      .post('/canais/whatsapp/enviar')
      .send({ contato: '5585999991234', texto: 'oi' })
      .expect(503);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
