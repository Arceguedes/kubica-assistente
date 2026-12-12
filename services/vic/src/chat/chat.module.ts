import { Module } from '@nestjs/common';
import { RegistroFerramentas } from '../ferramentas/registro.js';
import { IaModule } from '../ia/ia.module.js';
import { ChatController } from './chat.controller.js';
import { ChatRepository } from './chat.repository.js';
import { ChatService } from './chat.service.js';

@Module({
  imports: [IaModule],
  controllers: [ChatController],
  providers: [
    ChatService,
    ChatRepository,
    {
      provide: RegistroFerramentas,
      useFactory: () => new RegistroFerramentas(),
    },
  ],
})
export class ChatModule {}
