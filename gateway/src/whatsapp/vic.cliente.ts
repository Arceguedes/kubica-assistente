import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { lerConfigWhatsapp, type ConfigWhatsapp } from './config-whatsapp.js';
import type { Botao, CanalGateway } from './envio.js';
import { FETCH } from './graph-api.js';

export interface RespostaVic {
  texto: string;
  botoes: Botao[];
}

/**
 * Chama a VIC (rotas /canais/{whatsapp|demo}). Com CANAL_TOKEN, manda o cabeçalho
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

  mensagem(
    canal: CanalGateway,
    contato: string,
    mensagem: string,
  ): Promise<RespostaVic> {
    return this.postar(canal, 'mensagem', { contato, mensagem });
  }

  botao(
    canal: CanalGateway,
    contato: string,
    botaoId: string,
  ): Promise<RespostaVic> {
    return this.postar(canal, 'botao', { contato, botaoId });
  }

  private async postar(
    canal: CanalGateway,
    rota: string,
    corpo: object,
  ): Promise<RespostaVic> {
    const url = `${this.cfg.vicUrl}/canais/${canal}/${rota}`;
    const r = await this.fetcher(url, {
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
