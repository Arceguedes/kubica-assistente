import type { BuscaCatalogo } from '../catalogo/busca/busca-catalogo.js';
import { disponivel } from '../catalogo/catalogo.js';
import { formatarReais } from '../catalogo/dinheiro.js';
import type { EventosService } from '../eventos/eventos.service.js';
import { ErroFerramenta, type FerramentaExecutavel } from './ferramenta.js';

/** No máximo 3 opções para a cliente (regra no código). */
export const MAX_OPCOES = 3;

/**
 * Busca no catálogo e devolve até 3 produtos, só com variações disponíveis e
 * preço já formatado ("R$ 39,90"). O modelo nunca vê centavos nem esgotados.
 */
export function criarBuscarProdutos(
  busca: Pick<BuscaCatalogo, 'buscar' | 'alternativas'>,
  eventos: Pick<EventosService, 'registrar'>,
): FerramentaExecutavel {
  return {
    definicao: {
      nome: 'buscar_produtos',
      descricao:
        'Busca produtos prontos no catálogo da Kubica. Devolve até 3 opções com as variações ' +
        'disponíveis e o preço de cada uma. Use depois de entender o que a cliente quer ' +
        '(para quem é ou para que vai usar; tema ou cor). Mostre só o que a ferramenta devolver, ' +
        'com o preço exatamente como veio.',
      parametros: {
        type: 'object',
        properties: {
          busca: {
            type: 'string',
            description:
              'Palavras do que a cliente procura, ex.: "chaveiro pokemon", "fidget azul".',
          },
        },
        required: ['busca'],
        additionalProperties: false,
      },
    },

    async executar(argumentos, contexto) {
      const termo =
        typeof argumentos.busca === 'string' ? argumentos.busca.trim() : '';
      if (termo.length < 2) {
        throw new ErroFerramenta(
          'Diga o que procurar, ex.: "chaveiro pokemon".',
        );
      }
      // Busca mais que 3 porque alguns podem estar esgotados.
      const { produtos: encontrados } = await busca.buscar(
        termo,
        MAX_OPCOES * 3,
      );
      const produtos = encontrados
        .map((p) => ({
          id: p.id,
          nome: p.nome,
          variacoes: p.variacoes.filter(disponivel).map((v) => ({
            id: v.id,
            nome: v.nome || 'única',
            preco: formatarReais(v.precoCentavos),
          })),
        }))
        .filter((p) => p.variacoes.length > 0)
        .slice(0, MAX_OPCOES);

      if (contexto && produtos.length > 0) {
        await eventos.registrar({
          conversaId: contexto.conversaId,
          tipo: 'opcoes_mostradas',
          dados: { produtos: produtos.map((p) => p.id) },
        });
      }
      return JSON.stringify(
        produtos.length > 0
          ? { produtos }
          : {
              produtos: [],
              aviso:
                'Nada disponível com essa busca. Pergunte outro tema ou cor; não invente produto.',
            },
      );
    },
  };
}
