import { Module } from '@nestjs/common';
import { ConversasModule } from '../conversas/conversas.module.js';
import { EventosModule } from '../eventos/eventos.module.js';
import { PessoaModule } from '../pessoa/pessoa.module.js';
import { RegistroFerramentas } from '../ferramentas/registro.js';
import { IaModule } from '../ia/ia.module.js';
import { ChatController } from './chat.controller.js';
import { ChatRepository } from './chat.repository.js';
import { ChatService } from './chat.service.js';

@Module({
  imports: [IaModule, ConversasModule, EventosModule, PessoaModule],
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
