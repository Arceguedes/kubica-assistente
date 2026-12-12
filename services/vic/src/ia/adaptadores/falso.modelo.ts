import {
  ModeloLinguagem,
  type Evento,
  type PedidoConversa,
} from '../modelo-linguagem.js';

/** Uma rodada: eventos fixos ou calculados a partir do pedido recebido. */
export type Rodada = Evento[] | ((pedido: PedidoConversa) => Evento[]);

export const RESPOSTA_PADRAO_FALSO =
  'Oi! Eu sou a VIC, da Kubica. (modo de teste, sem IA)';

/**
 * Modelo de mentira: cada chamada a conversar() devolve a próxima rodada do
 * roteiro. Acabou o roteiro, responde um texto fixo. Não gasta crédito.
 */
export class FalsoModelo extends ModeloLinguagem {
  readonly pedidos: PedidoConversa[] = [];
  private proxima = 0;

  constructor(private readonly roteiro: Rodada[] = []) {
    super();
  }

  async *conversar(pedido: PedidoConversa): AsyncGenerator<Evento> {
    // Cópia: o chamador continua mexendo na lista de mensagens depois.
    this.pedidos.push(structuredClone(pedido));
    const rodada = this.roteiro[this.proxima++];
    const eventos =
      rodada === undefined
        ? textoSimples(RESPOSTA_PADRAO_FALSO)
        : typeof rodada === 'function'
          ? rodada(pedido)
          : rodada;
    for (const evento of eventos) yield evento;
  }
}

/** Atalho para roteiros: texto seguido de fim 'concluiu'. */
export function textoSimples(...textos: string[]): Evento[] {
  return [
    ...textos.map((texto): Evento => ({ tipo: 'texto', texto })),
    { tipo: 'fim', motivo: 'concluiu', tokensEntrada: 0, tokensSaida: 0 },
  ];
}

/** Atalho para roteiros: uma chamada de ferramenta seguida de fim 'ferramenta'. */
export function chamada(
  id: string,
  nome: string,
  argumentos: Record<string, unknown>,
): Evento[] {
  return [
    { tipo: 'chamada_ferramenta', id, nome, argumentos },
    { tipo: 'fim', motivo: 'ferramenta', tokensEntrada: 0, tokensSaida: 0 },
  ];
}
