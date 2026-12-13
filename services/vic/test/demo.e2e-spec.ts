import { spawn, execSync, type ChildProcess } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import type pg from 'pg';
import { AppModule } from './../src/app.module.js';
import { PG_POOL } from './../src/database/database.module.js';
import {
  FalsoModelo,
  textoSimples,
} from './../src/ia/adaptadores/falso.modelo.js';
import {
  ModeloLinguagem,
  type Evento,
  type PedidoConversa,
} from './../src/ia/modelo-linguagem.js';
import { MODELO_RAPIDO } from './../src/ia/ia.module.js';
import { Embeddings } from './../src/catalogo/embeddings/embeddings.js';
import { AVISO_LGPD } from './../src/frases.js';

/** Sempre a mesma resposta, sem crédito. */
class ModeloDeTeste extends ModeloLinguagem {
  conversar(pedido: PedidoConversa): AsyncIterable<Evento> {
    return new FalsoModelo([
      textoSimples('Que legal! Para quem é o presente?'),
    ]).conversar(pedido);
  }
}

const GATEWAY = join(import.meta.dirname, '..', '..', '..', 'gateway');
const CANAL_TOKEN = 'canal-demo-e2e';
const APP_SECRET = 'segredo-demo-e2e';
const MENSAGEM = 'oi, queria comprar um presente';

function portaLivre(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const porta = (s.address() as { port: number }).port;
      s.close(() => resolve(porta));
    });
  });
}

async function esperar<T>(
  tentar: () => Promise<T | undefined>,
  oQue: string,
  ms = 20_000,
): Promise<T> {
  const fim = Date.now() + ms;
  for (;;) {
    const r = await tentar().catch(() => undefined);
    if (r !== undefined) return r;
    if (Date.now() > fim) throw new Error(`tempo esgotado: ${oQue}`);
    await new Promise((ok) => setTimeout(ok, 150));
  }
}

