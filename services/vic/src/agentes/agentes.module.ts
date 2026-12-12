import { Module } from '@nestjs/common';
import { CatalogoModule } from '../catalogo/catalogo.module.js';
import { EventosModule } from '../eventos/eventos.module.js';
import { IaModule } from '../ia/ia.module.js';
import { PedidosModule } from '../pedidos/pedidos.module.js';
import { AGENTES, type Agente } from '../roteador/agente.js';
import { VicAgente } from './vic/vic.agente.js';

/**
 * Agentes registrados. A HEX entra aqui: crie src/agentes/hex/hex.agente.ts
 * (estende Agente, nome 'hex') e acrescente na lista. O roteador manda
 * "orcamento" para ela automaticamente.
 */
@Module({
  imports: [IaModule, CatalogoModule, EventosModule, PedidosModule],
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
