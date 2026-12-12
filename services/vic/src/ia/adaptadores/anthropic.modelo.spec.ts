import type Anthropic from '@anthropic-ai/sdk';
import type { Evento, Mensagem } from '../modelo-linguagem.js';
import {
  AnthropicModelo,
  criarModeloAnthropic,
  MODELO_PADRAO,
  paraMensagensAnthropic,
  type ClienteAnthropic,
} from './anthropic.modelo.js';

/** SDK simulado: messages.stream devolve eventos e uma mensagem final. */
function simularSdk(
  eventos: unknown[],
  final: Partial<Anthropic.Message>,
): { cliente: ClienteAnthropic; stream: ReturnType<typeof vi.fn> } {
  const stream = vi.fn().mockReturnValue({
    async *[Symbol.asyncIterator]() {
      for (const e of eventos) yield e;
    },
    finalMessage: vi.fn().mockResolvedValue({
      content: [],
      stop_reason: 'end_turn',
      usage: { input_tokens: 0, output_tokens: 0 },
      ...final,
    }),
  });
  return {
    cliente: { messages: { stream } } as unknown as ClienteAnthropic,
    stream,
  };
}

async function coletar(it: AsyncIterable<Evento>): Promise<Evento[]> {
  const lista: Evento[] = [];
  for await (const e of it) lista.push(e);
  return lista;
}

const pedidoBase = {
  sistema: 'sistema',
  mensagens: [
    { papel: 'usuario', partes: [{ tipo: 'texto', texto: 'oi' }] },
  ] as Mensagem[],
  ferramentas: [],
  maxTokens: 600,
};

describe('AnthropicModelo', () => {
  it('traduz texto em streaming e o fim (concluiu, tokens)', async () => {
    const { cliente } = simularSdk(
      [
        { type: 'message_start' },
        {
          type: 'content_block_delta',
          delta: { type: 'text_delta', text: 'Oi, ' },
        },
        {
          type: 'content_block_delta',
          delta: { type: 'text_delta', text: 'Ana!' },
        },
        {
          type: 'content_block_delta',
          delta: { type: 'thinking_delta', thinking: 'x' },
        },
      ],
      {
        stop_reason: 'end_turn',
        usage: { input_tokens: 12, output_tokens: 3 } as Anthropic.Usage,
      },
    );

    const eventos = await coletar(
      new AnthropicModelo(cliente, MODELO_PADRAO).conversar(pedidoBase),
    );

    expect(eventos.filter((e) => e.tipo === 'texto')).toEqual([
      { tipo: 'texto', texto: 'Oi, ' },
      { tipo: 'texto', texto: 'Ana!' },
    ]);
    expect(eventos.at(-1)).toEqual({
      tipo: 'fim',
      motivo: 'concluiu',
      tokensEntrada: 12,
      tokensSaida: 3,
    });
  });

  it('traduz tool_use em chamada_ferramenta e stop tool_use em motivo ferramenta', async () => {
    const content = [
      { type: 'thinking', thinking: '', signature: 'sig' },
      {
        type: 'tool_use',
        id: 'tu_1',
        name: 'consultar_prazo',
        input: { uf: 'PE' },
      },
    ] as unknown as Anthropic.ContentBlock[];
    const { cliente } = simularSdk([], { content, stop_reason: 'tool_use' });

    const eventos = await coletar(
      new AnthropicModelo(cliente, MODELO_PADRAO).conversar(pedidoBase),
    );

    expect(eventos).toContainEqual({
      tipo: 'chamada_ferramenta',
      id: 'tu_1',
      nome: 'consultar_prazo',
      argumentos: { uf: 'PE' },
    });
    // A resposta inteira volta intacta como 'nativo' (inclui o thinking).
    expect(eventos).toContainEqual({
      tipo: 'nativo',
      provedor: 'anthropic',
      dados: content,
    });
    expect(eventos.at(-1)).toMatchObject({ tipo: 'fim', motivo: 'ferramenta' });
  });

  it('max_tokens vira motivo limite', async () => {
    const { cliente } = simularSdk([], { stop_reason: 'max_tokens' });
    const eventos = await coletar(
      new AnthropicModelo(cliente, MODELO_PADRAO).conversar(pedidoBase),
    );
    expect(eventos.at(-1)).toMatchObject({ motivo: 'limite' });
  });

  it('envia modelo, sistema, maxTokens e ferramentas no formato do SDK', async () => {
    const { cliente, stream } = simularSdk([], {});
    const parametros = {
      type: 'object' as const,
      properties: { uf: { type: 'string', enum: ['CE'] } },
      required: ['uf'],
    };

    await coletar(
      new AnthropicModelo(cliente, 'claude-teste').conversar({
        ...pedidoBase,
        ferramentas: [
          { nome: 'consultar_prazo', descricao: 'prazo', parametros },
        ],
      }),
    );

    expect(stream).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'claude-teste',
        max_tokens: 600,
        system: 'sistema',
        messages: [{ role: 'user', content: [{ type: 'text', text: 'oi' }] }],
        tools: [
          {
            name: 'consultar_prazo',
            description: 'prazo',
            input_schema: parametros,
          },
        ],
      }),
    );
  });

  it('sem ferramentas, não manda o campo tools', async () => {
    const { cliente, stream } = simularSdk([], {});
    await coletar(
      new AnthropicModelo(cliente, MODELO_PADRAO).conversar(pedidoBase),
    );
    expect(stream.mock.calls[0][0]).not.toHaveProperty('tools');
  });
});

