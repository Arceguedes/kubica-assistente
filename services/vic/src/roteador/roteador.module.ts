import { Module } from '@nestjs/common';
import { IaModule } from '../ia/ia.module.js';
import { Classificador } from './classificador.js';

@Module({
  imports: [IaModule],
  providers: [Classificador],
  exports: [Classificador],
})
export class RoteadorModule {}
