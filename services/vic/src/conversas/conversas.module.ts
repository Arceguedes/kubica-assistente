import { Module } from '@nestjs/common';
import { ConversasRepository } from './conversas.repository.js';

@Module({
  providers: [ConversasRepository],
  exports: [ConversasRepository],
})
export class ConversasModule {}
