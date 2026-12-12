import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { lerConfigWhatsapp, type ConfigWhatsapp } from './config-whatsapp.js';
import { FETCH, type Botao } from './graph-api.js';

export interface RespostaVic {
  texto: string;
  botoes: Botao[];
}

/**
 * Chama a VIC (rotas /canais/whatsapp). Com CANAL_TOKEN, manda o cabeçalho
 * x-canal-token; sem ele, a VIC só aceita chamada da mesma máquina.
 */
@Injectable()
export class VicCliente {
  private readonly cfg: ConfigWhatsapp;

  constructor(
    config: ConfigService,
    @Inject(FETCH) private readonly fetcher: typeof fetch,
  ) {
    this.cfg = lerConfigWhatsapp(config);
  }

  mensagem(waId: string, mensagem: string): Promise<RespostaVic> {
    return this.postar('mensagem', { waId, mensagem });
  }

  botao(waId: string, botaoId: string): Promise<RespostaVic> {
    return this.postar('botao', { waId, botaoId });
  }

  private async postar(rota: string, corpo: object): Promise<RespostaVic> {
    const r = await this.fetcher(`${this.cfg.vicUrl}/canais/whatsapp/${rota}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(this.cfg.canalToken
          ? { 'x-canal-token': this.cfg.canalToken }
          : {}),
      },
      body: JSON.stringify(corpo),
      // A VIC chama a IA e ferramentas: pode levar alguns segundos.
      signal: AbortSignal.timeout(90_000),
    });
    if (!r.ok) throw new Error(`VIC respondeu HTTP ${r.status}`);
    const dados = (await r.json()) as Partial<RespostaVic>;
    return { texto: dados.texto ?? '', botoes: dados.botoes ?? [] };
  }
}
