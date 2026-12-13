import type { SaidaConversa } from '../ferramentas/ferramenta.js';
import type { Intencao } from './classificador.js';
import type { FimLaco } from '../ia/laco-ferramentas.js';
import type { Mensagem } from '../ia/modelo-linguagem.js';
import type { Canal } from '../conversas/conversas.repository.js';

/** O que o código sabe da cliente neste turno (vai no prompt do turno). */
export interface ContextoTurno {
  canal?: Canal;
  /** A apresentação ("Oi! Aqui é a Vic...") já vai nesta resposta. */
  primeiraMensagem?: boolean;
  /** Nome do perfil do WhatsApp, quando parece nome de pessoa. */
  nomePerfil?: string;
  /** UF presumida pelo DDD do WhatsApp (palpite, não certeza). */
  ufPresumida?: string;
  /** LINK_PRIVACIDADE: vai na resposta só se a pessoa perguntar de privacidade. */
  linkPrivacidade?: string;
}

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
  contexto?: ContextoTurno;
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
