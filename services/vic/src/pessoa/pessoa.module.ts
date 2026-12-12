import { Module } from '@nestjs/common';
import { ConversasModule } from '../conversas/conversas.module.js';
import { EventosModule } from '../eventos/eventos.module.js';
import { PessoaService } from './pessoa.service.js';

@Module({
  imports: [ConversasModule, EventosModule],
  providers: [PessoaService],
  exports: [PessoaService],
})
export class PessoaModule {}
