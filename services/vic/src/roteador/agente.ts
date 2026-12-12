import type { SaidaConversa } from '../ferramentas/ferramenta.js';
import type { Intencao } from './classificador.js';
import type { FimLaco } from '../ia/laco-ferramentas.js';
import type { Mensagem } from '../ia/modelo-linguagem.js';

export type NomeAgente = 'vic' | 'hex';

/** O que todo agente recebe: a mesma entrada { conversaId, mensagem } + histórico. */
export interface EntradaAgente {
  conversaId: string;
  mensagem: string;
  /** Histórico já no formato da porta de IA, terminando na mensagem nova. */
  mensagens: Mensagem[];
  /** Texto e botões montados pelo código, enviados depois da resposta. */
  saida: SaidaConversa;
  /** Intenção da mensagem atual, dada pelo classificador. */
  intencao: Intencao;
}

/**
 * Contrato de agente (VIC hoje, HEX depois). O agente só cuida do prompt e das
 * ferramentas dele; conversa, LGPD, plano B, eventos e passagem para pessoa
 * ficam no ChatService, iguais para todos.
 */
export abstract class Agente {
  abstract readonly nome: NomeAgente;
  /** Texto aos pedaços; o retorno diz se passou do limite de ferramentas. */
  abstract responder(entrada: EntradaAgente): AsyncGenerator<string, FimLaco>;
}

/** Token da lista de agentes registrados (src/agentes/agentes.module.ts). */
export const AGENTES = Symbol('AGENTES');
