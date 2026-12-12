import { Module } from '@nestjs/common';
import { EventosService } from './eventos.service.js';

@Module({
  providers: [EventosService],
  exports: [EventosService],
})
export class EventosModule {}
