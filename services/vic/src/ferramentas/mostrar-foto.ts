import type { Catalogo } from '../catalogo/catalogo.js';
import { legendaDaFoto } from '../frases.js';
import { ErroFerramenta, type FerramentaExecutavel } from './ferramenta.js';

export { legendaDaFoto };

/**
 * Manda a 1ª foto do produto para a cliente (no WhatsApp, mensagem de imagem
 * com legenda; na /demo, a foto no balão). A URL e a legenda vêm do
 * catálogo, nunca do modelo.
 */
export function criarMostrarFoto(
  catalogo: Pick<Catalogo, 'obter'>,
): FerramentaExecutavel {
  return {
    definicao: {
      nome: 'mostrar_foto',
      descricao:
        'Manda para a cliente a foto do produto, com a legenda pronta. Use quando ela pedir ' +
        'foto ou quiser ver o produto. Use o id que veio do buscar_produtos.',
      parametros: {
        type: 'object',
        properties: {
          produto_id: {
            type: 'string',
            description: 'id do produto (buscar_produtos)',
          },
        },
        required: ['produto_id'],
        additionalProperties: false,
      },
    },

    async executar(argumentos, contexto) {
      const id =
        typeof argumentos.produto_id === 'string'
          ? argumentos.produto_id.trim()
          : '';
      if (!id) {
        throw new ErroFerramenta(
          'Diga o produto_id (veio do buscar_produtos).',
        );
      }
      const produto = await catalogo.obter(id);
      if (!produto) {
        throw new ErroFerramenta(
          `Produto ${id} não encontrado. Busque de novo com buscar_produtos.`,
        );
      }
      if (!produto.foto) {
        return JSON.stringify({
          ok: false,
          instrucao:
            'Esse produto está sem foto no momento. Diga isso em 1 frase gentil, sem link, e siga com a compra.',
        });
      }
      contexto?.saida?.imagens.push({
        url: produto.foto,
        legenda: legendaDaFoto(produto.nome),
      });
      return JSON.stringify({
        ok: true,
        instrucao:
          'O sistema manda a foto com a legenda "Aqui está a foto do produto. Gostaria de levar uma unidade?". ' +
          'Não escreva nada: o seu texto não vai para a cliente quando há foto.',
      });
    },
  };
}
