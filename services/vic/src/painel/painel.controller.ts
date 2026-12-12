import {
  Controller,
  DefaultValuePipe,
  Get,
  Header,
  HttpCode,
  NotFoundException,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { paginaPainel } from './painel.html.js';
import { PainelGuard } from './painel.guard.js';
import { PainelService } from './painel.service.js';

export const MAX_DIAS = 90;

@Controller('painel')
@UseGuards(PainelGuard)
export class PainelController {
  constructor(private readonly painel: PainelService) {}

  /** Página para a equipe (abrir no navegador). */
  @Get()
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  async pagina(
    @Query('dias', new DefaultValuePipe(7), ParseIntPipe) dias: number,
  ) {
    return paginaPainel(await this.painel.montar(limitar(dias)));
  }

  /** Os mesmos números em JSON. */
  @Get('dados')
  @Header('Cache-Control', 'no-store')
  dados(@Query('dias', new DefaultValuePipe(7), ParseIntPipe) dias: number) {
    return this.painel.montar(limitar(dias));
  }

  /** A equipe resolveu: fecha a passagem e devolve a conversa ao bot. */
  @Post('conversas/:id/resolver')
  @HttpCode(200)
  async resolver(@Param('id', ParseUUIDPipe) id: string) {
    if (!(await this.painel.resolver(id))) throw new NotFoundException();
    return { resolvido: true };
  }
}

function limitar(dias: number): number {
  return Math.min(MAX_DIAS, Math.max(1, dias));
}
