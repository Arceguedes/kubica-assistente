import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ErroFerramenta, type FerramentaExecutavel } from './ferramenta.js';

export const UFS = [
  'AC',
  'AL',
  'AM',
  'AP',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MG',
  'MS',
  'MT',
  'PA',
  'PB',
  'PE',
  'PI',
  'PR',
  'RJ',
  'RN',
  'RO',
  'RR',
  'RS',
  'SC',
  'SE',
  'SP',
  'TO',
] as const;

interface TabelaPrazos {
  producaoDiasUteis: number;
  envioDiasUteisPorUf: Record<string, number>;
}

// data/ fica na raiz do serviço: o mesmo caminho vale em src/ e em dist/.
const ARQUIVO = join(import.meta.dirname, '..', '..', 'data', 'prazos.json');

let tabela: Promise<TabelaPrazos> | undefined;
function carregar(): Promise<TabelaPrazos> {
  tabela ??= readFile(ARQUIVO, 'utf8').then(
    (texto) => JSON.parse(texto) as TabelaPrazos,
  );
  return tabela;
}

export const consultarPrazo: FerramentaExecutavel = {
  definicao: {
    nome: 'consultar_prazo',
    descricao:
      'Consulta o prazo de entrega da Kubica para um estado: produção + envio, em dias úteis. ' +
      'Use sempre que a cliente perguntar prazo ou quando o pedido chega. ' +
      'Precisa da UF de destino; se a cliente não disse a cidade ou o estado, pergunte antes.',
    parametros: {
      type: 'object',
      properties: {
        uf: {
          type: 'string',
          enum: [...UFS],
          description: 'Sigla do estado de destino, ex.: CE, SP.',
        },
      },
      required: ['uf'],
      additionalProperties: false,
    },
  },

  async executar(argumentos) {
    const uf =
      typeof argumentos.uf === 'string'
        ? argumentos.uf.trim().toUpperCase()
        : '';
    const { producaoDiasUteis, envioDiasUteisPorUf } = await carregar();
    const envio = envioDiasUteisPorUf[uf];
    if (!(UFS as readonly string[]).includes(uf) || envio === undefined) {
      throw new ErroFerramenta(
        `UF inválida: "${String(argumentos.uf)}". Use a sigla de um dos 27 estados, ex.: CE.`,
      );
    }
    return JSON.stringify({
      uf,
      producao: producaoDiasUteis,
      envio,
      total: producaoDiasUteis + envio,
      unidade: 'dias úteis',
    });
  },
};