// Precisa do Postgres do compose no ar. Sobe a VIC aqui (IA falsa) e o
// gateway compilado como outro processo, como na demo de verdade.
describe('Demo x WhatsApp (e2e, gateway + VIC)', () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let gateway: ChildProcess | undefined;
  let urlGateway: string;
  const demoId = randomUUID();
  const waId = `5500${Date.now()}`.slice(0, 15);

  beforeAll(async () => {
    execSync('npm run build', { cwd: GATEWAY, stdio: 'ignore' });

    process.env.IA_PROVEDOR = 'falso';
    process.env.CATALOGO_PROVEDOR = 'arquivo';
    process.env.PAGAMENTO_PROVEDOR = 'falso';
    process.env.CANAL_TOKEN = CANAL_TOKEN;
    const m = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ModeloLinguagem)
      .useValue(new ModeloDeTeste())
      .overrideProvider(Embeddings)
      .useValue({
        modelo: 'falso-demo-e2e',
        documentos: (t: string[]) => Promise.resolve(t.map(() => [1, 0, 0])),
        consulta: () => Promise.resolve([1, 0, 0]),
      })
      .overrideProvider(MODELO_RAPIDO)
      .useValue({
        async *conversar() {
          yield* textoSimples('fora da lista');
        },
      })
      .compile();
    app = m.createNestApplication({ logger: false });
    await app.listen(0, '127.0.0.1');
    const portaVic = (app.getHttpServer().address() as { port: number }).port;
    pool = app.get<pg.Pool>(PG_POOL);
    const pasta = join(import.meta.dirname, '..', 'migrations');
    for (const arquivo of readdirSync(pasta).sort()) {
      await pool.query(readFileSync(join(pasta, arquivo), 'utf8'));
    }

    const portaGateway = await portaLivre();
    urlGateway = `http://127.0.0.1:${portaGateway}`;
    gateway = spawn(process.execPath, ['dist/main.js'], {
      cwd: GATEWAY,
      stdio: 'ignore',
      env: {
        ...process.env,
        PORT: String(portaGateway),
        VIC_URL: `http://127.0.0.1:${portaVic}`,
        CANAL_TOKEN,
        WHATSAPP_APP_SECRET: APP_SECRET,
        // Nada sai para a Meta: sem token, a Graph API não é chamada.
        WHATSAPP_TOKEN: '',
        META_TOKEN: '',
        WHATSAPP_PHONE_NUMBER_ID: '',
        META_PHONE_NUMBER_ID: '',
        DEMO_TOKEN: '',
      },
    });
    await esperar(
      async () => ((await fetch(urlGateway)).ok ? true : undefined),
      'gateway no ar',
    );
  }, 120_000);

  afterAll(async () => {
    gateway?.kill();
    if (pool) {
      await pool.query(
        `DELETE FROM produto_embeddings WHERE modelo = 'falso-demo-e2e'`,
      );
      await pool.query(
        `DELETE FROM conversas WHERE (canal = 'demo' AND contato = $1)
                                  OR (canal = 'whatsapp' AND contato = $2)`,
        [demoId, waId],
      );
    }
    await app?.close();
  });

  /** Eventos da conversa do contato, sem o que muda de uma para outra (id, hora, duração). */
  async function eventosDo(canal: string, contato: string) {
    const { rows } = await pool.query<{
      tipo: string;
      agente: string;
      dados: unknown;
    }>(
      `SELECT e.tipo, e.agente, e.dados FROM eventos e
         JOIN conversas c ON c.id = e.conversa_id
        WHERE c.canal = $1 AND c.contato = $2 ORDER BY e.id`,
      [canal, contato],
    );
    return rows;
  }

  it('"oi, queria comprar um presente" pela /demo grava os mesmos eventos que pelo WhatsApp', async () => {
    // Pela página /demo (mesma chamada que o navegador faz).
    const r = await fetch(`${urlGateway}/demo/mensagem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ conversaId: demoId, texto: MENSAGEM }),
    });
    expect(r.status).toBe(200);
    const { mensagens } = (await r.json()) as {
      mensagens: { texto: string; botoes: unknown[] }[];
    };
    expect(mensagens).toHaveLength(1);
    expect(mensagens[0].texto).toBe(
      `${AVISO_LGPD}\n\nQue legal! Para quem é o presente?`,
    );

    // Pelo webhook do WhatsApp, assinado como a Meta assina.
    const corpo = JSON.stringify({
      object: 'whatsapp_business_account',
      entry: [
        {
          id: '0',
          changes: [
            {
              field: 'messages',
              value: {
                messaging_product: 'whatsapp',
                messages: [
                  {
                    from: waId,
                    id: `wamid.${randomUUID()}`,
                    timestamp: '1700000000',
                    type: 'text',
                    text: { body: MENSAGEM },
                  },
                ],
              },
            },
          ],
        },
      ],
    });
    const w = await fetch(`${urlGateway}/webhook/whatsapp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Hub-Signature-256':
          'sha256=' +
          createHmac('sha256', APP_SECRET).update(corpo).digest('hex'),
      },
      body: corpo,
    });
    expect(w.status).toBe(200);
    // O webhook responde 200 na hora e atende depois: espera a resposta.
    await esperar(async () => {
      const ev = await eventosDo('whatsapp', waId);
      return ev.some((e) => e.tipo === 'resposta_enviada') ? true : undefined;
    }, 'resposta do WhatsApp');

    const demo = await eventosDo('demo', demoId);
    const whats = await eventosDo('whatsapp', waId);
    expect(demo.map((e) => e.tipo)).toEqual([
      'mensagem_recebida',
      'intencao',
      'resposta_enviada',
    ]);
    expect(demo).toEqual(whats);
    expect(demo[1]).toMatchObject({
      agente: 'vic',
      dados: { intencao: 'compra' },
    });

    // Mesmas mensagens gravadas nas duas conversas.
    const { rows } = await pool.query<{ canal: string; textos: string[] }>(
      `SELECT c.canal, array_agg(m.texto ORDER BY m.id) AS textos
         FROM conversas c JOIN mensagens m ON m.conversa_id = c.id
        WHERE (c.canal = 'demo' AND c.contato = $1)
           OR (c.canal = 'whatsapp' AND c.contato = $2)
        GROUP BY c.canal ORDER BY c.canal`,
      [demoId, waId],
    );
    expect(rows.map((x) => x.canal)).toEqual(['demo', 'whatsapp']);
    expect(rows[0].textos).toEqual(rows[1].textos);
  });
});
