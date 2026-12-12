import {
  BadRequestException,
  Body,
  Controller,
  Headers,
  HttpCode,
  Logger,
  Post,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'node:crypto';
import { lerConfigWhatsapp } from './config-whatsapp.js';
import { GraphApi, LIMITE_TEXTO } from './graph-api.js';
import { mascararWaId } from './mascarar.js';

const WA_ID = /^\d{8,20}$/;

/**
 * Aviso que a VIC manda à cliente sem ela ter escrito (hoje, "pagamento
 * recebido"). Exige CANAL_TOKEN sempre: o gateway fica exposto pelo túnel,
 * então "chamada local" não prova nada aqui. Vale a janela de 24 h do
 * WhatsApp: fora dela, a Graph API recusa (precisaria de template).
 */
@Controller('canais/whatsapp')
export class AvisoController {
  private readonly logger = new Logger('AvisoWhatsApp');
  private readonly canalToken?: string;

  constructor(
    config: ConfigService,
    private readonly graph: GraphApi,
  ) {
    this.canalToken = lerConfigWhatsapp(config).canalToken;
  }

  @Post('enviar')
  @HttpCode(200)
  async enviar(
    @Headers('x-canal-token') token: string | undefined,
    @Body() corpo: { waId?: unknown; texto?: unknown },
  ): Promise<{ enviado: boolean }> {
    if (!this.canalToken) {
      throw new ServiceUnavailableException('CANAL_TOKEN não definido');
    }
    if (!tokenConfere(token, this.canalToken)) {
      throw new UnauthorizedException();
    }
    const { waId, texto } = corpo ?? {};
    if (
      typeof waId !== 'string' ||
      !WA_ID.test(waId) ||
      typeof texto !== 'string' ||
      !texto.trim() ||
      texto.length > LIMITE_TEXTO
    ) {
      throw new BadRequestException(
        'waId (só dígitos) e texto são obrigatórios',
      );
    }
    const enviado = await this.graph.enviarTexto(waId, texto);
    this.logger.log(
      `aviso para ${mascararWaId(waId)}: ${enviado ? 'enviado' : 'falhou'}`,
    );
    return { enviado };
  }
}

function tokenConfere(recebido: string | undefined, esperado: string): boolean {
  const a = Buffer.from(recebido ?? '');
  const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}
