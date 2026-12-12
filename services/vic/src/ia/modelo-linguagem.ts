/**
 * Porta da VIC para modelos de linguagem.
 * Só tipos e a classe abstrata: nenhum SDK entra aqui. Cada provedor de IA
 * vive em src/ia/adaptadores e traduz destes tipos para os dele.
 */

export type Parte =
  | { tipo: 'texto'; texto: string }
  | {
      tipo: 'chamada_ferramenta';
      id: string;
      nome: string;
      argumentos: Record<string, unknown>;
    }
  | {
      tipo: 'resultado_ferramenta';
      id: string;
      conteudo: string;
      erro?: boolean;
    }
  /**
   * Conteúdo próprio de um provedor que precisa voltar intacto na próxima
   * rodada (ex.: blocos de raciocínio). Quem não é o `provedor` ignora.
   * O ChatService só copia, nunca lê.
   */
  | { tipo: 'nativo'; provedor: string; dados: unknown };

export interface Mensagem {
  papel: 'usuario' | 'assistente';
  partes: Parte[];
}

/** JSON Schema de um objeto (os argumentos da ferramenta). */
export interface EsquemaObjeto {
  type: 'object';
  properties: Record<string, unknown>;
  required?: string[];
  additionalProperties?: boolean;
  [chave: string]: unknown;
}

export interface Ferramenta {
  nome: string;
  descricao: string;
  parametros: EsquemaObjeto;
}

export type Evento =
  | { tipo: 'texto'; texto: string }
  | {
      tipo: 'chamada_ferramenta';
      id: string;
      nome: string;
      argumentos: Record<string, unknown>;
    }
  /** Ver Parte 'nativo': o ChatService devolve isto na mensagem da assistente. */
  | { tipo: 'nativo'; provedor: string; dados: unknown }
  | {
      tipo: 'fim';
      motivo: 'concluiu' | 'ferramenta' | 'limite';
      tokensEntrada: number;
      tokensSaida: number;
    };

export interface PedidoConversa {
  sistema: string;
  mensagens: Mensagem[];
  ferramentas: Ferramenta[];
  maxTokens: number;
}

export abstract class ModeloLinguagem {
  abstract conversar(pedido: PedidoConversa): AsyncIterable<Evento>;
}
