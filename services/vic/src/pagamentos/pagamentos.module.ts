import { Module, type Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AvisosModule } from '../avisos/avisos.module.js';
import { ChatModule } from '../chat/chat.module.js';
import { EventosModule } from '../eventos/eventos.module.js';
import { configNuvemshop } from '../nuvemshop/cliente-nuvemshop.js';
import { PedidosModule } from '../pedidos/pedidos.module.js';
import { PessoaModule } from '../pessoa/pessoa.module.js';
import { FalsoPagamento } from './adaptadores/falso.pagamento.js';
import { NuvemshopRascunhoPagamento } from './adaptadores/nuvemshop-rascunho.pagamento.js';
import { PagamentosController } from './pagamentos.controller.js';
import { PagamentosRepository } from './pagamentos.repository.js';
import { PagamentosService } from './pagamentos.service.js';
import { ProvedorPagamento } from './provedor-pagamento.js';

export const PROVEDORES_PAGAMENTO = ['falso', 'nuvemshop-rascunho'] as const;

/** Escolhe o adaptador pelo PAGAMENTO_PROVEDOR (padrão falso: loja pausada). */
export function escolherPagamento(config: ConfigService): ProvedorPagamento {
  const get = (k: string) => config.get<string>(k);
  const provedor = (get('PAGAMENTO_PROVEDOR') || 'falso').trim().toLowerCase();
  switch (provedor) {
    case 'falso':
      // O link abre a página "Pagar (teste)" do gateway.
      return new FalsoPagamento(get('GATEWAY_URL') || 'http://localhost:3000');
    case 'nuvemshop-rascunho':
      if (
        (get('CATALOGO_PROVEDOR') || 'arquivo').trim().toLowerCase() !==
        'nuvemshop'
      ) {
        throw new Error(
          'PAGAMENTO_PROVEDOR=nuvemshop-rascunho precisa de CATALOGO_PROVEDOR=nuvemshop (variações da loja)',
        );
      }
      return new NuvemshopRascunhoPagamento(
        configNuvemshop(get, 'PAGAMENTO_PROVEDOR=nuvemshop-rascunho'),
      );
    default:
      throw new Error(
        `PAGAMENTO_PROVEDOR inválido: "${provedor}". Use um destes: ${PROVEDORES_PAGAMENTO.join(', ')}.`,
      );
  }
}

const pagamentoProvider: Provider = {
  provide: ProvedorPagamento,
  inject: [ConfigService],
  useFactory: escolherPagamento,
};

@Module({
  imports: [
    ChatModule,
    PedidosModule,
    EventosModule,
    PessoaModule,
    AvisosModule,
  ],
  controllers: [PagamentosController],
  providers: [pagamentoProvider, PagamentosRepository, PagamentosService],
  exports: [PagamentosService],
})
export class PagamentosModule {}
