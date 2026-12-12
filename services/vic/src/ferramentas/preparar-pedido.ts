import type { EventosService } from '../eventos/eventos.service.js';
import { ErroPedido, type PedidosService } from '../pedidos/pedidos.service.js';
import { separarNome } from '../pedidos/contato.js';
import { resumoDoPedido } from '../pedidos/resumo.js';
import { ErroFerramenta, type FerramentaExecutavel } from './ferramenta.js';

export const TITULO_BOTAO = 'Gerar link';

/**
 * Prepara o pedido. O código confere preço, estoque e frete, grava o pedido,
 * monta o resumo e põe o botão "Gerar link" na resposta. O modelo não recebe
 * nenhum valor: só a instrução de pedir para a cliente conferir.
 */
export function criarPrepararPedido(
  pedidos: Pick<PedidosService, 'preparar'>,
  eventos: Pick<EventosService, 'registrar'>,
  agente = 'vic',
): FerramentaExecutavel {
  return {
    camposPessoais: ['nome_completo', 'email'],
    definicao: {
      nome: 'preparar_pedido',
      descricao:
        'Prepara o pedido de produtos prontos que a cliente escolheu e mostra a ela o resumo com ' +
        'valores e frete, e o botão "Gerar link". Chame só quando tiver: os itens (ids vindos do ' +
        'buscar_produtos, variação e quantidade), o nome completo, o e-mail e o estado (UF) ' +
        'de entrega. Se faltar algum dado, pergunte um por mensagem antes de chamar.',
      parametros: {
        type: 'object',
        properties: {
          itens: {
            type: 'array',
            minItems: 1,
            items: {
              type: 'object',
              properties: {
                produto_id: {
                  type: 'string',
                  description: 'id do produto (buscar_produtos)',
                },
                variacao_id: {
                  type: 'string',
                  description: 'id da variação (buscar_produtos)',
                },
                quantidade: { type: 'integer', minimum: 1 },
              },
              required: ['produto_id', 'variacao_id', 'quantidade'],
              additionalProperties: false,
            },
          },
          nome_completo: {
            type: 'string',
            description: 'Nome e sobrenome da cliente, como ela escreveu.',
          },
          email: { type: 'string', description: 'E-mail da cliente.' },
          uf: {
            type: 'string',
            description: 'Sigla do estado de entrega, ex.: CE.',
          },
        },
        required: ['itens', 'nome_completo', 'email', 'uf'],
        additionalProperties: false,
      },
    },

    async executar(argumentos, contexto) {
      if (!contexto) throw new ErroFerramenta('Sem conversa.');
      const itens = Array.isArray(argumentos.itens)
        ? (argumentos.itens as Record<string, unknown>[]).map((i) => ({
            produtoId: i?.produto_id,
            variacaoId: i?.variacao_id,
            quantidade: i?.quantidade,
          }))
        : [];
      try {
        const pedido = await pedidos.preparar({
          conversaId: contexto.conversaId,
          agente,
          ...separarNome(argumentos.nome_completo),
          email: argumentos.email,
          uf: argumentos.uf,
          itens,
        });
        contexto.saida?.anexos.push(resumoDoPedido(pedido));
        contexto.saida?.acoes.push({
          tipo: 'gerar_link',
          pedidoId: pedido.id,
          titulo: TITULO_BOTAO,
        });
        await eventos.registrar({
          conversaId: contexto.conversaId,
          agente,
          tipo: 'resumo_pedido',
          dados: { pedidoId: pedido.id, totalCentavos: pedido.totalCentavos },
        });
        return JSON.stringify({
          ok: true,
          instrucao:
            'O sistema vai mandar o resumo com itens, valores e frete, e o botão "Gerar link", logo depois da sua mensagem. ' +
            'Escreva só uma frase curta pedindo para a cliente conferir o resumo e tocar em "Gerar link". ' +
            'Não repita itens, valores, frete nem total.',
        });
      } catch (err) {
        if (err instanceof ErroPedido) {
          throw new ErroFerramenta(err.message);
        }
        throw err;
      }
    },
  };
}