describe('paraMensagensAnthropic', () => {
  it('traduz chamada e resultado de ferramenta (com erro)', () => {
    const mensagens: Mensagem[] = [
      { papel: 'usuario', partes: [{ tipo: 'texto', texto: 'prazo?' }] },
      {
        papel: 'assistente',
        partes: [
          { tipo: 'texto', texto: 'Vou ver.' },
          {
            tipo: 'chamada_ferramenta',
            id: 't1',
            nome: 'f',
            argumentos: { a: 1 },
          },
        ],
      },
      {
        papel: 'usuario',
        partes: [
          {
            tipo: 'resultado_ferramenta',
            id: 't1',
            conteudo: 'ruim',
            erro: true,
          },
        ],
      },
    ];

    expect(paraMensagensAnthropic(mensagens)).toEqual([
      { role: 'user', content: [{ type: 'text', text: 'prazo?' }] },
      {
        role: 'assistant',
        content: [
          { type: 'text', text: 'Vou ver.' },
          { type: 'tool_use', id: 't1', name: 'f', input: { a: 1 } },
        ],
      },
      {
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: 't1',
            content: 'ruim',
            is_error: true,
          },
        ],
      },
    ]);
  });

  it('usa o conteúdo nativo da anthropic sem alterar e ignora o de outro provedor', () => {
    const nativo = [{ type: 'thinking', thinking: '', signature: 's' }];
    const [daAnthropic, deOutro] = paraMensagensAnthropic([
      {
        papel: 'assistente',
        partes: [
          { tipo: 'texto', texto: 'ignorado' },
          { tipo: 'nativo', provedor: 'anthropic', dados: nativo },
        ],
      },
      {
        papel: 'assistente',
        partes: [
          { tipo: 'nativo', provedor: 'outro', dados: 'x' },
          { tipo: 'texto', texto: 'oi' },
        ],
      },
    ]);

    expect(daAnthropic.content).toBe(nativo);
    expect(deOutro.content).toEqual([{ type: 'text', text: 'oi' }]);
  });

  it('descarta texto vazio e mensagens que ficam sem conteúdo', () => {
    expect(
      paraMensagensAnthropic([
        { papel: 'assistente', partes: [{ tipo: 'texto', texto: '' }] },
      ]),
    ).toEqual([]);
  });
});

describe('criarModeloAnthropic', () => {
  it('sem chave, falha com mensagem clara', () => {
    expect(() => criarModeloAnthropic(undefined, undefined)).toThrow(
      'Falta VIC_ANTHROPIC_API_KEY',
    );
  });

  it('usa claude-sonnet-5-5 quando IA_MODELO não vem', () => {
    expect(criarModeloAnthropic('chave-de-teste', undefined).modelo).toBe(
      'claude-sonnet-5-5',
    );
    expect(criarModeloAnthropic('chave-de-teste', 'outro').modelo).toBe(
      'outro',
    );
  });
});
