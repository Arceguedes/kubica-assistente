import { Module } from '@nestjs/common';
import { IaModule } from '../ia/ia.module.js';
import { AGENTES, type Agente } from '../roteador/agente.js';
import { VicAgente } from './vic/vic.agente.js';

/**
 * Agentes registrados. A HEX entra aqui: crie src/agentes/hex/hex.agente.ts
 * (estende Agente, nome 'hex') e acrescente na lista. O roteador manda
 * "orcamento" para ela automaticamente.
 */
@Module({
  imports: [IaModule],
  providers: [
    VicAgente,
    {
      provide: AGENTES,
      inject: [VicAgente],
      useFactory: (vic: VicAgente): Agente[] => [vic],
    },
  ],
  exports: [AGENTES],
})
export class AgentesModule {}
