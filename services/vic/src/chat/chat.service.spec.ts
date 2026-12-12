import { ChatService } from './chat.service.js';
import type { ChatRepository } from './chat.repository.js';
import { FalsoModelo, textoSimples } from '../ia/adaptadores/falso.modelo.js';
import { RegistroFerramentas } from '../ferramentas/registro.js';
import { SYSTEM_PROMPT } from '../prompt.js';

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
      { papel: 'usuario', partes: [{ tipo: 'texto', texto: 'meu nome é Ana' }] },
      { papel: 'assistente', partes: [{ tipo: 'texto', texto: 'Prazer, Ana!' }] },
      { papel: 'usuario', partes: [{ tipo: 'texto', texto: 'qual é meu nome?' }] },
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
});

