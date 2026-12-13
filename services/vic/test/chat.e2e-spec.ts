import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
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
import { GuardaEmbeddings } from './../src/catalogo/embeddings/produto-embeddings.repository.js';
import { FETCH_AVISO } from './../src/avisos/aviso-cliente.js';
import { LimpezaService } from './../src/lgpd/limpeza.service.js';
import { PessoaService } from './../src/pessoa/pessoa.service.js';
import { PERGUNTA_NUMERO_PEDIDO } from './../src/pessoa/problema-pedido.js';
import {
  APRESENTACAO,
  FRASE_EQUIPE,
  FRASE_PRECO_MUDOU,
  FRASE_RESUMO_VENCIDO,
} from './../src/frases.js';

/** Modelo falso que cada teste reprograma (sem crédito). */
class ModeloDeTeste extends ModeloLinguagem {
  atual = new FalsoModelo();
  roteiro(...rodadas: Rodada[]) {
    this.atual = new FalsoModelo(rodadas);
  }
  conversar(pedido: PedidoConversa): AsyncIterable<Evento> {
    return this.atual.conversar(pedido);
  }
}

// Precisa do Postgres do compose no ar (npm run infra:up). Não usa a IA real.
describe('Chat (e2e)', () => {
  let app: INestApplication<App>;
  let pool: pg.Pool;
  const modelo = new ModeloDeTeste();
  const conversas: string[] = [];
  /** Gateway simulado: recebe os avisos (ex.: pago) que iriam ao WhatsApp. */
  const gateway = vi.fn(() =>
    Promise.resolve(new Response(JSON.stringify({ enviado: true }))),
  );

  async function conversar(conversaId: string, mensagem: string) {
    return request(app.getHttpServer())
      .post('/chat')
      .send({ conversaId, mensagem })
      .expect(200);
  }

  beforeAll(async () => {
    process.env.IA_PROVEDOR = 'falso';
    // Testes nunca usam a loja real, mesmo com a Nuvemshop configurada.
    process.env.CATALOGO_PROVEDOR = 'arquivo';
    process.env.PAGAMENTO_PROVEDOR = 'falso';
    process.env.CEP_PROVEDOR = 'falso';
    process.env.PAINEL_TOKEN = 'token-e2e';
    process.env.CANAL_TOKEN = 'canal-e2e';
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ModeloLinguagem)
      .useValue(modelo)
      // Modelo rápido: o classificador cai na regra; o resumo é este texto.
      // Sem Ollama real: vetores fixos pelo tamanho do texto.
      .overrideProvider(Embeddings)
      .useValue({
        modelo: 'falso-e2e',
        documentos: (t: string[]) =>
          Promise.resolve(t.map((x) => [x.length % 7, 1, 0])),
        consulta: () => Promise.resolve([1, 0, 0]),
      })
      .overrideProvider(FETCH_AVISO)
      .useValue(gateway)
      .overrideProvider(MODELO_RAPIDO)
      .useValue({
        async *conversar() {
          yield* textoSimples(
            'Cliente pediu atendente.\nEquipe deve responder.',
          );
        },
      })
      .compile();
    app = moduleFixture.createNestApplication();
    await app.init();

    pool = app.get<pg.Pool>(PG_POOL);
    const pasta = join(import.meta.dirname, '..', 'migrations');
    for (const arquivo of readdirSync(pasta).sort()) {
      await pool.query(readFileSync(join(pasta, arquivo), 'utf8'));
    }
  });

  afterAll(async () => {
    await pool.query(
      `DELETE FROM produto_embeddings WHERE modelo = 'falso-e2e'`,
    );
    // Conversas do canal WhatsApp (criadas pela VIC, achadas pelo wa_id).
    const { rows: doWhats } = await pool.query<{ id: string }>(
      `SELECT id FROM conversas WHERE canal = 'whatsapp' AND contato LIKE '5500%'`,
    );
    conversas.push(...doWhats.map((r) => r.id));
    if (conversas.length) {
      await pool.query('DELETE FROM pedidos WHERE conversa_id = ANY($1)', [
        conversas,
      ]);
      await pool.query('DELETE FROM conversas WHERE id = ANY($1)', [conversas]);
    }
    await app.close();
  });

  function nova(): string {
    const id = randomUUID();
    conversas.push(id);
    return id;
  }

  it('GET /health confere o Postgres', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.info.postgres.status).toBe('up');
  });

  it('POST /chat com 501 caracteres devolve 400', async () => {
    await request(app.getHttpServer())
      .post('/chat')
      .send({ conversaId: randomUUID(), mensagem: 'a'.repeat(501) })
      .expect(400);
  });

  it('POST /chat rejeita conversaId inválido e campos extras', async () => {
    await request(app.getHttpServer())
      .post('/chat')
      .send({ conversaId: 'nao-e-uuid', mensagem: 'oi' })
      .expect(400);
    await request(app.getHttpServer())
      .post('/chat')
      .send({ conversaId: randomUUID(), mensagem: 'oi', extra: 1 })
      .expect(400);
  });

  it('aviso de LGPD só na 1ª resposta; histórico e eventos no banco', async () => {
    const conversaId = nova();
    modelo.roteiro(textoSimples('Prazer, Ana!'), (pedido) =>
      // Prova que o histórico chegou ao modelo.
      textoSimples(
        `Seu nome está aqui: ${JSON.stringify(pedido.mensagens).includes('Ana')}`,
      ),
    );

    const r1 = await conversar(conversaId, 'meu nome é Ana');
    const r2 = await conversar(conversaId, 'qual é meu nome?');

    expect(r1.text).toBe(`${APRESENTACAO}\n\nPrazer, Ana!`);
    expect(r2.text).toBe('Seu nome está aqui: true');

    const { rows: msgs } = await pool.query(
      'SELECT papel, agente FROM mensagens WHERE conversa_id = $1 ORDER BY criado_em, id',
      [conversaId],
    );
    expect(msgs.map((r) => r.papel)).toEqual([
      'user',
      'assistant',
      'user',
      'assistant',
    ]);
    expect(msgs.every((r) => r.agente === 'vic')).toBe(true);

    const { rows: evs } = await pool.query(
      'SELECT tipo, duracao_ms FROM eventos WHERE conversa_id = $1 ORDER BY id',
      [conversaId],
    );
    expect(evs.map((e) => e.tipo)).toEqual([
      'mensagem_recebida',
      'intencao',
      'resposta_enviada',
      'mensagem_recebida',
      'intencao',
      'resposta_enviada',
    ]);
    expect(evs[2].duracao_ms).toBeGreaterThanOrEqual(0);
  });

  it('IA falhou: FRASE_EQUIPE, conversa aguardando pessoa e bot calado depois', async () => {
    const conversaId = nova();
    modelo.roteiro(() => {
      throw new Error('IA fora do ar');
    });

    const r1 = await conversar(conversaId, 'qual o prazo pra Fortaleza?');
    expect(r1.text).toBe(`${APRESENTACAO}\n\n${FRASE_EQUIPE}`);

    const { rows } = await pool.query(
      `SELECT c.estado, p.motivo FROM conversas c
         JOIN passagens_pessoa p ON p.conversa_id = c.id WHERE c.id = $1`,
      [conversaId],
    );
    expect(rows).toEqual([{ estado: 'aguardando_pessoa', motivo: 'falha_ia' }]);

    modelo.roteiro(textoSimples('não devia aparecer'));
    const r2 = await conversar(conversaId, 'alguém aí?');
    expect(r2.text).toBe('');
    const { rows: ultima } = await pool.query(
      `SELECT papel, texto FROM mensagens WHERE conversa_id = $1 ORDER BY id DESC LIMIT 1`,
      [conversaId],
    );
    expect(ultima).toEqual([{ papel: 'user', texto: 'alguém aí?' }]);
  });

  it('pedido de pessoa: FRASE_EQUIPE sem IA, intenção gravada e conversa aguardando pessoa', async () => {
    const conversaId = nova();
    modelo.roteiro(textoSimples('não devia aparecer'));

    const r = await conversar(conversaId, 'quero falar com um atendente');

    expect(r.text).toBe(`${APRESENTACAO}\n\n${FRASE_EQUIPE}`);
    const { rows } = await pool.query(
      'SELECT intencao, estado FROM conversas WHERE id = $1',
      [conversaId],
    );
    expect(rows).toEqual([{ intencao: 'pessoa', estado: 'aguardando_pessoa' }]);
    const { rows: evs } = await pool.query(
      `SELECT dados FROM eventos WHERE conversa_id = $1 AND tipo = 'intencao'`,
      [conversaId],
    );
    expect(evs[0].dados).toEqual({ intencao: 'pessoa', origem: 'regra' });

    await app.get(PessoaService).aguardarResumos();
    const { rows: passagens } = await pool.query(
      'SELECT motivo, fatos, resumo FROM passagens_pessoa WHERE conversa_id = $1',
      [conversaId],
    );
    expect(passagens).toEqual([
      {
        motivo: 'pessoa',
        fatos: {
          motivo: 'pessoa',
          agente: 'vic',
          canal: 'api',
          intencao: 'pessoa',
        },
        resumo: 'Cliente pediu atendente.\nEquipe deve responder.',
      },
    ]);
  });

  it('compra: preparar_pedido grava pedido e itens e manda resumo + botão', async () => {
    const conversaId = nova();
    modelo.roteiro(
      chamada('t0', 'registrar_dados_pedido', {
        nome: 'Ana',
        sobrenome: 'Souza',
        email: 'ana@exemplo.com',
        cep: '60160-230',
        rua: 'Rua das Flores',
        numero: '120',
        bairro: 'Centro',
        cidade: 'Cidade',
        uf: 'PE',
      }),
      chamada('t1', 'preparar_pedido', {
        itens: [
          {
            produto_id: 'chaveiro-pikachu',
            variacao_id: 'chaveiro-pikachu-amarelo',
            quantidade: 2,
          },
        ],
      }),
      textoSimples('Confere o resumo, por favor.'),
    );

    const r = await conversar(conversaId, 'quero 2 chaveiros pikachu amarelos');

    const { rows } = await pool.query(
      `SELECT id, estado, uf, subtotal_centavos, frete_centavos, frete_a_combinar,
              total_centavos, contato_email, entrega, retirada
         FROM pedidos WHERE conversa_id = $1`,
      [conversaId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      estado: 'resumo',
      uf: 'PE',
      subtotal_centavos: 3980,
      frete_centavos: 0,
      frete_a_combinar: true,
      total_centavos: 3980,
      contato_email: 'ana@exemplo.com',
      retirada: false,
      entrega: { cep: '60160230', rua: 'Rua das Flores', uf: 'PE' },
    });
    expect(r.text).toContain('*Total: R$ 39,80 + frete a combinar*');
    expect(r.text).toContain(
      'Entrega: Rua das Flores, 120, Centro, Cidade/PE, CEP 60160-230',
    );
    // Os dados ficam guardados por conversa.
    const { rows: dados } = await pool.query(
      'SELECT dados FROM dados_pedido WHERE conversa_id = $1',
      [conversaId],
    );
    expect(dados[0].dados).toMatchObject({
      email: 'ana@exemplo.com',
      uf: 'PE',
    });
    expect(r.text).toContain(
      `[Gerar link] POST /pedidos/${rows[0].id}/confirmar`,
    );
    const { rows: itens } = await pool.query(
      'SELECT quantidade, preco_unit_centavos FROM pedido_itens WHERE pedido_id = $1',
      [rows[0].id],
    );
    expect(itens).toEqual([{ quantidade: 2, preco_unit_centavos: 1990 }]);
    const { rowCount } = await pool.query(
      `SELECT 1 FROM eventos WHERE conversa_id = $1 AND tipo = 'resumo_pedido'`,
      [conversaId],
    );
    expect(rowCount).toBe(1);
  });

  it('WhatsApp: conversa pelo wa_id, botão à parte e clique só do dono gera o link', async () => {
    const waId = `5500${Date.now()}`.slice(0, 15);
    const canal = (rota: string, corpo: object, token = 'canal-e2e') =>
      request(app.getHttpServer())
        .post(`/canais/whatsapp/${rota}`)
        .set('x-canal-token', token)
        .send(corpo);

    await canal('mensagem', { contato: waId, mensagem: 'oi' }, 'errado').expect(
      401,
    );

    // O "Oi!" da IA sai: a apresentação do código já cumprimentou.
    modelo.roteiro(textoSimples('Oi! Tem sim, o Pikachu.'));
    const r1 = await canal('mensagem', {
      contato: waId,
      mensagem: 'tem chaveiro de pokemon?',
      nome: 'Ana Teste',
    }).expect(200);
    expect(r1.body).toEqual({
      texto: `${APRESENTACAO}\n\nTem sim, o Pikachu.`,
      botoes: [],
    });
    expect(modelo.atual.pedidos.at(-1)?.sistema).toContain(
      'Nome do perfil do WhatsApp: Ana Teste',
    );

    modelo.roteiro(
      chamada('t0', 'registrar_dados_pedido', {
        nome: 'Ana',
        sobrenome: 'Souza',
        email: 'ana@exemplo.com',
        cep: '60160-230',
        rua: 'Rua das Flores',
        numero: '120',
        bairro: 'Centro',
        cidade: 'Cidade',
        uf: 'CE',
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
      textoSimples('Confere o resumo.'),
    );
    const r2 = await canal('mensagem', {
      contato: waId,
      mensagem: 'quero 1 chaveiro pikachu amarelo',
    }).expect(200);
    expect(r2.body.texto).toContain('*Resumo do pedido*');
    expect(r2.body.texto).not.toContain('POST /pedidos');
    expect(r2.body.botoes).toHaveLength(1);
    const botao = r2.body.botoes[0] as { id: string; titulo: string };
    expect(botao.titulo).toBe('Gerar link');

    // As duas mensagens caíram na mesma conversa, guardada com canal e wa_id.
    const { rows } = await pool.query(
      `SELECT c.id, c.canal, count(m.*)::int AS mensagens
         FROM conversas c JOIN mensagens m ON m.conversa_id = c.id
        WHERE c.contato = $1 GROUP BY c.id`,
      [waId],
    );
    expect(rows).toEqual([
      expect.objectContaining({ canal: 'whatsapp', mensagens: 4 }),
    ]);

    // Outro número não gera link com o botão dela.
    const alheio = await canal('botao', {
      contato: '5500999999999',
      botaoId: botao.id,
    }).expect(200);
    expect(alheio.body.texto).toContain('Não achei esse pedido');

    const r3 = await canal('botao', {
      contato: waId,
      botaoId: botao.id,
    }).expect(200);
    expect(r3.body.texto).toMatch(
      /^Prontinho! Aqui está o link para pagamento: http/,
    );
    const { rows: ped } = await pool.query(
      'SELECT estado FROM pedidos WHERE id = $1',
      [botao.id.replace('gerar_link:', '')],
    );
    expect(ped[0].estado).toBe('link_gerado');

    // Pago: a cliente recebe o aviso no WhatsApp (pelo gateway, com o token).
    const { rows: pg } = await pool.query<{ id: string }>(
      'SELECT id FROM pagamentos WHERE pedido_id = $1',
      [botao.id.replace('gerar_link:', '')],
    );
    gateway.mockClear();
    await request(app.getHttpServer())
      .post(`/pagamentos/${pg[0].id}/simular-pago`)
      .expect(200);
    expect(gateway).toHaveBeenCalledTimes(1);
    const [url, init] = gateway.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toMatch(/\/canais\/whatsapp\/enviar$/);
    expect(init.headers).toMatchObject({ 'x-canal-token': 'canal-e2e' });
    expect(JSON.parse(init.body as string)).toEqual({
      contato: waId,
      texto:
        'Pagamento recebido! Obrigada pela compra! Seu pedido já está com a equipe da Kubica.',
    });
  });

  it('Gerar link horas depois (caso da /demo): 9 h ainda gera; 25 h ou preço mudado, 1 linha e sem equipe', async () => {
    const waId = `5585${Date.now()}`.slice(0, 13);
    const canal = (rota: string, corpo: object) =>
      request(app.getHttpServer())
        .post(`/canais/whatsapp/${rota}`)
        .set('x-canal-token', 'canal-e2e')
        .send(corpo);
    const resumo = async () => {
      modelo.roteiro(
        chamada('t0', 'registrar_dados_pedido', {
          nome: 'Ana',
          sobrenome: 'Souza',
          email: 'ana@exemplo.com',
          cep: '60160-230',
          rua: 'Rua das Flores',
          numero: '120',
          bairro: 'Centro',
          cidade: 'Cidade',
          uf: 'CE',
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
        textoSimples('Confere o resumo.'),
      );
      const r = await canal('mensagem', {
        contato: waId,
        mensagem: 'quero 1 chaveiro pikachu amarelo',
      }).expect(200);
      const id = (r.body.botoes[0] as { id: string }).id;
      return { botaoId: id, pedidoId: id.replace('gerar_link:', '') };
    };
    const envelhecer = (pedidoId: string, horas: number) =>
      pool.query(
        `UPDATE pedidos SET criado_em = now() - make_interval(hours => $2) WHERE id = $1`,
        [pedidoId, horas],
      );

    // 25 h depois: venceu. 1 linha, pedido expirado, ninguém chamado.
    const velho = await resumo();
    await envelhecer(velho.pedidoId, 25);
    const r1 = await canal('botao', { contato: waId, botaoId: velho.botaoId });
    expect(r1.body).toEqual({ texto: FRASE_RESUMO_VENCIDO, botoes: [] });

    // Preço mudou desde o resumo.
    const mudado = await resumo();
    await pool.query(
      'UPDATE pedido_itens SET preco_unit_centavos = 1 WHERE pedido_id = $1',
      [mudado.pedidoId],
    );
    const r2 = await canal('botao', { contato: waId, botaoId: mudado.botaoId });
    expect(r2.body).toEqual({ texto: FRASE_PRECO_MUDOU, botoes: [] });

    // 9 h depois e o mesmo preço: o link sai.
    const nove = await resumo();
    await envelhecer(nove.pedidoId, 9);
    const r3 = await canal('botao', { contato: waId, botaoId: nove.botaoId });
    expect(r3.body.texto).toMatch(
      /^Prontinho! Aqui está o link para pagamento: http/,
    );

    const { rows } = await pool.query(
      `SELECT p.id, p.estado, c.estado AS conversa,
              (SELECT count(*)::int FROM passagens_pessoa pp WHERE pp.conversa_id = c.id) AS passagens
         FROM pedidos p JOIN conversas c ON c.id = p.conversa_id
        WHERE p.id = ANY($1)`,
      [[velho.pedidoId, mudado.pedidoId, nove.pedidoId]],
    );
    const estado = new Map(rows.map((r) => [r.id, r.estado]));
    expect(estado.get(velho.pedidoId)).toBe('expirado');
    expect(estado.get(mudado.pedidoId)).toBe('expirado');
    expect(estado.get(nove.pedidoId)).toBe('link_gerado');
    expect(rows.every((r) => r.conversa === 'bot' && r.passagens === 0)).toBe(
      true,
    );
  });

  it('Gerar link e pago (pagamento falso): link único, pedido pago, mensagens e eventos', async () => {
    const conversaId = nova();
    modelo.roteiro(
      chamada('t0', 'registrar_dados_pedido', {
        nome: 'Ana',
        sobrenome: 'Souza',
        email: 'ana@exemplo.com',
        cep: '60160-230',
        rua: 'Rua das Flores',
        numero: '120',
        bairro: 'Centro',
        cidade: 'Cidade',
        uf: 'CE',
      }),
      chamada('t1', 'preparar_pedido', {
        itens: [
          {
            produto_id: 'fidget-cubo',
            variacao_id: 'fidget-cubo-azul',
            quantidade: 1,
          },
        ],
      }),
      textoSimples('Confere o resumo, por favor.'),
    );
    await conversar(conversaId, 'pode fechar');
    const {
      rows: [pedido],
    } = await pool.query<{ id: string }>(
      'SELECT id FROM pedidos WHERE conversa_id = $1',
      [conversaId],
    );

    const link = await request(app.getHttpServer())
      .post(`/pedidos/${pedido.id}/confirmar`)
      .expect(200);
    const deNovo = await request(app.getHttpServer())
      .post(`/pedidos/${pedido.id}/confirmar`)
      .expect(200);
    expect(deNovo.body).toEqual(link.body);
    expect(link.body.mensagem).toBe(
      `Prontinho! Aqui está o link para pagamento: ${link.body.url}`,
    );

    gateway.mockClear();
    const pago = await request(app.getHttpServer())
      .post(`/pagamentos/${link.body.pagamentoId}/simular-pago`)
      .expect(200);
    expect(pago.body.estado).toBe('confirmado');
    // Canal api (curl): não há para onde mandar o aviso.
    expect(gateway).not.toHaveBeenCalled();

    const { rows: estado } = await pool.query(
      `SELECT p.estado AS pedido, g.estado AS pagamento, g.valor_centavos
         FROM pedidos p JOIN pagamentos g ON g.pedido_id = p.id WHERE p.id = $1`,
      [pedido.id],
    );
    expect(estado).toEqual([
      { pedido: 'pago', pagamento: 'confirmado', valor_centavos: 3990 },
    ]);
    const { rows: tipos } = await pool.query<{ tipo: string }>(
      `SELECT tipo FROM eventos WHERE conversa_id = $1 AND tipo IN ('link_gerado', 'pago') ORDER BY id`,
      [conversaId],
    );
    expect(tipos.map((t) => t.tipo)).toEqual(['link_gerado', 'pago']);
    const { rows: msgs } = await pool.query<{ texto: string }>(
      `SELECT texto FROM mensagens WHERE conversa_id = $1 AND papel = 'assistant' ORDER BY id`,
      [conversaId],
    );
    expect(msgs.slice(-2).map((m) => m.texto)).toEqual([
      link.body.mensagem,
      'Pagamento recebido! Obrigada pela compra! Seu pedido já está com a equipe da Kubica.',
    ]);

    await request(app.getHttpServer())
      .post('/pedidos/nao-e-uuid/confirmar')
      .expect(400);
    await request(app.getHttpServer())
      .post(`/pedidos/${randomUUID()}/confirmar`)
      .expect(404);
  });

  it('painel: exige token, mostra a fila com resumo e devolve a conversa ao bot', async () => {
    const conversaId = nova();
    await conversar(conversaId, 'quero falar com um atendente');
    await app.get(PessoaService).aguardarResumos();

    await request(app.getHttpServer()).get('/painel/dados').expect(401);
    await request(app.getHttpServer()).get('/painel?token=errado').expect(401);

    const dados = await request(app.getHttpServer())
      .get('/painel/dados?dias=1')
      .set('Authorization', 'Bearer token-e2e')
      .expect(200);
    expect(dados.body.periodoDias).toBe(1);
    expect(dados.body.funil.map((e: { etapa: string }) => e.etapa)).toEqual([
      'mensagem_recebida',
      'opcoes_mostradas',
      'resumo_pedido',
      'link_gerado',
      'pago',
    ]);
    expect(dados.body.funil[0].conversas).toBeGreaterThanOrEqual(1);
    const naFila = dados.body.fila.find(
      (f: { conversaId: string }) => f.conversaId === conversaId,
    );
    expect(naFila).toMatchObject({
      motivo: 'pessoa',
      resumo: 'Cliente pediu atendente.\nEquipe deve responder.',
    });
    expect(JSON.stringify(dados.body)).not.toMatch(/ana@exemplo|Souza/);

    const pagina = await request(app.getHttpServer())
      .get('/painel?token=token-e2e')
      .expect(200);
    expect(pagina.headers['content-type']).toContain('text/html');
    expect(pagina.text).toContain('Painel da VIC');
    expect(pagina.text).toContain(conversaId);

    await request(app.getHttpServer())
      .post(`/painel/conversas/${conversaId}/resolver`)
      .set('Authorization', 'Bearer token-e2e')
      .expect(200);
    await request(app.getHttpServer())
      .post(`/painel/conversas/${conversaId}/resolver`)
      .set('Authorization', 'Bearer token-e2e')
      .expect(404);
    const { rows } = await pool.query(
      'SELECT estado FROM conversas WHERE id = $1',
      [conversaId],
    );
    expect(rows).toEqual([{ estado: 'bot' }]);
  });

  it('pgvector: salva, troca pelo hash e ordena pelo cosseno', async () => {
    const repo = app.get(GuardaEmbeddings);
    const fonte = `e2e-${randomUUID()}`;
    try {
      await repo.salvar(fonte, 'm', [
        { produtoId: 'a', hash: 'h1', vetor: [1, 0, 0] },
        { produtoId: 'b', hash: 'h1', vetor: [0.6, 0.8, 0] },
        { produtoId: 'c', hash: 'h1', vetor: [0, 0, 1] },
      ]);
      await repo.salvar(fonte, 'm', [
        { produtoId: 'c', hash: 'h2', vetor: [0, 1, 0] },
      ]);

      expect(await repo.hashes(fonte, 'm')).toEqual(
        new Map([
          ['a', 'h1'],
          ['b', 'h1'],
          ['c', 'h2'],
        ]),
      );
      const r = await repo.semelhantes(
        fonte,
        'm',
        [1, 0, 0],
        ['a', 'b', 'c'],
        2,
      );
      expect(r.map((x) => x.produtoId)).toEqual(['a', 'b']);
      expect(r[0].similaridade).toBeCloseTo(1);
      expect(r[1].similaridade).toBeCloseTo(0.6);
      expect(await repo.semelhantes(fonte, 'm', [1, 0, 0], ['c'], 5)).toEqual([
        { produtoId: 'c', similaridade: 0 },
      ]);
    } finally {
      await pool.query('DELETE FROM produto_embeddings WHERE fonte = $1', [
        fonte,
      ]);
    }
  });

  it('problema com pedido: reconhece, pede o número e passa como problema_pedido', async () => {
    const conversaId = nova();
    modelo.roteiro(textoSimples('não devia aparecer'));

    const r1 = await conversar(
      conversaId,
      'quero trocar uma peça que veio quebrada',
    );
    expect(r1.text.endsWith(PERGUNTA_NUMERO_PEDIDO)).toBe(true);
    const { rows: antes } = await pool.query(
      'SELECT estado FROM conversas WHERE id = $1',
      [conversaId],
    );
    expect(antes).toEqual([{ estado: 'bot' }]);

    const r2 = await conversar(conversaId, '1234');
    expect(r2.text).toBe(`Obrigada! ${FRASE_EQUIPE}`);
    await app.get(PessoaService).aguardarResumos();
    const { rows } = await pool.query(
      `SELECT c.estado, p.motivo, p.fatos->>'numeroPedido' AS numero
         FROM conversas c JOIN passagens_pessoa p ON p.conversa_id = c.id WHERE c.id = $1`,
      [conversaId],
    );
    expect(rows).toEqual([
      {
        estado: 'aguardando_pessoa',
        motivo: 'problema_pedido',
        numero: '1234',
      },
    ]);
    const { rows: evs } = await pool.query(
      `SELECT dados FROM eventos WHERE conversa_id = $1 AND tipo = 'intencao' ORDER BY id`,
      [conversaId],
    );
    expect(evs.map((e) => e.dados)).toEqual([
      { intencao: 'problema', origem: 'regra' },
      { intencao: 'problema', origem: 'contexto' },
    ]);
  });

  it('limpeza LGPD apaga só conversas paradas há mais de 90 dias, com tudo junto', async () => {
    const antiga = nova();
    const recente = nova();
    for (const [id, dias] of [
      [antiga, 91],
      [recente, 89],
    ] as const) {
      await pool.query(
        `INSERT INTO conversas (id, ultima_mensagem_em) VALUES ($1, now() - make_interval(days => $2))`,
        [id, dias],
      );
      await pool.query(
        `INSERT INTO mensagens (conversa_id, papel, texto) VALUES ($1, 'user', 'oi')`,
        [id],
      );
      await pool.query(
        `INSERT INTO eventos (conversa_id, tipo) VALUES ($1, 'mensagem_recebida')`,
        [id],
      );
      await pool.query(
        `INSERT INTO passagens_pessoa (conversa_id, motivo) VALUES ($1, 'pessoa')`,
        [id],
      );
    }

    const pedidoAntigo = randomUUID();
    await pool.query(
      `INSERT INTO pedidos (id, conversa_id, uf, contato_nome, contato_sobrenome, contato_email,
         subtotal_centavos, total_centavos)
       VALUES ($1, $2, 'CE', 'Ana', 'Souza', 'ana@exemplo.com', 1990, 1990)`,
      [pedidoAntigo, antiga],
    );

    await app.get(LimpezaService).apagarAntigas();

    const { rows: ped } = await pool.query(
      `SELECT conversa_id, contato_nome, contato_sobrenome, contato_email, total_centavos
         FROM pedidos WHERE id = $1`,
      [pedidoAntigo],
    );
    expect(ped).toEqual([
      {
        conversa_id: null,
        contato_nome: null,
        contato_sobrenome: null,
        contato_email: null,
        total_centavos: 1990,
      },
    ]);
    await pool.query('DELETE FROM pedidos WHERE id = $1', [pedidoAntigo]);

    for (const tabela of ['mensagens', 'eventos', 'passagens_pessoa']) {
      const { rows } = await pool.query(
        `SELECT conversa_id FROM ${tabela} WHERE conversa_id = ANY($1)`,
        [[antiga, recente]],
      );
      expect(rows.map((r) => r.conversa_id)).toEqual([recente]);
    }
    const { rowCount } = await pool.query(
      'SELECT 1 FROM conversas WHERE id = $1',
      [antiga],
    );
    expect(rowCount).toBe(0);
  });
});
