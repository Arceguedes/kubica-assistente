import { FRASE_EQUIPE, FRASE_PASSAGEM_HEX } from '../frases.js';
import type { NomeAgente } from './agente.js';
import type { Intencao } from './classificador.js';

export type Destino =
  | { tipo: 'agente'; agente: NomeAgente }
  /** Problema com pedido: o código reconhece, pede o número e passa para a equipe. */
  | { tipo: 'problema' }
  | {
      tipo: 'pessoa';
      motivo: 'pessoa' | 'orcamento';
      frase: string;
    };

/**
 * Para onde vai cada intenção. Quando a HEX for registrada em
 * src/agentes/agentes.module.ts, "orcamento" passa a ir para ela sozinho.
 */
export function rotear(
  intencao: Intencao,
  disponiveis: readonly NomeAgente[],
): Destino {
  if (intencao === 'problema') return { tipo: 'problema' };
  if (intencao === 'pessoa') {
    return { tipo: 'pessoa', motivo: 'pessoa', frase: FRASE_EQUIPE };
  }
  if (intencao === 'orcamento') {
    return disponiveis.includes('hex')
      ? { tipo: 'agente', agente: 'hex' }
      : { tipo: 'pessoa', motivo: 'orcamento', frase: FRASE_PASSAGEM_HEX };
  }
  return { tipo: 'agente', agente: 'vic' };
}
