import { Module } from '@nestjs/common';
import { WhatsappModule } from '../whatsapp/whatsapp.module.js';
import { WebhookController } from './webhook.controller.js';
import { WebhookService } from './webhook.service.js';

@Module({
  imports: [WhatsappModule],
  controllers: [WebhookController],
  providers: [WebhookService],
})
export class WebhookModule {}
