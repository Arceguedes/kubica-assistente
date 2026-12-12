import { Injectable, Logger } from '@nestjs/common';
import { GraphApi } from './graph-api.js';
import { mascararWaId } from './mascarar.js';
import { VicCliente } from './vic.cliente.js';

/** O que interessa de uma mensagem recebida. */
export interface Recebida {
  id: string;
  waId: string;
  tipo: string;
  texto?: string;
  /** interactive.button_reply.id */
  botaoId?: string;
}

/** Igual à FRASE_EQUIPE da VIC: sem resposta dela, a cliente não fica no vácuo. */
export const FRASE_FALHA = 'Vou chamar a equipe da Kubica para te ajudar.';
export const FRASE_SO_TEXTO =
  'Por enquanto eu só consigo ler mensagens de texto. Pode me escrever?';
/** A Meta pode repetir o mesmo webhook (até 7 dias): guardamos os ids vistos. */
export const IDS_GUARDADOS = 5000;

/**
 * Mensagem do WhatsApp → VIC → resposta pela Graph API. Mensagens do mesmo
 * wa_id são atendidas em fila (na ordem); ids repetidos são ignorados.
 */
@Injectable()
export class AtendimentoService {
  private readonly logger = new Logger('Atendimento');
  private readonly vistos = new Set<string>();
  private readonly filas = new Map<string, Promise<void>>();

  constructor(
    private readonly graph: GraphApi,
    private readonly vic: VicCliente,
  ) {}

  /** Põe na fila do wa_id. Devolve a promessa (os testes esperam por ela). */
  receber(m: Recebida): Promise<void> {
    if (this.vistos.has(m.id)) {
      this.logger.log(`mensagem repetida ignorada id=${m.id}`);
      return Promise.resolve();
    }
    this.lembrar(m.id);
    const anterior = this.filas.get(m.waId) ?? Promise.resolve();
    const atual = anterior.then(() => this.atender(m));
    this.filas.set(m.waId, atual);
    void atual.finally(() => {
      if (this.filas.get(m.waId) === atual) this.filas.delete(m.waId);
    });
    return atual;
  }

  private async atender(m: Recebida): Promise<void> {
    await this.graph.marcarLida(m.id);
    try {
      let resposta;
      if (m.botaoId) {
        resposta = await this.vic.botao(m.waId, m.botaoId);
      } else if (m.texto?.trim()) {
        resposta = await this.vic.mensagem(m.waId, m.texto);
      } else {
        await this.graph.enviarTexto(m.waId, FRASE_SO_TEXTO);
        return;
      }
      if (resposta.botoes.length > 0) {
        await this.graph.enviarBotoes(m.waId, resposta.texto, resposta.botoes);
      } else if (resposta.texto.trim()) {
        await this.graph.enviarTexto(m.waId, resposta.texto);
      }
      // Texto vazio: conversa com a equipe (bot pausado), ninguém responde.
    } catch (err) {
      this.logger.error(
        `falha ao atender ${mascararWaId(m.waId)}: ${err instanceof Error ? err.message : String(err)}`,
      );
      await this.graph.enviarTexto(m.waId, FRASE_FALHA);
    }
  }

  private lembrar(id: string): void {
    this.vistos.add(id);
    if (this.vistos.size > IDS_GUARDADOS) {
      const maisAntigo = this.vistos.values().next().value;
      if (maisAntigo !== undefined) this.vistos.delete(maisAntigo);
    }
  }
}
