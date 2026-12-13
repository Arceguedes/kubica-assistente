import { Module } from '@nestjs/common';
import { CatalogoModule } from '../catalogo/catalogo.module.js';
import { CepModule } from '../cep/cep.module.js';
import { TabelaFrete } from './frete.js';
import { DadosPedidoRepository } from './dados-pedido.repository.js';
import { PedidosRepository } from './pedidos.repository.js';
import { PedidosService } from './pedidos.service.js';

@Module({
  imports: [CatalogoModule, CepModule],
  providers: [
    PedidosRepository,
    DadosPedidoRepository,
    PedidosService,
    { provide: TabelaFrete, useFactory: () => new TabelaFrete() },
  ],
  exports: [PedidosRepository, PedidosService],
})
export class PedidosModule {}
