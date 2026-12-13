import type { BuscaCatalogo } from '../catalogo/busca/busca-catalogo.js';
import {
  disponivel,
  type Produto,
  type Variacao,
} from '../catalogo/catalogo.js';
import { formatarReais } from '../catalogo/dinheiro.js';
import { variacaoNatural } from '../catalogo/variacao.js';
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
        'disponíveis e o preço de cada uma (produto de uma variação só vem com variacao_id e preco, sem lista). ' +
        'Use depois de entender o que a cliente quer ' +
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

      // Busca vazia: até 3 itens próximos pelo significado (acima do limiar,
      // em estoque, nunca personalizado), só nome e preço (cabe em 280).
      // Nenhum próximo: nada de lista, a Vic pergunta o tema.
      const alternativas = paraAlternativas(
        await busca.alternativas(termo, MAX_OPCOES),
      );
      await registrar(contexto?.conversaId, alternativas, true);
      return JSON.stringify({
        produtos: [],
        aviso: `nenhum produto para "${termo}"`,
        alternativas,
        instrucao: alternativas.length
          ? 'Comece com 1 frase de até 40 caracteres (ex.: "Esse não temos, mas temos:"), ofereça estas alternativas ' +
            'em estoque, 1 linha cada, só com nome e preço exatamente como vieram, e termine com um convite curto ' +
            '("Gostaria de alguma delas?"). Tudo em até 280 caracteres. Não pergunte outro tema antes de oferecer.'
          : 'Nada parecido no catálogo. Não liste produto nenhum e não invente. Diga em 1 frase curta que esse a gente não tem ' +
            'e pergunte, de forma cordial, qual tema ou tipo de peça a pessoa curte (ex.: "Esse a gente não tem. ' +
            'Poderia nos contar qual tema ou tipo de peça você curte?"). Não chame a equipe.',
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

/** Opção mostrada à IA: produto de uma variação só vem sem lista de variações. */
export type Opcao =
  | { id: string; nome: string; variacao_id: string; preco: string }
  | {
      id: string;
      nome: string;
      variacoes: { id: string; nome: string; preco: string }[];
    };

/**
 * Até 3 produtos com variações disponíveis e preço formatado pelo código.
 * Produto de uma variação só (sem nome de variação) vem com variacao_id e
 * preço direto: a Vic não cita a variação. Foto e link da página não vão
 * para a IA (a foto sai pelo mostrar_foto, com legenda do código).
 */
export function paraOpcoes(lista: Produto[]): Opcao[] {
  return lista
    .map((p): Opcao | undefined => {
      const disponiveis = p.variacoes.filter(disponivel);
      if (disponiveis.length === 0) return undefined;
      const [unica] = p.variacoes;
      if (p.variacoes.length === 1 && !unica.nome.trim()) {
        return {
          id: p.id,
          nome: p.nome,
          variacao_id: unica.id,
          preco: precoParaMostrar(unica),
        };
      }
      return {
        id: p.id,
        nome: p.nome,
        variacoes: disponiveis.map((v) => ({
          id: v.id,
          // "cor Preto", não "Cor: Preto" (a Vic diz "na cor Preto").
          nome: variacaoNatural(v.nome),
          preco: precoParaMostrar(v),
        })),
      };
    })
    .filter((p): p is Opcao => p !== undefined)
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
