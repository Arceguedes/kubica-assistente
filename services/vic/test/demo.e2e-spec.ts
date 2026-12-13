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
  chamada,
  FalsoModelo,
  textoSimples,
  type Rodada,
} from './../src/ia/adaptadores/falso.modelo.js';
import {
  ModeloLinguagem,
  type Evento,
  type PedidoConversa,
} from './../src/ia/modelo-linguagem.js';
import { MODELO_RAPIDO } from './../src/ia/ia.module.js';
import { Embeddings } from './../src/catalogo/embeddings/embeddings.js';
import { APRESENTACAO } from './../src/frases.js';

/** Sem crédito: cada teste diz o roteiro; o padrão é uma pergunta fixa. */
class ModeloDeTeste extends ModeloLinguagem {
  private rodadas: Rodada[] | undefined;
  private atual: FalsoModelo | undefined;
  roteiro(...rodadas: Rodada[]) {
    this.rodadas = rodadas;
    this.atual = undefined;
  }
  conversar(pedido: PedidoConversa): AsyncIterable<Evento> {
    if (!this.rodadas) {
      return new FalsoModelo([
        textoSimples('Que legal! Para quem é o presente?'),
      ]).conversar(pedido);
    }
    this.atual ??= new FalsoModelo(this.rodadas);
    return this.atual.conversar(pedido);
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
  const modelo = new ModeloDeTeste();
  let urlGateway: string;
  let urlVic: string;
  const demoId = randomUUID();
  const demoCompra = randomUUID();
  const waId = `5500${Date.now()}`.slice(0, 15);

  beforeAll(async () => {
    execSync('npm run build', { cwd: GATEWAY, stdio: 'ignore' });

    process.env.IA_PROVEDOR = 'falso';
    process.env.CATALOGO_PROVEDOR = 'arquivo';
    process.env.PAGAMENTO_PROVEDOR = 'falso';
    process.env.CEP_PROVEDOR = 'falso';
    process.env.CANAL_TOKEN = CANAL_TOKEN;
    process.env.PAINEL_TOKEN = 'painel-demo-e2e';
    // O link do pagamento falso abre a página "Pagar (teste)" deste gateway.
    const portaGateway = await portaLivre();
    urlGateway = `http://127.0.0.1:${portaGateway}`;
    process.env.GATEWAY_URL = urlGateway;
    const m = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ModeloLinguagem)
      .useValue(modelo)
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
    urlVic = `http://127.0.0.1:${portaVic}`;
    pool = app.get<pg.Pool>(PG_POOL);
    const pasta = join(import.meta.dirname, '..', 'migrations');
    for (const arquivo of readdirSync(pasta).sort()) {
      await pool.query(readFileSync(join(pasta, arquivo), 'utf8'));
    }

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
        PAGAMENTO_PROVEDOR: 'falso',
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
      const demos = [demoId, demoCompra];
      await pool.query(
        `DELETE FROM pedidos WHERE conversa_id IN (
           SELECT id FROM conversas WHERE canal = 'demo' AND contato = ANY($1))`,
        [demos],
      );
      await pool.query(
        `DELETE FROM conversas WHERE (canal = 'demo' AND contato = ANY($1))
                                  OR (canal = 'whatsapp' AND contato = $2)`,
        [demos, waId],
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
      `${APRESENTACAO}\n\nQue legal! Para quem é o presente?`,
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

  it('ciclo da demo: Gerar link → página "Pagar (teste)" → aviso de pago na conversa e painel conta o pago', async () => {
    const painel = async () => {
      const r = await fetch(
        `${urlVic}/painel/dados?dias=7&token=painel-demo-e2e`,
      );
      expect(r.status).toBe(200);
      return ((await r.json()) as { pedidos: { pagos: number } }).pedidos.pagos;
    };
    const pagosAntes = await painel();
    const demo = async (corpo: object) => {
      const r = await fetch(`${urlGateway}/demo/mensagem`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversaId: demoCompra, ...corpo }),
      });
      expect(r.status).toBe(200);
      return (
        (await r.json()) as {
          mensagens: {
            texto: string;
            botoes: { id: string; titulo: string }[];
          }[];
        }
      ).mensagens;
    };

    modelo.roteiro(
      chamada('t0', 'registrar_dados_pedido', {
        nome: 'Ana',
        sobrenome: 'Teste',
        email: 'ana.teste@example.com',
        retirada: true,
      }),
      chamada('t1', 'preparar_pedido', {
        itens: [
          {
            produto_id: 'chaveiro-pikachu',
            variacao_id: 'chaveiro-pikachu-amarelo',
            quantidade: 1,
          },
        ],
      }),
      textoSimples('Confere o resumo, por favor.'),
    );
    const [resumo] = await demo({ texto: 'quero 1 chaveiro pikachu amarelo' });
    expect(resumo.texto).toContain('*Resumo do pedido*');
    expect(resumo.botoes).toEqual([
      { id: expect.stringMatching(/^gerar_link:/), titulo: 'Gerar link' },
    ]);

    // Clique em "Gerar link" na página: mesma confirmação, link do gateway.
    const [link] = await demo({ botaoId: resumo.botoes[0].id });
    const pedidoId = resumo.botoes[0].id.replace('gerar_link:', '');
    const url = `${urlGateway}/pagar/${pedidoId}`;
    expect(link.texto).toBe(
      `Prontinho! Aqui está o link para pagamento: ${url}`,
    );

    const pagina = await fetch(url);
    expect(pagina.status).toBe(200);
    const html = await pagina.text();
    expect(html).toContain('Pagar (teste)');
    expect(html).toContain('Pagamento simulado.');
    expect(html).not.toContain('ana.teste@example.com');

    // Botão "Pagar": a mesma rota de simular-pago da VIC.
    const pago = await fetch(url, { method: 'POST' });
    expect(pago.status).toBe(200);
    expect(await pago.json()).toMatchObject({ estado: 'confirmado' });

    // A conversa da /demo recebe o aviso de pago.
    const novas = await fetch(
      `${urlGateway}/demo/novas?conversaId=${demoCompra}`,
    );
    const { mensagens } = (await novas.json()) as {
      mensagens: { texto: string }[];
    };
    expect(mensagens.map((m) => m.texto)).toEqual([
      'Pagamento recebido! Obrigada pela compra! Seu pedido já está com a equipe da Kubica.',
    ]);

    // Pedido pago no banco e no painel.
    const { rows } = await pool.query<{ estado: string }>(
      'SELECT estado FROM pedidos WHERE id = $1',
      [pedidoId],
    );
    expect(rows[0].estado).toBe('pago');
    expect(await painel()).toBe(pagosAntes + 1);
  });
});
