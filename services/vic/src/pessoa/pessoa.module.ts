import { Module } from '@nestjs/common';
import { ConversasModule } from '../conversas/conversas.module.js';
import { EventosModule } from '../eventos/eventos.module.js';
import { IaModule } from '../ia/ia.module.js';
import { PedidosModule } from '../pedidos/pedidos.module.js';
import { PessoaService } from './pessoa.service.js';
import { Reconhecimento } from './problema-pedido.js';
import { ResumoPassagem } from './resumo-passagem.js';

@Module({
  imports: [ConversasModule, EventosModule, PedidosModule, IaModule],
  providers: [PessoaService, ResumoPassagem, Reconhecimento],
  exports: [PessoaService, Reconhecimento],
})
export class PessoaModule {}
