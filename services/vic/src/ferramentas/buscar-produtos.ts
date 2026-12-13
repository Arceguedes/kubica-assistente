import type { BuscaCatalogo } from '../catalogo/busca/busca-catalogo.js';
import {
  disponivel,
  type Produto,
  type Variacao,
} from '../catalogo/catalogo.js';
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
        'disponíveis, o preço de cada uma, a foto e o link da página do produto. Use depois de entender o que a cliente quer ' +
        '(para quem é ou para que vai usar; tema ou cor). Mostre só o que a ferramenta devolver, ' +
        'com o preço exatamente como veio. Sem resultado, ela devolve até 3 alternativas em estoque.',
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
      const produtos = paraOpcoes(encontrados);
      if (produtos.length > 0) {
        await registrar(contexto?.conversaId, produtos, false);
        return JSON.stringify({ produtos });
      }

      // Busca vazia nunca encerra a venda: oferece o que tem em estoque,
      // só nome e preço (a lista cabe em 1 mensagem de até 280 caracteres).
      const alternativas = paraAlternativas(
        await busca.alternativas(MAX_OPCOES * 3),
      );
      await registrar(contexto?.conversaId, alternativas, true);
      return JSON.stringify({
        produtos: [],
        aviso: `nenhum produto para "${termo}"`,
        alternativas,
        instrucao: alternativas.length
          ? 'Diga em 1 frase curta que não há produto para esse termo e ofereça estas alternativas em estoque, ' +
            '1 linha cada, só com nome e preço exatamente como vieram, e termine com 1 pergunta. ' +
            'Tudo em até 280 caracteres. Não pergunte outro tema antes de oferecer.'
          : 'Não há produto em estoque agora. Diga isso em 1 frase e ofereça chamar a equipe. Não invente produto.',
      });

      async function registrar(
        conversaId: string | undefined,
        lista: { id: string }[],
        alternativa: boolean,
      ) {
        if (!conversaId || lista.length === 0) return;
        await eventos.registrar({
          conversaId,
          tipo: 'opcoes_mostradas',
          dados: {
            produtos: lista.map((p) => p.id),
            ...(alternativa ? { alternativas: true } : {}),
          },
        });
      }
    },
  };
}

/**
 * Até 3 produtos com variações disponíveis e preço formatado pelo código,
 * com a 1ª foto e o link da página quando a loja tiver.
 */
export function paraOpcoes(lista: Produto[]) {
  return lista
    .map((p) => ({
      id: p.id,
      nome: p.nome,
      ...(p.foto ? { foto: p.foto } : {}),
      ...(p.link ? { link: p.link } : {}),
      variacoes: p.variacoes.filter(disponivel).map((v) => ({
        id: v.id,
        nome: v.nome || 'única',
        preco: precoParaMostrar(v),
      })),
    }))
    .filter((p) => p.variacoes.length > 0)
    .slice(0, MAX_OPCOES);
}

/**
 * Alternativas de uma busca vazia: até 3, só id, nome e preço (o da variação
 * mais barata; "a partir de" quando as variações têm preços diferentes).
 * As variações vêm depois, numa busca pelo produto escolhido.
 */
export function paraAlternativas(lista: Produto[]) {
  return paraOpcoes(lista).map((p) => {
    const precos = lista
      .find((x) => x.id === p.id)!
      .variacoes.filter(disponivel)
      .sort((a, b) => a.precoCentavos - b.precoCentavos);
    const variosPrecos = new Set(precos.map((v) => v.precoCentavos)).size > 1;
    const preco = precoParaMostrar(precos[0]);
    return {
      id: p.id,
      nome: p.nome,
      preco: variosPrecos ? `a partir de ${preco}` : preco,
    };
  });
}

/** "R$ 39,90" ou, em promoção, "de R$ 39,90 por R$ 29,90" (montado pelo código). */
export function precoParaMostrar(v: Variacao): string {
  const venda = formatarReais(v.precoCentavos);
  return v.precoOriginalCentavos !== undefined &&
    v.precoOriginalCentavos > v.precoCentavos
    ? `de ${formatarReais(v.precoOriginalCentavos)} por ${venda}`
    : venda;
}
