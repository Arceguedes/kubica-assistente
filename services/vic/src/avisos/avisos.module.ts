import { Module } from '@nestjs/common';
import { ConversasModule } from '../conversas/conversas.module.js';
import { AvisoCliente, FETCH_AVISO } from './aviso-cliente.js';

/** Avisos do código à cliente (WhatsApp pelo gateway). */
@Module({
  imports: [ConversasModule],
  providers: [
    {
      provide: FETCH_AVISO,
      useValue: (...a: Parameters<typeof fetch>) => fetch(...a),
    },
    AvisoCliente,
  ],
  exports: [AvisoCliente],
})
export class AvisosModule {}
