import { Inject, Injectable, Logger } from '@nestjs/common';
import { BuscaCatalogo } from '../../catalogo/busca/busca-catalogo.js';
import { Catalogo } from '../../catalogo/catalogo.js';
import { EventosService } from '../../eventos/eventos.service.js';
import { criarBuscarProdutos } from '../../ferramentas/buscar-produtos.js';
import { criarMostrarFoto } from '../../ferramentas/mostrar-foto.js';
import { consultarPolitica } from '../../ferramentas/consultar-politica.js';
import { criarPrepararPedido } from '../../ferramentas/preparar-pedido.js';
import { criarRegistrarDadosPedido } from '../../ferramentas/registrar-dados-pedido.js';
import { PedidosService } from '../../pedidos/pedidos.service.js';
import { consultarPrazo } from '../../ferramentas/consultar-prazo.js';
import type { FerramentaExecutavel } from '../../ferramentas/ferramenta.js';
import { RegistroFerramentas } from '../../ferramentas/registro.js';
import { rodarLaco, type FimLaco } from '../../ia/laco-ferramentas.js';
import { ModeloLinguagem } from '../../ia/modelo-linguagem.js';
import { Agente, type EntradaAgente } from '../../roteador/agente.js';
import { sistemaDoTurno } from './prompt.js';

export const MAX_TOKENS = 600;

/** Ferramentas da VIC. */
export function ferramentasDaVic(
  busca: BuscaCatalogo,
  eventos: Pick<EventosService, 'registrar'>,
  pedidos: Pick<PedidosService, 'preparar' | 'registrarDados'>,
  catalogo: Pick<Catalogo, 'obter'>,
): FerramentaExecutavel[] {
  return [
    consultarPrazo,
    consultarPolitica,
    criarBuscarProdutos(busca, eventos),
    criarMostrarFoto(catalogo),
    criarRegistrarDadosPedido(pedidos),
    criarPrepararPedido(pedidos, eventos, 'vic'),
  ];
}

/** VIC: atendente e vendedora. Só prompt e ferramentas; o resto é comum. */
@Injectable()
export class VicAgente extends Agente {
  readonly nome = 'vic' as const;
  private readonly logger = new Logger('VIC');
  private readonly ferramentas: RegistroFerramentas;

  constructor(
    @Inject(ModeloLinguagem) private readonly modelo: ModeloLinguagem,
    @Inject(BuscaCatalogo) busca: BuscaCatalogo,
    @Inject(EventosService) eventos: Pick<EventosService, 'registrar'>,
    @Inject(PedidosService)
    pedidos: Pick<PedidosService, 'preparar' | 'registrarDados'>,
    @Inject(Catalogo) catalogo: Pick<Catalogo, 'obter'>,
  ) {
    super();
    this.ferramentas = new RegistroFerramentas(
      ferramentasDaVic(busca, eventos, pedidos, catalogo),
    );
  }

  responder(entrada: EntradaAgente): AsyncGenerator<string, FimLaco> {
    return rodarLaco({
      conversaId: entrada.conversaId,
      modelo: this.modelo,
      sistema: sistemaDoTurno(entrada.intencao, entrada.contexto),
      mensagens: entrada.mensagens,
      ferramentas: this.ferramentas,
      maxTokens: MAX_TOKENS,
      logger: this.logger,
      saida: entrada.saida,
    });
  }
}
