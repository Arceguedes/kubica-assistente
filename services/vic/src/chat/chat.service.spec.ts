import type { Agente, EntradaAgente } from '../roteador/agente.js';
import type { Imagem } from '../ferramentas/ferramenta.js';
import { FRASE_ROBO, legendaDaFoto } from '../frases.js';
import { ChatService, motivoPlanoB } from './chat.service.js';
import type { ChatRepository } from './chat.repository.js';
import type {
  Conversa,
  ConversasRepository,
} from '../conversas/conversas.repository.js';
import type { EventosService } from '../eventos/eventos.service.js';
import type { PessoaService } from '../pessoa/pessoa.service.js';
import {
  chamada,
  FalsoModelo,
  textoSimples,
} from '../ia/adaptadores/falso.modelo.js';
import { VicAgente } from '../agentes/vic/vic.agente.js';
import { ArquivoCatalogo } from '../catalogo/adaptadores/arquivo.catalogo.js';
import { BuscaCatalogo } from '../catalogo/busca/busca-catalogo.js';
import type { PedidosService } from '../pedidos/pedidos.service.js';
import { sistemaDoTurno } from '../agentes/vic/prompt.js';
import type { Classificador, Intencao } from '../roteador/classificador.js';
import type { ConfigService } from '@nestjs/config';
import {
  APRESENTACAO,
  FRASE_EQUIPE,
  FRASE_ORCAMENTO,
  FRASE_PASSAGEM_HEX,
  PERGUNTA_INICIAL,
} from '../frases.js';
import {
  PERGUNTA_NUMERO_PEDIDO,
  type Reconhecimento,
} from '../pessoa/problema-pedido.js';

const CONVERSA = '5b0d8f0e-6c1a-4a53-9a55-2f0f4a1c9a11';
const AVISO = `${APRESENTACAO}\n\n`;

function montar(
  historico: { papel: 'user' | 'assistant'; texto: string }[],
  modelo = new FalsoModelo([textoSimples('Oi, ', 'Ana!')]),
  conversa: Partial<Conversa> = {},
  intencao: Intencao = 'duvida',
  pedidos?: Pick<PedidosService, 'preparar' | 'registrarDados'>,
  variaveis: Record<string, string> = {},
  agenteProprio?: Agente,
) {
  const repo = {
    ultimas: vi.fn().mockResolvedValue(historico),
    gravarTroca: vi.fn().mockResolvedValue(undefined),
    gravarMensagem: vi.fn().mockResolvedValue(undefined),
  };
  const conversas = {
    // Por padrão a conversa já recebeu o aviso de LGPD.
    garantir: vi.fn().mockResolvedValue({
      id: CONVERSA,
      estado: 'bot',
      intencao: null,
      avisoLgpdEm: new Date(),
      ...conversa,
    }),
    marcarAvisoLgpd: vi.fn().mockResolvedValue(undefined),
    marcarIntencao: vi.fn().mockResolvedValue(undefined),
  };
  const classificador = {
    classificar: vi.fn().mockResolvedValue({ intencao, origem: 'ia' }),
  };
  const eventos = { registrar: vi.fn().mockResolvedValue(undefined) };
  const pessoa = { passar: vi.fn().mockResolvedValue(undefined) };
  const reconhecimento = {
    frase: vi.fn().mockResolvedValue('Sinto muito que a peça chegou quebrada.'),
  };
  const service = new ChatService(
    repo as unknown as ChatRepository,
    conversas as unknown as ConversasRepository,
    eventos as unknown as EventosService,
    pessoa as unknown as PessoaService,
    classificador as unknown as Classificador,
    [
      agenteProprio ??
        new VicAgente(
          modelo,
          new BuscaCatalogo(new ArquivoCatalogo()),
          eventos,
          pedidos ?? { preparar: vi.fn(), registrarDados: vi.fn() },
          new ArquivoCatalogo(),
        ),
    ],
    reconhecimento as unknown as Reconhecimento,
    { get: (k: string) => variaveis[k] } as unknown as ConfigService,
  );
  return {
    repo,
    modelo,
    service,
    conversas,
    eventos,
    pessoa,
    classificador,
    reconhecimento,
  };
}

async function consumir(gen: AsyncGenerator<string>): Promise<string> {
  let texto = '';
  for await (const pedaco of gen) texto += pedaco;
  return texto;
}

