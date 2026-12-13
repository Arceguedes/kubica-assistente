import { Module } from '@nestjs/common';
import { DemoEnvio } from '../demo/demo.envio.js';
import { AtendimentoService } from './atendimento.service.js';
import { AvisoController } from './aviso.controller.js';
import { FETCH, GraphApi } from './graph-api.js';
import { VicCliente } from './vic.cliente.js';

/**
 * Atendimento dos canais do gateway (WhatsApp e demo), com um envio por
 * canal: Graph API ou a caixa da página /demo. Também os avisos da VIC.
 */
@Module({
  controllers: [AvisoController],
  providers: [
    {
      provide: FETCH,
      useValue: (...a: Parameters<typeof fetch>) => fetch(...a),
    },
    GraphApi,
    VicCliente,
    DemoEnvio,
    AtendimentoService,
  ],
  exports: [AtendimentoService, DemoEnvio, VicCliente],
})
export class WhatsappModule {}
