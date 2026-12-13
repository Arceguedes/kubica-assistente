import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { lerConfigWhatsapp, type ConfigWhatsapp } from './config-whatsapp.js';
import type { Botao, CanalGateway, Imagem, Link } from './envio.js';
import { FETCH } from './graph-api.js';

/** O que a página "Pagar (teste)" mostra (vem da VIC, sem dados pessoais). */
export interface PagamentoTeste {
  pagamentoId: string;
  estado: string;
  itens: { descricao: string; valor: string }[];
  subtotal: string;
  frete: string;
  total: string;
}

export interface RespostaVic {
  texto: string;
  botoes: Botao[];
  imagens: Imagem[];
  link?: Link;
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
    nome?: string,
  ): Promise<RespostaVic> {
    return this.postar(canal, 'mensagem', {
      contato,
      mensagem,
      ...(nome ? { nome } : {}),
    });
  }

  botao(
    canal: CanalGateway,
    contato: string,
    botaoId: string,
  ): Promise<RespostaVic> {
    return this.postar(canal, 'botao', { contato, botaoId });
  }

  /** Dados do pagamento falso do pedido; undefined se a VIC disser 404. */
  async pagamentoTeste(pedidoId: string): Promise<PagamentoTeste | undefined> {
    const r = await this.chamar(
      'GET',
      `/pagamentos/teste/${encodeURIComponent(pedidoId)}`,
    );
    if (r.status === 404) return undefined;
    if (!r.ok) throw new Error(`VIC respondeu HTTP ${r.status}`);
    return (await r.json()) as PagamentoTeste;
  }

  /** A mesma rota de simular-pago da VIC (só existe no pagamento falso). */
  async simularPago(pagamentoId: string): Promise<{ estado: string }> {
    const r = await this.chamar(
      'POST',
      `/pagamentos/${encodeURIComponent(pagamentoId)}/simular-pago`,
    );
    if (!r.ok) throw new Error(`VIC respondeu HTTP ${r.status}`);
    return (await r.json()) as { estado: string };
  }

  private chamar(metodo: string, caminho: string): Promise<Response> {
    return this.fetcher(`${this.cfg.vicUrl}${caminho}`, {
      method: metodo,
      headers: this.cfg.canalToken
        ? { 'x-canal-token': this.cfg.canalToken }
        : {},
      signal: AbortSignal.timeout(30_000),
    });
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
    return {
      texto: dados.texto ?? '',
      botoes: dados.botoes ?? [],
      imagens: dados.imagens ?? [],
      ...(dados.link ? { link: dados.link } : {}),
    };
  }
}