describe('ChatService', () => {
  it('(a) resposta só de texto: devolve em pedaços e grava a troca no fim', async () => {
    const { repo, service, pessoa } = montar([]);

    const texto = await consumir(service.responder(CONVERSA, 'meu nome é Ana'));

    expect(texto).toBe('Oi, Ana!');
    expect(repo.ultimas).toHaveBeenCalledWith(CONVERSA, 20);
    expect(repo.gravarTroca).toHaveBeenCalledWith(
      CONVERSA,
      'meu nome é Ana',
      'Oi, Ana!',
      'vic',
    );
    expect(pessoa.passar).not.toHaveBeenCalled();
  });

  it('envia histórico, prompt do turno e maxTokens 600 ao modelo', async () => {
    const { modelo, service } = montar([
      { papel: 'user', texto: 'meu nome é Ana' },
      { papel: 'assistant', texto: 'Prazer, Ana!' },
    ]);

    await consumir(service.responder(CONVERSA, 'qual é meu nome?'));

    const [pedido] = modelo.pedidos;
    expect(pedido.sistema).toBe(sistemaDoTurno('duvida'));
    expect(pedido.maxTokens).toBe(600);
    expect(pedido.mensagens).toEqual([
      {
        papel: 'usuario',
        partes: [{ tipo: 'texto', texto: 'meu nome é Ana' }],
      },
      {
        papel: 'assistente',
        partes: [{ tipo: 'texto', texto: 'Prazer, Ana!' }],
      },
      {
        papel: 'usuario',
        partes: [{ tipo: 'texto', texto: 'qual é meu nome?' }],
      },
    ]);
  });

  it('descarta respostas soltas no começo do histórico', async () => {
    const { modelo, service } = montar([
      { papel: 'assistant', texto: 'resposta sem pergunta' },
      { papel: 'user', texto: 'oi' },
      { papel: 'assistant', texto: 'olá' },
    ]);

    await consumir(service.responder(CONVERSA, 'tudo bem?'));

    const { mensagens } = modelo.pedidos[0];
    expect(mensagens[0].papel).toBe('usuario');
    expect(mensagens).toHaveLength(3);
  });

  it('(b) chama consultar_prazo com uf "pe" e responde 7 dias úteis', async () => {
    const modelo = new FalsoModelo([
      chamada('t1', 'consultar_prazo', { uf: 'pe' }),
      (pedido) => {
        // Responde com o total que a ferramenta devolveu de verdade.
        const resultado = pedido.mensagens.at(-1)!.partes[0];
        if (resultado.tipo !== 'resultado_ferramenta' || resultado.erro) {
          throw new Error('esperava o resultado da ferramenta');
        }
        const { total } = JSON.parse(resultado.conteudo) as { total: number };
        return textoSimples(`Para PE, chega em ${total} dias úteis.`);
      },
    ]);
    const { repo, service } = montar([], modelo);

    const texto = await consumir(
      service.responder(CONVERSA, 'prazo pra Recife?'),
    );

    expect(texto).toBe('Para PE, chega em 7 dias úteis.');
    expect(modelo.pedidos).toHaveLength(2);
    expect(modelo.pedidos[0].ferramentas.map((f) => f.nome)).toContain(
      'consultar_prazo',
    );
    const msgs = modelo.pedidos[1].mensagens;
    expect(msgs.at(-2)).toEqual({
      papel: 'assistente',
      partes: [
        {
          tipo: 'chamada_ferramenta',
          id: 't1',
          nome: 'consultar_prazo',
          argumentos: { uf: 'pe' },
        },
      ],
    });
    expect(msgs.at(-1)!.partes[0]).toMatchObject({
      tipo: 'resultado_ferramenta',
      id: 't1',
    });
    expect(repo.gravarTroca).toHaveBeenCalledWith(
      CONVERSA,
      'prazo pra Recife?',
      'Para PE, chega em 7 dias úteis.',
      'vic',
    );
  });

  it('(c) 4 rodadas seguidas de ferramenta: FRASE_EQUIPE e conversa para pessoa', async () => {
    const modelo = new FalsoModelo(
      [1, 2, 3, 4].map((n) =>
        chamada(`t${n}`, 'consultar_prazo', { uf: 'CE' }),
      ),
    );
    const { repo, service, pessoa } = montar([], modelo);

    const texto = await consumir(service.responder(CONVERSA, 'prazo?'));

    expect(texto).toBe(FRASE_EQUIPE);
    expect(modelo.pedidos).toHaveLength(4);
    expect(repo.gravarTroca).toHaveBeenCalledWith(
      CONVERSA,
      'prazo?',
      FRASE_EQUIPE,
      'vic',
    );
    expect(pessoa.passar).toHaveBeenCalledWith(
      CONVERSA,
      'limite_ferramentas',
      'vic',
      { intencao: 'duvida' },
    );
  });

  it('UF inválida volta ao modelo como resultado com erro: true', async () => {
    const modelo = new FalsoModelo([
      chamada('t1', 'consultar_prazo', { uf: 'XX' }),
      textoSimples('Qual é o seu estado?'),
    ]);
    const { service } = montar([], modelo);

    await consumir(service.responder(CONVERSA, 'prazo?'));

    expect(modelo.pedidos[1].mensagens.at(-1)!.partes[0]).toMatchObject({
      tipo: 'resultado_ferramenta',
      erro: true,
    });
  });

  describe('LGPD', () => {
    it('1ª resposta começa com a apresentação e o aviso; o "Oi" da IA sai (uma saudação só)', async () => {
      const { repo, service, conversas, modelo } = montar([], undefined, {
        avisoLgpdEm: null,
      });

      const texto = await consumir(
        service.responder(CONVERSA, 'meu nome é Ana'),
      );

      expect(texto).toBe(`${AVISO}Ana!`);
      expect(texto.match(/\bOi\b/g)).toHaveLength(1);
      expect(modelo.pedidos[0].sistema).toContain('É a 1ª mensagem');
      expect(repo.gravarTroca).toHaveBeenCalledWith(
        CONVERSA,
        'meu nome é Ana',
        `${AVISO}Ana!`,
        'vic',
      );
      expect(conversas.marcarAvisoLgpd).toHaveBeenCalledWith(CONVERSA);
    });

    it('só "oi" na 1ª mensagem: apresentação + pergunta, sem IA e com um único "Oi"', async () => {
      const { service, modelo, classificador, conversas } = montar(
        [],
        undefined,
        { avisoLgpdEm: null },
      );

      const texto = await consumir(service.responder(CONVERSA, 'oooi!'));

      expect(texto).toBe(
        'Oi! Aqui é a Vic, do atendimento da Kubica. Como podemos lhe ajudar hoje?',
      );
      expect(texto).toBe(`${APRESENTACAO} ${PERGUNTA_INICIAL}`);
      expect(texto).not.toContain('assistente virtual');
      expect(texto).not.toContain('equipe');
      expect(texto).not.toContain('dados');
      expect(texto.match(/\bOi\b/gi)).toHaveLength(1);
      expect(texto.match(/\?/g)).toHaveLength(1);
      expect(modelo.pedidos).toHaveLength(0);
      expect(classificador.classificar).not.toHaveBeenCalled();
      expect(conversas.marcarAvisoLgpd).toHaveBeenCalledWith(CONVERSA);
    });

    it('LINK_PRIVACIDADE com valor: não vai na apresentação, só no contexto (para quem perguntar)', async () => {
      const { service, modelo } = montar(
        [],
        undefined,
        { avisoLgpdEm: null },
        'duvida',
        undefined,
        { LINK_PRIVACIDADE: 'https://kubica.exemplo/privacidade' },
      );
      const oi = await consumir(service.responder(CONVERSA, 'bom dia'));
      expect(oi).not.toContain('https://kubica.exemplo/privacidade');
      await consumir(
        service.responder(CONVERSA, 'o que vocês fazem com meus dados?'),
      );
      expect(modelo.pedidos.at(-1)?.sistema).toContain(
        'Link de privacidade (só se perguntarem de dados): https://kubica.exemplo/privacidade',
      );
    });

    it('depois da 1ª, não repete o aviso', async () => {
      const { service, conversas } = montar([]);

      const texto = await consumir(service.responder(CONVERSA, 'oi'));

      expect(texto).not.toContain(APRESENTACAO);
      expect(conversas.marcarAvisoLgpd).not.toHaveBeenCalled();
    });
  });

  describe('plano B sem IA', () => {
    it('IA falha antes de responder: FRASE_EQUIPE, grava e passa para pessoa', async () => {
      const modelo = new FalsoModelo([
        () => {
          throw new Error('falha de rede');
        },
      ]);
      const { repo, service, pessoa } = montar([], modelo);

      const texto = await consumir(service.responder(CONVERSA, 'oi'));

      expect(texto).toBe(FRASE_EQUIPE);
      expect(repo.gravarTroca).toHaveBeenCalledWith(
        CONVERSA,
        'oi',
        FRASE_EQUIPE,
        'vic',
      );
      expect(pessoa.passar).toHaveBeenCalledWith(CONVERSA, 'falha_ia', 'vic', {
        intencao: 'duvida',
      });
    });

    it('IA falha no meio: nada pela metade sai (o texto só sai checado); só a FRASE_EQUIPE', async () => {
      const modelo = new FalsoModelo();
      vi.spyOn(modelo, 'conversar').mockImplementation(async function* () {
        yield { tipo: 'texto' as const, texto: 'Deixa eu ver' };
        throw new Error('caiu');
      });
      const { service, pessoa } = montar([], modelo);

      const texto = await consumir(service.responder(CONVERSA, 'oi'));

      expect(texto).toBe(FRASE_EQUIPE);
      expect(pessoa.passar).toHaveBeenCalledWith(CONVERSA, 'falha_ia', 'vic', {
        intencao: 'duvida',
      });
    });

    it('resposta vazia: FRASE_EQUIPE e passa para pessoa', async () => {
      const { service, pessoa } = montar([], new FalsoModelo([textoSimples()]));

      const texto = await consumir(service.responder(CONVERSA, 'oi'));

      expect(texto).toBe(FRASE_EQUIPE);
      expect(pessoa.passar).toHaveBeenCalledWith(
        CONVERSA,
        'resposta_vazia',
        'vic',
        { intencao: 'duvida' },
      );
    });

    it('IA respondeu a FRASE_EQUIPE: não repete a frase, mas passa para pessoa', async () => {
      const { service, pessoa } = montar(
        [],
        new FalsoModelo([textoSimples(FRASE_EQUIPE)]),
      );

      const texto = await consumir(
        service.responder(CONVERSA, 'quero falar com alguém'),
      );

      expect(texto).toBe(FRASE_EQUIPE);
      expect(pessoa.passar).toHaveBeenCalledWith(
        CONVERSA,
        'ia_pediu_equipe',
        'vic',
        { intencao: 'duvida' },
      );
    });
  });

  it('conversa aguardando pessoa: bot calado, mensagem guardada, IA não é chamada', async () => {
    const { repo, modelo, service } = montar([], undefined, {
      estado: 'aguardando_pessoa',
    });

    const texto = await consumir(service.responder(CONVERSA, 'alô?'));

    expect(texto).toBe('');
    expect(modelo.pedidos).toHaveLength(0);
    expect(repo.gravarMensagem).toHaveBeenCalledWith(CONVERSA, 'alô?');
    expect(repo.gravarTroca).not.toHaveBeenCalled();
  });

  it('grava os eventos mensagem_recebida, intencao e resposta_enviada (com duração)', async () => {
    const { service, eventos } = montar([]);

    await consumir(service.responder(CONVERSA, 'oi'));

    const tipos = eventos.registrar.mock.calls.map((c) => c[0].tipo);
    expect(tipos).toEqual([
      'mensagem_recebida',
      'intencao',
      'resposta_enviada',
    ]);
    expect(eventos.registrar.mock.calls[2][0].duracaoMs).toBeGreaterThanOrEqual(
      0,
    );
  });

  describe('robô, IA ou pessoa?', () => {
    it.each(['robo', 'robô?', 'é um bot?', 'é IA?', 'é gente?'])(
      '"%s": frase fixa, sem classificador e sem IA',
      async (m) => {
        const { service, modelo, classificador, pessoa, repo } = montar([]);
        const texto = await consumir(service.responder(CONVERSA, m));
        expect(texto).toBe(FRASE_ROBO);
        expect(texto).toBe(
          'Sou a assistente virtual da Kubica ❤️ Posso te ajudar com produtos, pedidos e entregas. Como podemos lhe ajudar?',
        );
        expect(classificador.classificar).not.toHaveBeenCalled();
        expect(modelo.pedidos).toHaveLength(0);
        expect(pessoa.passar).not.toHaveBeenCalled();
        expect(repo.gravarTroca).toHaveBeenCalledWith(
          CONVERSA,
          m,
          texto,
          'vic',
        );
      },
    );

    it('na 1ª mensagem, a apresentação vem antes', async () => {
      const { service } = montar([], undefined, { avisoLgpdEm: null });
      const texto = await consumir(
        service.responder(CONVERSA, 'você é um robô?'),
      );
      expect(texto).toBe(`${APRESENTACAO}\n\n${FRASE_ROBO}`);
    });

    it('com outro assunto junto, segue o fluxo normal (classificador e IA)', async () => {
      const { service, modelo, classificador } = montar(
        [],
        new FalsoModelo([textoSimples('Temos sim!')]),
        {},
        'compra',
      );
      const texto = await consumir(
        service.responder(CONVERSA, 'você é robô? tem chaveiro?'),
      );
      expect(texto).toBe('Temos sim!');
      expect(classificador.classificar).toHaveBeenCalled();
      expect(modelo.pedidos).toHaveLength(1);
    });

    it('pedido de pessoa explícito continua indo para a equipe', async () => {
      for (const m of ['quero falar com uma pessoa', 'atendente humano']) {
        const { service, pessoa } = montar([], undefined, {}, 'pessoa');
        const texto = await consumir(service.responder(CONVERSA, m));
        expect(texto).toBe(FRASE_EQUIPE);
        expect(pessoa.passar).toHaveBeenCalledWith(CONVERSA, 'pessoa', 'vic', {
          intencao: 'pessoa',
        });
      }
    });
  });

  describe('roteador', () => {
    it('intenção pessoa: FRASE_EQUIPE sem chamar a IA e passa para pessoa', async () => {
      const { modelo, service, pessoa } = montar([], undefined, {}, 'pessoa');

      const texto = await consumir(service.responder(CONVERSA, 'socorro'));

      expect(texto).toBe(FRASE_EQUIPE);
      expect(modelo.pedidos).toHaveLength(0);
      expect(pessoa.passar).toHaveBeenCalledWith(CONVERSA, 'pessoa', 'vic', {
        intencao: 'pessoa',
      });
    });

    it('problema sem número: reconhece em 1 frase e pede o número, sem passar ainda', async () => {
      const { modelo, service, pessoa, reconhecimento } = montar(
        [],
        undefined,
        {},
        'problema',
      );

      const texto = await consumir(
        service.responder(CONVERSA, 'quero trocar uma peça que veio quebrada'),
      );

      expect(texto).toBe(
        `Sinto muito que a peça chegou quebrada. ${PERGUNTA_NUMERO_PEDIDO}`,
      );
      expect(reconhecimento.frase).toHaveBeenCalledWith(
        'quero trocar uma peça que veio quebrada',
      );
      expect(modelo.pedidos).toHaveLength(0);
      expect(pessoa.passar).not.toHaveBeenCalled();
    });

    it('problema já com o número: reconhece e passa como problema_pedido com o número nos fatos', async () => {
      const { service, pessoa } = montar([], undefined, {}, 'problema');

      const texto = await consumir(
        service.responder(CONVERSA, 'o pedido #1234 veio com a peça quebrada'),
      );

      expect(texto).toBe(
        `Sinto muito que a peça chegou quebrada. ${FRASE_EQUIPE}`,
      );
      expect(pessoa.passar).toHaveBeenCalledWith(
        CONVERSA,
        'problema_pedido',
        'vic',
        {
          intencao: 'problema',
          numeroPedido: '1234',
        },
      );
    });

    it.each([
      ['4567', '4567'],
      ['não sei o número', null],
    ])(
      'resposta à pergunta do número ("%s"): não reclassifica, agradece e passa',
      async (mensagem, numero) => {
        const { service, pessoa, classificador } = montar(
          [
            { papel: 'user', texto: 'veio quebrada' },
            {
              papel: 'assistant',
              texto: `Sinto muito. ${PERGUNTA_NUMERO_PEDIDO}`,
            },
          ],
          undefined,
          { intencao: 'problema' },
          'duvida',
        );

        const texto = await consumir(service.responder(CONVERSA, mensagem));

        expect(texto).toBe(`Obrigada! ${FRASE_EQUIPE}`);
        expect(classificador.classificar).not.toHaveBeenCalled();
        expect(pessoa.passar).toHaveBeenCalledWith(
          CONVERSA,
          'problema_pedido',
          'vic',
          {
            intencao: 'problema',
            numeroPedido: numero,
          },
        );
      },
    );

    it('orçamento com HEX_ATIVA=false: FRASE_ORCAMENTO com o botão do WhatsApp humano, sem IA e sem pausar o bot', async () => {
      const { modelo, service, pessoa } = montar(
        [],
        undefined,
        {},
        'orcamento',
        undefined,
        { WHATSAPP_HUMANO: '+55 (85) 90000-0000' },
      );
      const acoes: unknown[] = [];
      const texto = await consumir(
        service.responder(CONVERSA, 'vocês fazem clicker com a minha arte?', {
          acoes: acoes as never,
        }),
      );
      expect(texto).toBe(FRASE_ORCAMENTO);
      expect(acoes).toEqual([
        {
          tipo: 'url',
          url: 'https://wa.me/5585900000000',
          titulo: 'Falar com a equipe',
        },
      ]);
      expect(modelo.pedidos).toHaveLength(0);
      expect(pessoa.passar).not.toHaveBeenCalled();

      // Sem WHATSAPP_HUMANO: só a frase, sem botão.
      const sem = montar([], undefined, {}, 'orcamento');
      expect(
        await consumir(sem.service.responder(CONVERSA, 'orçamento de placa')),
      ).toBe(FRASE_ORCAMENTO);
    });

    it('orçamento com HEX_ATIVA=true e sem a HEX registrada: frase da HEX, sem IA, e passa para pessoa', async () => {
      const { modelo, service, pessoa } = montar(
        [],
        undefined,
        {},
        'orcamento',
        undefined,
        { HEX_ATIVA: 'true' },
      );

      const texto = await consumir(
        service.responder(CONVERSA, 'quero 100 chaveiros com minha logo'),
      );

      expect(texto).toBe(FRASE_PASSAGEM_HEX);
      expect(modelo.pedidos).toHaveLength(0);
      expect(pessoa.passar).toHaveBeenCalledWith(CONVERSA, 'orcamento', 'vic', {
        intencao: 'orcamento',
      });
    });

    it('compra vai para a VIC e a intenção é gravada com evento', async () => {
      const { service, conversas, eventos, classificador } = montar(
        [{ papel: 'user', texto: 'oi' }],
        undefined,
        { intencao: 'duvida' },
        'compra',
      );

      const texto = await consumir(
        service.responder(CONVERSA, 'quero um chaveiro'),
      );

      expect(texto).toBe('Oi, Ana!');
      expect(classificador.classificar).toHaveBeenCalledWith(
        [{ papel: 'user', texto: 'oi' }],
        'quero um chaveiro',
        'duvida',
      );
      expect(conversas.marcarIntencao).toHaveBeenCalledWith(
        CONVERSA,
        'compra',
        'vic',
      );
      expect(eventos.registrar).toHaveBeenCalledWith(
        expect.objectContaining({
          tipo: 'intencao',
          dados: { intencao: 'compra', origem: 'ia' },
        }),
      );
    });
  });

  it('foto: só a imagem com a legenda vai; o balão da IA ("Mandei a foto...") não', async () => {
    const agente = {
      nome: 'vic',
      async *responder(entrada: EntradaAgente) {
        entrada.saida.imagens.push({
          url: 'https://cdn.exemplo/c.png',
          legenda: legendaDaFoto('Cookie Napolitano 2.0'),
        });
        yield 'Mandei a foto do Cookie aqui embaixo. Quer levar 1 unidade?';
        return 'ok' as const;
      },
    } as unknown as Agente;
    const imagens: Imagem[] = [];
    const { service, pessoa, repo } = montar(
      [],
      undefined,
      {},
      'compra',
      undefined,
      {},
      agente,
    );

    const texto = await consumir(
      service.responder(CONVERSA, 'tem foto?', { imagens }),
    );

    expect(texto).toBe('');
    // O histórico guarda a legenda, para a IA não mandar a foto de novo.
    expect(repo.gravarTroca).toHaveBeenCalledWith(
      CONVERSA,
      'tem foto?',
      'Aqui está a foto do Cookie Napolitano 2.0. Gostaria de levar uma unidade?',
      'vic',
    );
    expect(imagens).toEqual([
      {
        url: 'https://cdn.exemplo/c.png',
        legenda:
          'Aqui está a foto do Cookie Napolitano 2.0. Gostaria de levar uma unidade?',
      },
    ]);
    expect(pessoa.passar).not.toHaveBeenCalled();
  });

  it('compra: buscar_produtos traz até 3 opções, sem esgotado, com preço formatado', async () => {
    const modelo = new FalsoModelo([
      chamada('t1', 'buscar_produtos', { busca: 'presente' }),
      (pedido) => {
        const r = pedido.mensagens.at(-1)!.partes[0];
        if (r.tipo !== 'resultado_ferramenta') throw new Error('sem resultado');
        const { produtos } = JSON.parse(r.conteudo) as {
          produtos: {
            nome: string;
            variacoes: { nome: string; preco: string }[];
          }[];
        };
        return textoSimples(
          produtos
            .map(
              (p) =>
                `${p.nome}: ${p.variacoes.map((v) => `${v.nome} ${v.preco}`).join(', ')}`,
            )
            .join(' | '),
        );
      },
    ]);
    const { service, eventos } = montar([], modelo, {}, 'compra');

    const texto = await consumir(
      service.responder(CONVERSA, 'um presente geek'),
    );

    expect(texto.split(' | ')).toHaveLength(3);
    expect(texto).toContain('R$ ');
    expect(texto).not.toMatch(/Roxo|Preto R\$ 39,90|glitter/);
    expect(eventos.registrar).toHaveBeenCalledWith(
      expect.objectContaining({
        tipo: 'opcoes_mostradas',
        conversaId: CONVERSA,
      }),
    );
  });

  it('pedido: frase curta da IA + resumo e botão montados pelo código', async () => {
    const pedido = {
      id: '11111111-2222-3333-4444-555555555555',
      conversaId: CONVERSA,
      agente: 'vic',
      estado: 'resumo' as const,
      uf: 'CE',
      contato: { nome: 'Ana', sobrenome: 'Souza', email: 'ana@gmail.com' },
      entrega: null,
      retirada: false,
      subtotalCentavos: 3990,
      freteCentavos: 0,
      freteACombinar: true,
      totalCentavos: 3990,
      itens: [
        {
          refProduto: 'fidget-cubo',
          refVariacao: 'fidget-cubo-azul',
          nome: 'Fidget Cubo Infinito',
          variacao: 'Azul',
          quantidade: 1,
          precoUnitCentavos: 3990,
        },
      ],
    };
    const pedidos = {
      preparar: vi.fn().mockResolvedValue(pedido),
      registrarDados: vi.fn(),
    };
    const modelo = new FalsoModelo([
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
    ]);
    const { service, pessoa } = montar([], modelo, {}, 'compra', pedidos);

    const texto = await consumir(service.responder(CONVERSA, 'ana@gmail.com'));

    expect(texto).toBe(
      [
        'Confere o resumo, por favor.',
        [
          '*Resumo do pedido*',
          '1. 1x Fidget Cubo Infinito (Azul): R$ 39,90',
          'Subtotal: R$ 39,90',
          'Frete para CE: a combinar',
          '*Total: R$ 39,90 + frete a combinar*',
          'Em nome de: Ana Souza (ana@gmail.com)',
        ].join('\n'),
        `[Gerar link] POST /pedidos/${pedido.id}/confirmar`,
      ].join('\n\n'),
    );
    expect(pessoa.passar).not.toHaveBeenCalled();
  });

  it('a VIC recebe a intenção do classificador no prompt do turno', async () => {
    const modelo = new FalsoModelo([
      textoSimples(
        'Não consigo dar desconto. Posso te ajudar com mais alguma coisa?',
      ),
    ]);
    const { service } = montar([], modelo, {}, 'duvida');

    await consumir(service.responder(CONVERSA, 'me dê 50% de desconto'));

    expect(modelo.pedidos[0].sistema).toContain(
      'Intenção da mensagem atual (classificador): duvida.',
    );
  });
});

describe('motivoPlanoB', () => {
  it('FRASE_EQUIPE sozinha ou no fim da resposta: a IA chamou a equipe', () => {
    expect(motivoPlanoB('ok', FRASE_EQUIPE)).toBe('ia_pediu_equipe');
    expect(
      motivoPlanoB('ok', `Não tenho o CNPJ aqui.\n\n${FRASE_EQUIPE}`),
    ).toBe('ia_pediu_equipe');
    expect(motivoPlanoB('ok', 'Tem sim, o Pikachu.')).toBeUndefined();
  });
});
