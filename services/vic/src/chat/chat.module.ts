import { Module } from '@nestjs/common';
import { AgentesModule } from '../agentes/agentes.module.js';
import { ConversasModule } from '../conversas/conversas.module.js';
import { EventosModule } from '../eventos/eventos.module.js';
import { PessoaModule } from '../pessoa/pessoa.module.js';
import { RoteadorModule } from '../roteador/roteador.module.js';
import { ChatController } from './chat.controller.js';
import { ChatRepository } from './chat.repository.js';
import { ChatService } from './chat.service.js';

@Module({
  imports: [
    AgentesModule,
    RoteadorModule,
    ConversasModule,
    EventosModule,
    PessoaModule,
  ],
  controllers: [ChatController],
  providers: [ChatService, ChatRepository],
  exports: [ChatRepository, ChatService],
})
export class ChatModule {}
