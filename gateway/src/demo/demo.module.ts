import { Module } from '@nestjs/common';
import { WhatsappModule } from '../whatsapp/whatsapp.module.js';
import { DemoController } from './demo.controller.js';
import { DemoGuard } from './demo.guard.js';
import { PagarController } from './pagar.controller.js';

/**
 * GET /demo: chat que imita o WhatsApp, no mesmo atendimento (canal demo).
 * GET /pagar/:pedidoId: página "Pagar (teste)" do pagamento falso.
 */
@Module({
  imports: [WhatsappModule],
  controllers: [DemoController, PagarController],
  providers: [DemoGuard],
})
export class DemoModule {}
