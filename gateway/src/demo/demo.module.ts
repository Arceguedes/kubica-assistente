import { Module } from '@nestjs/common';
import { WhatsappModule } from '../whatsapp/whatsapp.module.js';
import { DemoController } from './demo.controller.js';
import { DemoGuard } from './demo.guard.js';

/** GET /demo: chat que imita o WhatsApp, no mesmo atendimento (canal demo). */
@Module({
  imports: [WhatsappModule],
  controllers: [DemoController],
  providers: [DemoGuard],
})
export class DemoModule {}
