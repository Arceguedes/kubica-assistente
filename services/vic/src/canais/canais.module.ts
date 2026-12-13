import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module.js';
import { ConversasModule } from '../conversas/conversas.module.js';
import { PagamentosModule } from '../pagamentos/pagamentos.module.js';
import { PedidosModule } from '../pedidos/pedidos.module.js';
import { CanalGuard } from './canal.guard.js';
import { CanaisController } from './canais.controller.js';

/** Canais de entrada além do POST /chat: WhatsApp e a página /demo, pelo gateway. */
@Module({
  imports: [ChatModule, ConversasModule, PedidosModule, PagamentosModule],
  controllers: [CanaisController],
  providers: [CanalGuard],
})
export class CanaisModule {}
