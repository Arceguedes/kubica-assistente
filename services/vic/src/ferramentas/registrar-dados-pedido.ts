import type { PedidosService } from '../pedidos/pedidos.service.js';
import { faltaParaCliente } from '../pedidos/dados-pedido.js';
import { fraseFaltaDado } from '../frases.js';
import { ErroFerramenta, type FerramentaExecutavel } from './ferramenta.js';

const CAMPOS = [
  'nome',
  'sobrenome',
  'email',
  'cep',
  'rua',
  'numero',
  'complemento',
  'bairro',
  'cidade',
  'uf',
] as const;

const texto = (description: string) => ({ type: 'string', description });

/**
 * Guarda os dados do pedido que a cliente mandou numa mensagem só, já
 * separados pela IA. O código confere e-mail, CEP (8 dígitos) e UF, junta
 * com o que já estava guardado e diz o que ainda falta.
 */
export function criarRegistrarDadosPedido(
  pedidos: Pick<PedidosService, 'registrarDados'>,
): FerramentaExecutavel {
  return {
    camposPessoais: [...CAMPOS],
    definicao: {
      nome: 'registrar_dados_pedido',
      descricao:
        'Guarda os dados do pedido que a cliente mandou: separe nome, sobrenome, e-mail e o ' +
        'endereço (CEP, rua, número, complemento, bairro, cidade, UF), ou retirada = true se ela ' +
        'vai retirar. Mande só os campos que ela escreveu; o que já foi guardado fica. Com o CEP, ' +
        'o sistema preenche rua, bairro, cidade e estado. Faltando algo, a resposta traz a frase ' +
        'pronta para pedir. Completo, chame preparar_pedido.',
      parametros: {
        type: 'object',
        properties: {
          nome: texto('Primeiro nome.'),
          sobrenome: texto('Sobrenome (o resto do nome completo).'),
          email: texto('E-mail.'),
          cep: texto('CEP, com ou sem traço.'),
          rua: texto('Rua, avenida etc., sem o número.'),
          numero: texto('Número da casa ou prédio ("s/n" se não tiver).'),
          complemento: texto('Apartamento, bloco, casa etc. Opcional.'),
          bairro: texto('Bairro.'),
          cidade: texto('Cidade.'),
          uf: texto('Sigla do estado do endereço, ex.: CE.'),
          retirada: {
            type: 'boolean',
            description: 'true se a cliente vai retirar (sem endereço).',
          },
        },
        additionalProperties: false,
      },
    },

    async executar(argumentos, contexto) {
      if (!contexto) throw new ErroFerramenta('Sem conversa.');
      const { faltando, invalidos } = await pedidos.registrarDados(
        contexto.conversaId,
        argumentos,
      );
      if (!faltando.length && !invalidos.length) {
        return JSON.stringify({
          ok: true,
          instrucao: 'Dados completos. Chame preparar_pedido com os itens.',
        });
      }
      return JSON.stringify({
        ok: false,
        frase: fraseFaltaDado(
          faltaParaCliente(
            faltando.filter((c) => !invalidos.includes(c)),
            invalidos,
          ),
        ),
        instrucao:
          'Responda só com a frase, exatamente como veio (pode começar com "Anotado!"). Não peça outro dado.',
      });
    },
  };
}
