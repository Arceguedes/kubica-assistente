import { Injectable } from '@nestjs/common';
import type { Botao, Envio } from '../whatsapp/envio.js';

/** Mensagem que a página /demo mostra (o que iria pela Graph API). */
export interface MensagemDemo {
  texto: string;
  botoes: Botao[];
  em: string;
}

/** Até quantas mensagens esperam na caixa de cada conversa. */
export const LIMITE_CAIXA = 50;
/** Conversas guardadas ao mesmo tempo (as mais antigas saem). */
export const LIMITE_CONVERSAS = 500;

/**
 * Adaptador de envio do canal demo: em vez de chamar a Graph API, põe a
 * mensagem na caixa de saída da conversa, e a página busca. Só em memória
 * (é demonstração): reiniciar o gateway esvazia as caixas.
 */
@Injectable()
export class DemoEnvio implements Envio {
  private readonly caixas = new Map<string, MensagemDemo[]>();

  enviarTexto(para: string, texto: string): Promise<boolean> {
    this.guardar(para, { texto, botoes: [] });
    return Promise.resolve(true);
  }

  enviarBotoes(para: string, corpo: string, botoes: Botao[]): Promise<boolean> {
    this.guardar(para, { texto: corpo, botoes });
    return Promise.resolve(true);
  }

  /** Na demo não há "lida" para marcar. */
  marcarLida(): Promise<boolean> {
    return Promise.resolve(true);
  }

  /** Tira e devolve o que estava na caixa da conversa. */
  retirar(contato: string): MensagemDemo[] {
    const caixa = this.caixas.get(contato) ?? [];
    this.caixas.delete(contato);
    return caixa;
  }

  private guardar(contato: string, m: Omit<MensagemDemo, 'em'>): void {
    const caixa = this.caixas.get(contato) ?? [];
    caixa.push({ ...m, em: new Date().toISOString() });
    if (caixa.length > LIMITE_CAIXA) caixa.shift();
    this.caixas.delete(contato);
    this.caixas.set(contato, caixa);
    if (this.caixas.size > LIMITE_CONVERSAS) {
      const maisAntiga = this.caixas.keys().next().value;
      if (maisAntiga !== undefined) this.caixas.delete(maisAntiga);
    }
  }
}
