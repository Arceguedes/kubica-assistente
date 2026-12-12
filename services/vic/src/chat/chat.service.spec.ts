import { ChatService } from './chat.service.js';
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
import { RegistroFerramentas } from '../ferramentas/registro.js';
import { AVISO_LGPD, FRASE_EQUIPE, SYSTEM_PROMPT } from '../prompt.js';

const CONVERSA = '5b0d8f0e-6c1a-4a53-9a55-2f0f4a1c9a11';
const AVISO = `${AVISO_LGPD}\n\n`;

function montar(
  historico: { papel: 'user' | 'assistant'; texto: string }[],
  modelo = new FalsoModelo([textoSimples('Oi, ', 'Ana!')]),
  conversa: Partial<Conversa> = {},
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
  };
  const eventos = { registrar: vi.fn().mockResolvedValue(undefined) };
  const pessoa = { passar: vi.fn().mockResolvedValue(undefined) };
  const service = new ChatService(
    repo as unknown as ChatRepository,
    modelo,
    new RegistroFerramentas(),
    conversas as unknown as ConversasRepository,
    eventos as unknown as EventosService,
    pessoa as unknown as PessoaService,
  );
  return { repo, modelo, service, conversas, eventos, pessoa };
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
    );
    expect(pessoa.passar).not.toHaveBeenCalled();
  });

  it('envia histórico, SYSTEM_PROMPT e maxTokens 600 ao modelo', async () => {
    const { modelo, service } = montar([
      { papel: 'user', texto: 'meu nome é Ana' },
      { papel: 'assistant', texto: 'Prazer, Ana!' },
    ]);

    await consumir(service.responder(CONVERSA, 'qual é meu nome?'));

    const [pedido] = modelo.pedidos;
    expect(pedido.sistema).toBe(SYSTEM_PROMPT);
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
    );
    expect(pessoa.passar).toHaveBeenCalledWith(CONVERSA, 'limite_ferramentas');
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
    it('1ª resposta começa com o aviso, posto pelo código', async () => {
      const { repo, service, conversas } = montar([], undefined, {
        avisoLgpdEm: null,
      });

      const texto = await consumir(service.responder(CONVERSA, 'oi'));

      expect(texto).toBe(`${AVISO}Oi, Ana!`);
      expect(repo.gravarTroca).toHaveBeenCalledWith(
        CONVERSA,
        'oi',
        `${AVISO}Oi, Ana!`,
      );
      expect(conversas.marcarAvisoLgpd).toHaveBeenCalledWith(CONVERSA);
    });

    it('depois da 1ª, não repete o aviso', async () => {
      const { service, conversas } = montar([]);

      const texto = await consumir(service.responder(CONVERSA, 'oi'));

      expect(texto).not.toContain(AVISO_LGPD);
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
      );
      expect(pessoa.passar).toHaveBeenCalledWith(CONVERSA, 'falha_ia');
    });

    it('IA falha no meio: o que já saiu fica e a FRASE_EQUIPE vem depois', async () => {
      const modelo = new FalsoModelo();
      vi.spyOn(modelo, 'conversar').mockImplementation(async function* () {
        yield { tipo: 'texto' as const, texto: 'Deixa eu ver' };
        throw new Error('caiu');
      });
      const { service, pessoa } = montar([], modelo);

      const texto = await consumir(service.responder(CONVERSA, 'oi'));

      expect(texto).toBe(`Deixa eu ver\n\n${FRASE_EQUIPE}`);
      expect(pessoa.passar).toHaveBeenCalledWith(CONVERSA, 'falha_ia');
    });

    it('resposta vazia: FRASE_EQUIPE e passa para pessoa', async () => {
      const { service, pessoa } = montar([], new FalsoModelo([textoSimples()]));

      const texto = await consumir(service.responder(CONVERSA, 'oi'));

      expect(texto).toBe(FRASE_EQUIPE);
      expect(pessoa.passar).toHaveBeenCalledWith(CONVERSA, 'resposta_vazia');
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
      expect(pessoa.passar).toHaveBeenCalledWith(CONVERSA, 'ia_pediu_equipe');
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

  it('grava os eventos mensagem_recebida e resposta_enviada (com duração)', async () => {
    const { service, eventos } = montar([]);

    await consumir(service.responder(CONVERSA, 'oi'));

    const tipos = eventos.registrar.mock.calls.map((c) => c[0].tipo);
    expect(tipos).toEqual(['mensagem_recebida', 'resposta_enviada']);
    expect(eventos.registrar.mock.calls[1][0].duracaoMs).toBeGreaterThanOrEqual(
      0,
    );
  });
});
