import { ChatService } from './chat.service.js';
import type { ChatRepository } from './chat.repository.js';
import {
  chamada,
  FalsoModelo,
  textoSimples,
} from '../ia/adaptadores/falso.modelo.js';
import { RegistroFerramentas } from '../ferramentas/registro.js';
import { FRASE_EQUIPE, SYSTEM_PROMPT } from '../prompt.js';

const CONVERSA = '5b0d8f0e-6c1a-4a53-9a55-2f0f4a1c9a11';

function montar(
  historico: { papel: 'user' | 'assistant'; texto: string }[],
  modelo = new FalsoModelo([textoSimples('Oi, ', 'Ana!')]),
) {
  const repo = {
    ultimas: vi.fn().mockResolvedValue(historico),
    gravarTroca: vi.fn().mockResolvedValue(undefined),
  };
  const service = new ChatService(
    repo as unknown as ChatRepository,
    modelo,
    new RegistroFerramentas(),
  );
  return { repo, modelo, service };
}

async function consumir(gen: AsyncGenerator<string>): Promise<string> {
  let texto = '';
  for await (const pedaco of gen) texto += pedaco;
  return texto;
}

describe('ChatService', () => {
  it('(a) resposta só de texto: devolve em pedaços e grava a troca no fim', async () => {
    const { repo, service } = montar([]);

    const texto = await consumir(service.responder(CONVERSA, 'meu nome é Ana'));

    expect(texto).toBe('Oi, Ana!');
    expect(repo.ultimas).toHaveBeenCalledWith(CONVERSA, 20);
    expect(repo.gravarTroca).toHaveBeenCalledWith(
      CONVERSA,
      'meu nome é Ana',
      'Oi, Ana!',
    );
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

  it('não grava nada se o modelo falhar no meio da resposta', async () => {
    const modelo = new FalsoModelo([
      () => {
        throw new Error('falha de rede');
      },
    ]);
    const { repo, service } = montar([], modelo);

    await expect(consumir(service.responder(CONVERSA, 'oi'))).rejects.toThrow(
      'falha de rede',
    );
    expect(repo.gravarTroca).not.toHaveBeenCalled();
  });

  it('(b) chama consultar_prazo com uf "pe" e responde 7 dias úteis', async () => {
    const modelo = new FalsoModelo([
      chamada('t1', 'consultar_prazo', { uf: 'pe' }),
      (pedido) => {
        // Responde com o total que a ferramenta devolveu de verdade.
        const ultima = pedido.mensagens.at(-1)!;
        const resultado = ultima.partes[0];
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
    // Segunda rodada leva a chamada (assistente) e o resultado (usuario).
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
    // No banco, só o texto.
    expect(repo.gravarTroca).toHaveBeenCalledWith(
      CONVERSA,
      'prazo pra Recife?',
      'Para PE, chega em 7 dias úteis.',
    );
  });

  it('(c) 4 rodadas seguidas de ferramenta: responde FRASE_EQUIPE', async () => {
    const modelo = new FalsoModelo(
      [1, 2, 3, 4].map((n) =>
        chamada(`t${n}`, 'consultar_prazo', { uf: 'CE' }),
      ),
    );
    const { repo, service } = montar([], modelo);

    const texto = await consumir(service.responder(CONVERSA, 'prazo?'));

    expect(texto).toBe(FRASE_EQUIPE);
    expect(modelo.pedidos).toHaveLength(4);
    expect(repo.gravarTroca).toHaveBeenCalledWith(
      CONVERSA,
      'prazo?',
      FRASE_EQUIPE,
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
});
