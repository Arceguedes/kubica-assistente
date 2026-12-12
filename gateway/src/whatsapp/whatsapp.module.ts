import { Module } from '@nestjs/common';
import { AtendimentoService } from './atendimento.service.js';
import { FETCH, GraphApi } from './graph-api.js';
import { VicCliente } from './vic.cliente.js';

/** Envio pela Graph API e encaminhamento para a VIC. */
@Module({
  providers: [
    {
      provide: FETCH,
      useValue: (...a: Parameters<typeof fetch>) => fetch(...a),
    },
    GraphApi,
    VicCliente,
    AtendimentoService,
  ],
  exports: [AtendimentoService],
})
export class WhatsappModule {}
