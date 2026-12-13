import {
  BadRequestException,
  Body,
  Controller,
  Headers,
  HttpCode,
  Logger,
  NotFoundException,
  Param,
  Post,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'node:crypto';
import { lerConfigWhatsapp } from './config-whatsapp.js';
import { AtendimentoService } from './atendimento.service.js';
import { canalValido, CONTATO_POR_CANAL } from './envio.js';
import { LIMITE_TEXTO } from './graph-api.js';
import { mascararWaId } from './mascarar.js';

/**
 * Aviso que a VIC manda à cliente sem ela ter escrito (hoje, "pagamento
 * recebido"), pelo envio do canal: Graph API no WhatsApp, caixa da página
 * na demo. Exige CANAL_TOKEN sempre: o gateway fica exposto pelo túnel,
 * então "chamada local" não prova nada aqui. Vale a janela de 24 h do
 * WhatsApp: fora dela, a Graph API recusa (precisaria de template).
 */
@Controller('canais/:canal')
export class AvisoController {
  private readonly logger = new Logger('AvisoWhatsApp');
  private readonly canalToken?: string;

  constructor(
    config: ConfigService,
    private readonly atendimento: AtendimentoService,
  ) {
    this.canalToken = lerConfigWhatsapp(config).canalToken;
  }

  @Post('enviar')
  @HttpCode(200)
  async enviar(
    @Param('canal') canal: string,
    @Headers('x-canal-token') token: string | undefined,
    @Body() corpo: { contato?: unknown; texto?: unknown },
  ): Promise<{ enviado: boolean }> {
    if (!this.canalToken) {
      throw new ServiceUnavailableException('CANAL_TOKEN não definido');
    }
    if (!tokenConfere(token, this.canalToken)) {
      throw new UnauthorizedException();
    }
    if (!canalValido(canal)) throw new NotFoundException();
    const { contato, texto } = corpo ?? {};
    if (
      typeof contato !== 'string' ||
      !CONTATO_POR_CANAL[canal].test(contato) ||
      typeof texto !== 'string' ||
      !texto.trim() ||
      texto.length > LIMITE_TEXTO
    ) {
      throw new BadRequestException(
        `contato (no formato do canal ${canal}) e texto são obrigatórios`,
      );
    }
    const enviado = await this.atendimento
      .envioDo(canal)
      .enviarTexto(contato, texto);
    this.logger.log(
      `aviso ${canal} para ${mascararWaId(contato)}: ${enviado ? 'enviado' : 'falhou'}`,
    );
    return { enviado };
  }
}

function tokenConfere(recebido: string | undefined, esperado: string): boolean {
  const a = Buffer.from(recebido ?? '');
  const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}
