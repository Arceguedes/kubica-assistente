import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { lerConfigWhatsapp, type ConfigWhatsapp } from './config-whatsapp.js';
import type { Botao, Envio, Imagem, Link } from './envio.js';
import { mascararWaId } from './mascarar.js';

/** Limites da Cloud API (documentação de mensagens, conferida em 2026-12-12). */
export const LIMITE_TEXTO = 4096;
export const LIMITE_CORPO_BOTAO = 1024;
export const LIMITE_TITULO_BOTAO = 20;
export const LIMITE_ID_BOTAO = 256;
export const MAX_BOTOES = 3;
/** image.caption (mensagem de imagem) e body.text do cta_url. */
export const LIMITE_LEGENDA = 1024;

export type { Botao } from './envio.js';

export const FETCH = Symbol('FETCH');

/**
 * Adaptador de envio do canal whatsapp. Envio pela Graph API: POST /{versão}/{phone-number-id}/messages com
 * Authorization: Bearer. Falha vira log (sem wa_id inteiro) e false.
 */
@Injectable()
export class GraphApi implements Envio {
  private readonly logger = new Logger('GraphApi');
  private readonly cfg: ConfigWhatsapp;

  constructor(
    config: ConfigService,
    @Inject(FETCH) private readonly fetcher: typeof fetch,
  ) {
    this.cfg = lerConfigWhatsapp(config);
  }

  get configurado(): boolean {
    return Boolean(this.cfg.token && this.cfg.phoneNumberId);
  }

  /** Texto; acima de 4096 caracteres vai em partes. */
  async enviarTexto(para: string, texto: string): Promise<boolean> {
    let ok = true;
    for (const parte of partir(texto, LIMITE_TEXTO)) {
      ok =
        (await this.postar(para, {
          type: 'text',
          text: { preview_url: true, body: parte },
        })) && ok;
    }
    return ok;
  }

  /**
   * Botões de resposta (até 3). Corpo acima de 1024 caracteres: o texto vai
   * antes, e os botões seguem com um corpo curto.
   */
  async enviarBotoes(
    para: string,
    corpo: string,
    botoes: Botao[],
    corpoCurto = 'Toque no botão abaixo.',
  ): Promise<boolean> {
    let texto = corpo;
    if (corpo.length > LIMITE_CORPO_BOTAO) {
      await this.enviarTexto(para, corpo);
      texto = corpoCurto;
    }
    return this.postar(para, {
      type: 'interactive',
      interactive: {
        type: 'button',
        body: { text: texto },
        action: {
          buttons: botoes.slice(0, MAX_BOTOES).map((b) => ({
            type: 'reply',
            reply: {
              id: b.id.slice(0, LIMITE_ID_BOTAO),
              title: b.titulo.slice(0, LIMITE_TITULO_BOTAO),
            },
          })),
        },
      },
    });
  }

  /**
   * Foto por link (a Meta baixa da URL pública; JPEG, PNG ou WebP estático,
   * até 5 MB), com legenda de até 1024 caracteres.
   */
  async enviarImagem(para: string, imagem: Imagem): Promise<boolean> {
    return this.postar(para, {
      type: 'image',
      image: {
        link: imagem.url,
        caption: imagem.legenda.slice(0, LIMITE_LEGENDA),
      },
    });
  }

  /**
   * Botão que abre um endereço (interactive cta_url): corpo até 1024
   * caracteres e título até 20. Corpo maior: o texto vai antes.
   */
  async enviarLink(
    para: string,
    corpo: string,
    link: Link,
    corpoCurto = 'Toque no botão abaixo.',
  ): Promise<boolean> {
    let texto = corpo;
    if (!corpo.trim() || corpo.length > LIMITE_CORPO_BOTAO) {
      if (corpo.trim()) await this.enviarTexto(para, corpo);
      texto = corpoCurto;
    }
    return this.postar(para, {
      type: 'interactive',
      interactive: {
        type: 'cta_url',
        body: { text: texto },
        action: {
          name: 'cta_url',
          parameters: {
            display_text: link.titulo.slice(0, LIMITE_TITULO_BOTAO),
            url: link.url,
          },
        },
      },
    });
  }

  /** Marca como lida (os dois tiques azuis); erro aqui não atrapalha. */
  async marcarLida(mensagemId: string): Promise<boolean> {
    return this.chamar(
      { messaging_product: 'whatsapp', status: 'read', message_id: mensagemId },
      'marcar lida',
    );
  }

  private postar(para: string, mensagem: object): Promise<boolean> {
    return this.chamar(
      {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: para,
        ...mensagem,
      },
      `envio para ${mascararWaId(para)}`,
    );
  }

  private async chamar(corpo: object, oQue: string): Promise<boolean> {
    if (!this.configurado) {
      this.logger.warn(
        `${oQue}: WHATSAPP_TOKEN ou WHATSAPP_PHONE_NUMBER_ID não definido`,
      );
      return false;
    }
    const url = `https://graph.facebook.com/${this.cfg.versao}/${this.cfg.phoneNumberId}/messages`;
    try {
      const r = await this.fetcher(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.cfg.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(corpo),
        signal: AbortSignal.timeout(15_000),
      });
      if (r.ok) return true;
      const erro = (await r.json().catch(() => ({}))) as {
        error?: { code?: number; message?: string };
      };
      this.logger.error(
        `${oQue}: HTTP ${r.status} ${erro.error?.code ?? ''} ${erro.error?.message ?? ''}`.trim(),
      );
    } catch (err) {
      this.logger.error(
        `${oQue}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    return false;
  }
}

/** Corta em pedaços de até `limite`, de preferência numa quebra de linha. */
export function partir(texto: string, limite: number): string[] {
  const partes: string[] = [];
  let resto = texto;
  while (resto.length > limite) {
    const quebra = resto.lastIndexOf('\n', limite);
    const corte = quebra > limite / 2 ? quebra : limite;
    partes.push(resto.slice(0, corte));
    resto = resto.slice(corte).replace(/^\n/, '');
  }
  if (resto.trim()) partes.push(resto);
  return partes;
}
