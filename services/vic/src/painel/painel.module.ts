import { Module } from '@nestjs/common';
import { PainelController } from './painel.controller.js';
import { PainelGuard } from './painel.guard.js';
import { PainelRepository } from './painel.repository.js';
import { PainelService } from './painel.service.js';

@Module({
  controllers: [PainelController],
  providers: [PainelRepository, PainelService, PainelGuard],
})
export class PainelModule {}
