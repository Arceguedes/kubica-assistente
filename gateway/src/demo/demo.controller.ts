import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AtendimentoService } from '../whatsapp/atendimento.service.js';
import { CONTATO_POR_CANAL } from '../whatsapp/envio.js';
import { DemoEnvio, type MensagemDemo } from './demo.envio.js';
import { DemoGuard } from './demo.guard.js';

/** HTML, CSS e JS num arquivo só (copiado para dist pelo nest build). */
const PAGINA = readFileSync(join(import.meta.dirname, 'demo.html'), 'utf8');
/** Igual ao que a VIC aceita do canal (ela corta em 500). */
const LIMITE_TEXTO = 500;

interface CorpoDemo {
  conversaId?: unknown;
  texto?: unknown;
  botaoId?: unknown;
}

/**
 * Chat de demonstração que imita o WhatsApp. A mensagem entra no mesmo
 * AtendimentoService do webhook (fila, VIC, roteador, eventos), no canal
 * "demo"; a única diferença é o envio, que vai para a caixa da página
 * (DemoEnvio) em vez da Graph API.
 */
@Controller('demo')
@UseGuards(DemoGuard)
export class DemoController {
  constructor(
    private readonly atendimento: AtendimentoService,
    private readonly caixa: DemoEnvio,
  ) {}

  @Get()
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  pagina(): string {
    return PAGINA;
  }

  /** Texto ou clique num botão; devolve o que a VIC respondeu. */
  @Post('mensagem')
  @HttpCode(200)
  async mensagem(
    @Body() corpo: CorpoDemo,
  ): Promise<{ mensagens: MensagemDemo[] }> {
    const conversaId = conferirConversa(corpo?.conversaId);
    const botaoId =
      typeof corpo.botaoId === 'string' && corpo.botaoId.length <= 256
        ? corpo.botaoId
        : undefined;
    const texto =
      typeof corpo.texto === 'string'
        ? corpo.texto.slice(0, LIMITE_TEXTO)
        : undefined;
    if (!botaoId && !texto?.trim()) {
      throw new BadRequestException('texto ou botaoId');
    }
    await this.atendimento.receber({
      id: `demo.${randomUUID()}`,
      canal: 'demo',
      contato: conversaId,
      tipo: botaoId ? 'interactive' : 'text',
      texto: botaoId ? undefined : texto,
      botaoId,
    });
    return { mensagens: this.caixa.retirar(conversaId) };
  }

  /** Avisos que chegaram depois (ex.: "Pagamento recebido!"). */
  @Get('novas')
  novas(@Query('conversaId') id: unknown): { mensagens: MensagemDemo[] } {
    return { mensagens: this.caixa.retirar(conferirConversa(id)) };
  }
}

function conferirConversa(id: unknown): string {
  if (typeof id !== 'string' || !CONTATO_POR_CANAL.demo.test(id)) {
    throw new BadRequestException('conversaId (UUID) é obrigatório');
  }
  return id;
}
