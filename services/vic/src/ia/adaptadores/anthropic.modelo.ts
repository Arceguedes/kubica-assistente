import Anthropic from '@anthropic-ai/sdk';
import {
  ModeloLinguagem,
  type Evento,
  type Ferramenta,
  type Mensagem,
  type PedidoConversa,
} from '../modelo-linguagem.js';

export const PROVEDOR_ANTHROPIC = 'anthropic';
export const MODELO_PADRAO = 'claude-sonnet-5-5';

/** Só o pedaço do cliente que o adaptador usa (facilita simular nos testes). */
export type ClienteAnthropic = Pick<Anthropic, 'messages'>;

/** Cria o adaptador com a chave da VIC. Falta de chave = erro na partida. */
export function criarModeloAnthropic(
  apiKey: string | undefined,
  modelo: string | undefined,
): AnthropicModelo {
  if (!apiKey) {
    throw new Error('Falta VIC_ANTHROPIC_API_KEY no .env da raiz');
  }
  const cliente = new Anthropic({ apiKey, timeout: 30_000, maxRetries: 2 });
  return new AnthropicModelo(cliente, modelo || MODELO_PADRAO);
}

export class AnthropicModelo extends ModeloLinguagem {
  constructor(
    private readonly cliente: ClienteAnthropic,
    readonly modelo: string,
  ) {
    super();
  }

  async *conversar(pedido: PedidoConversa): AsyncGenerator<Evento> {
    const stream = this.cliente.messages.stream({
      model: this.modelo,
      max_tokens: pedido.maxTokens,
      system: pedido.sistema,
      messages: paraMensagensAnthropic(pedido.mensagens),
      ...(pedido.ferramentas.length
        ? { tools: pedido.ferramentas.map(paraFerramentaAnthropic) }
        : {}),
      // Atendimento por chat: respostas curtas, pouco raciocínio.
      output_config: { effort: 'low' },
    });

    for await (const evento of stream) {
      if (
        evento.type === 'content_block_delta' &&
        evento.delta.type === 'text_delta'
      ) {
        yield { tipo: 'texto', texto: evento.delta.text };
      }
    }

    const final = await stream.finalMessage();
    for (const bloco of final.content) {
      if (bloco.type === 'tool_use') {
        yield {
          tipo: 'chamada_ferramenta',
          id: bloco.id,
          nome: bloco.name,
          argumentos: (bloco.input ?? {}) as Record<string, unknown>,
        };
      }
    }
    // A resposta inteira volta igual na próxima rodada (inclui blocos de
    // raciocínio, que a API exige de volta sem alteração no laço de ferramenta).
    yield {
      tipo: 'nativo',
      provedor: PROVEDOR_ANTHROPIC,
      dados: final.content,
    };
    yield {
      tipo: 'fim',
      motivo: paraMotivo(final.stop_reason),
      tokensEntrada: final.usage.input_tokens,
      tokensSaida: final.usage.output_tokens,
    };
  }
}

export function paraMotivo(
  stopReason: Anthropic.StopReason | null,
): 'concluiu' | 'ferramenta' | 'limite' {
  if (stopReason === 'tool_use') return 'ferramenta';
  if (stopReason === 'max_tokens') return 'limite';
  return 'concluiu';
}

export function paraFerramentaAnthropic(f: Ferramenta): Anthropic.Tool {
  return {
    name: f.nome,
    description: f.descricao,
    input_schema: f.parametros as Anthropic.Tool.InputSchema,
  };
}

export function paraMensagensAnthropic(
  mensagens: Mensagem[],
): Anthropic.MessageParam[] {
  return mensagens
    .map((m): Anthropic.MessageParam => {
      const role = m.papel === 'usuario' ? 'user' : 'assistant';
      const nativo = m.partes.find(
        (p) => p.tipo === 'nativo' && p.provedor === PROVEDOR_ANTHROPIC,
      );
      if (nativo?.tipo === 'nativo') {
        return {
          role,
          content: nativo.dados as Anthropic.ContentBlockParam[],
        };
      }
      const content: Anthropic.ContentBlockParam[] = [];
      for (const p of m.partes) {
        if (p.tipo === 'texto' && p.texto) {
          content.push({ type: 'text', text: p.texto });
        } else if (p.tipo === 'chamada_ferramenta') {
          content.push({
            type: 'tool_use',
            id: p.id,
            name: p.nome,
            input: p.argumentos,
          });
        } else if (p.tipo === 'resultado_ferramenta') {
          content.push({
            type: 'tool_result',
            tool_use_id: p.id,
            content: p.conteudo,
            ...(p.erro ? { is_error: true } : {}),
          });
        }
      }
      return { role, content };
    })
    .filter((m) => m.content.length > 0);
}
