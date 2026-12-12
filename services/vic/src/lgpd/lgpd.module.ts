import { Module } from '@nestjs/common';
import { LimpezaService } from './limpeza.service.js';

@Module({
  providers: [LimpezaService],
  exports: [LimpezaService],
})
export class LgpdModule {}
