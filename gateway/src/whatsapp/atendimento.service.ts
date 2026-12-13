import { Injectable, Logger } from '@nestjs/common';
import { DemoEnvio } from '../demo/demo.envio.js';
import type { CanalGateway, Envio } from './envio.js';
import { GraphApi } from './graph-api.js';
import { mascararWaId } from './mascarar.js';
import { VicCliente, type RespostaVic } from './vic.cliente.js';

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
  /** WhatsApp: nome do perfil (contacts[].profile.name). */
  nome?: string;
}

/** Igual à FRASE_EQUIPE da VIC: sem resposta dela, a cliente não fica no vácuo. */
export const FRASE_FALHA =
  'Vou chamar a equipe da Kubica para lhe ajudar, só um instante, por favor.';
/** Clique que não chegou à VIC: sem equipe, a cliente toca de novo. */
export const FRASE_BOTAO_FALHOU =
  'Tivemos um probleminha agora. Poderia tocar no botão de novo daqui a pouco, por favor?';
export const TITULO_TENTAR_DE_NOVO = 'Tentar de novo';
/** Espera antes da 2ª tentativa de levar o clique à VIC. */
export const ESPERA_REPETIR_MS = 1500;
export const FRASE_SO_TEXTO =
  'Por enquanto lemos só mensagens de texto. Poderia nos escrever, por favor?';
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

  /** Espera entre tentativas (os testes trocam por 0). */
  esperaRepetirMs = ESPERA_REPETIR_MS;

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
    if (m.botaoId) return this.clique(m, m.botaoId);
    try {
      if (!m.texto?.trim()) {
        await envio.enviarTexto(m.contato, FRASE_SO_TEXTO);
        return;
      }
      await this.enviar(
        m,
        await this.vic.mensagem(m.canal, m.contato, m.texto, m.nome),
      );
    } catch (err) {
      this.registrarFalha(m, err);
      await envio.enviarTexto(m.contato, FRASE_FALHA);
    }
  }

  /**
   * Clique em botão: sempre vai para a VIC (confirmação do pedido). Se ela
   * não responder, tenta de novo uma vez; sem resposta, pede para tocar de
   * novo, com o mesmo botão, sem chamar a equipe (ninguém seria chamado).
   */
  private async clique(m: Recebida, botaoId: string): Promise<void> {
    for (let tentativa = 1; tentativa <= 2; tentativa++) {
      try {
        await this.enviar(m, await this.vic.botao(m.canal, m.contato, botaoId));
        return;
      } catch (err) {
        this.registrarFalha(m, err, tentativa);
        if (tentativa === 1 && this.esperaRepetirMs > 0) {
          await new Promise((r) => setTimeout(r, this.esperaRepetirMs));
        }
      }
    }
    await this.envioDo(m.canal).enviarBotoes(m.contato, FRASE_BOTAO_FALHOU, [
      { id: botaoId, titulo: TITULO_TENTAR_DE_NOVO },
    ]);
  }

  /** Texto (com botões ou botão de link) e depois as fotos. */
  private async enviar(m: Recebida, resposta: RespostaVic): Promise<void> {
    const envio = this.envioDo(m.canal);
    if (resposta.botoes.length > 0) {
      await envio.enviarBotoes(m.contato, resposta.texto, resposta.botoes);
    } else if (resposta.link) {
      await envio.enviarLink(m.contato, resposta.texto, resposta.link);
    } else if (resposta.texto.trim()) {
      await envio.enviarTexto(m.contato, resposta.texto);
    }
    // Texto vazio: conversa com a equipe (bot pausado), ninguém responde.
    for (const imagem of resposta.imagens) {
      await envio.enviarImagem(m.contato, imagem);
    }
  }

  private registrarFalha(m: Recebida, err: unknown, tentativa?: number): void {
    this.logger.error(
      `falha ao atender ${m.canal} ${mascararWaId(m.contato)}${tentativa ? ` (clique, tentativa ${tentativa})` : ''}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  private lembrar(id: string): void {
    this.vistos.add(id);
    if (this.vistos.size > IDS_GUARDADOS) {
      const maisAntigo = this.vistos.values().next().value;
      if (maisAntigo !== undefined) this.vistos.delete(maisAntigo);
    }
  }
}
