import { FRASE_EQUIPE, FRASE_PASSAGEM_HEX } from '../frases.js';
import type { NomeAgente } from './agente.js';
import type { Intencao } from './classificador.js';

export type Destino =
  | { tipo: 'agente'; agente: NomeAgente }
  /** Problema com pedido: o código reconhece, pede o número e passa para a equipe. */
  | { tipo: 'problema' }
  /** Orçamento sem HEX: FRASE_ORCAMENTO com o botão do WhatsApp humano; o bot segue. */
  | { tipo: 'orcamento' }
  | {
      tipo: 'pessoa';
      motivo: 'pessoa' | 'orcamento';
      frase: string;
    };

/**
 * Para onde vai cada intenção. Orçamento: com HEX_ATIVA=true, vai para a HEX
 * (registrada em src/agentes/agentes.module.ts) ou, enquanto ela não estiver
 * registrada, FRASE_PASSAGEM_HEX e a equipe; com HEX_ATIVA=false (padrão),
 * FRASE_ORCAMENTO.
 */
export function rotear(
  intencao: Intencao,
  disponiveis: readonly NomeAgente[],
  hexAtiva = false,
): Destino {
  if (intencao === 'problema') return { tipo: 'problema' };
  if (intencao === 'pessoa') {
    return { tipo: 'pessoa', motivo: 'pessoa', frase: FRASE_EQUIPE };
  }
  if (intencao === 'orcamento') {
    if (!hexAtiva) return { tipo: 'orcamento' };
    return disponiveis.includes('hex')
      ? { tipo: 'agente', agente: 'hex' }
      : { tipo: 'pessoa', motivo: 'orcamento', frase: FRASE_PASSAGEM_HEX };
  }
  return { tipo: 'agente', agente: 'vic' };
}
