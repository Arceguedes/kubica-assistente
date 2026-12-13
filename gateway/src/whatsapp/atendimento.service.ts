import { Injectable, Logger } from '@nestjs/common';
import { DemoEnvio } from '../demo/demo.envio.js';
import type { CanalGateway, Envio } from './envio.js';
import { GraphApi } from './graph-api.js';
import { mascararWaId } from './mascarar.js';
import { VicCliente } from './vic.cliente.js';

/** O que interessa de uma mensagem recebida, venha do WhatsApp ou da /demo. */
export interface Recebida {
  id: string;
  canal: CanalGateway;
  /** wa_id no WhatsApp; id da conversa da página na demo. */
  contato: string;
  tipo: string;
  texto?: string;
  /** interactive.button_reply.id (ou o botão clicado na demo) */
  botaoId?: string;
}

/** Igual à FRASE_EQUIPE da VIC: sem resposta dela, a cliente não fica no vácuo. */
export const FRASE_FALHA = 'Vou chamar a equipe da Kubica para te ajudar.';
export const FRASE_SO_TEXTO =
  'Por enquanto eu só consigo ler mensagens de texto. Pode me escrever?';
/** A Meta pode repetir o mesmo webhook (até 7 dias): guardamos os ids vistos. */
export const IDS_GUARDADOS = 5000;

/**
 * Mensagem → VIC → resposta, igual para todos os canais do gateway. Só o
 * envio muda (Graph API no WhatsApp, caixa de saída na demo). Mensagens do
 * mesmo contato são atendidas em fila (na ordem); ids repetidos são ignorados.
 */
@Injectable()
export class AtendimentoService {
  private readonly logger = new Logger('Atendimento');
  private readonly vistos = new Set<string>();
  private readonly filas = new Map<string, Promise<void>>();
  private readonly envios: Record<CanalGateway, Envio>;

  constructor(
    graph: GraphApi,
    private readonly vic: VicCliente,
    demo: DemoEnvio,
  ) {
    this.envios = { whatsapp: graph, demo };
  }

  envioDo(canal: CanalGateway): Envio {
    return this.envios[canal];
  }

  /** Põe na fila do contato. Devolve a promessa (a demo e os testes esperam por ela). */
  receber(m: Recebida): Promise<void> {
    const chaveId = `${m.canal}:${m.id}`;
    if (this.vistos.has(chaveId)) {
      this.logger.log(`mensagem repetida ignorada id=${m.id}`);
      return Promise.resolve();
    }
    this.lembrar(chaveId);
    const chave = `${m.canal}:${m.contato}`;
    const anterior = this.filas.get(chave) ?? Promise.resolve();
    const atual = anterior.then(() => this.atender(m));
    this.filas.set(chave, atual);
    void atual.finally(() => {
      if (this.filas.get(chave) === atual) this.filas.delete(chave);
    });
    return atual;
  }

  private async atender(m: Recebida): Promise<void> {
    const envio = this.envioDo(m.canal);
    await envio.marcarLida(m.id);
    try {
      let resposta;
      if (m.botaoId) {
        resposta = await this.vic.botao(m.canal, m.contato, m.botaoId);
      } else if (m.texto?.trim()) {
        resposta = await this.vic.mensagem(m.canal, m.contato, m.texto);
      } else {
        await envio.enviarTexto(m.contato, FRASE_SO_TEXTO);
        return;
      }
      if (resposta.botoes.length > 0) {
        await envio.enviarBotoes(m.contato, resposta.texto, resposta.botoes);
      } else if (resposta.texto.trim()) {
        await envio.enviarTexto(m.contato, resposta.texto);
      }
      // Texto vazio: conversa com a equipe (bot pausado), ninguém responde.
    } catch (err) {
      this.logger.error(
        `falha ao atender ${m.canal} ${mascararWaId(m.contato)}: ${err instanceof Error ? err.message : String(err)}`,
      );
      await envio.enviarTexto(m.contato, FRASE_FALHA);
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
