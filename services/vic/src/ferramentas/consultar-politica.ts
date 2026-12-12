import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ErroFerramenta, type FerramentaExecutavel } from './ferramenta.js';

export const TEMAS_POLITICA = ['trocas', 'cuidados', 'envio'] as const;
export type TemaPolitica = (typeof TEMAS_POLITICA)[number];

const ARQUIVO = join(import.meta.dirname, '..', '..', 'data', 'politicas.json');

/** Lê data/politicas.json (sem RAG por enquanto). `arquivo` só muda nos testes. */
export function criarConsultarPolitica(
  arquivo = ARQUIVO,
): FerramentaExecutavel {
  let politicas: Promise<Record<string, string>> | undefined;
  const carregar = () =>
    (politicas ??= readFile(arquivo, 'utf8').then(
      (texto) => JSON.parse(texto) as Record<string, string>,
    ));

  return {
    definicao: {
      nome: 'consultar_politica',
      descricao:
        'Consulta a política oficial da Kubica sobre um tema: trocas (trocas e devoluções), ' +
        'cuidados (como cuidar e limpar as peças) ou envio (como a loja envia). ' +
        'Use sempre que a cliente perguntar sobre esses temas e responda só com o texto devolvido.',
      parametros: {
        type: 'object',
        properties: {
          tema: {
            type: 'string',
            enum: [...TEMAS_POLITICA],
            description: 'Tema da política.',
          },
        },
        required: ['tema'],
        additionalProperties: false,
      },
    },

    async executar(argumentos) {
      const tema =
        typeof argumentos.tema === 'string'
          ? argumentos.tema.trim().toLowerCase()
          : '';
      if (!(TEMAS_POLITICA as readonly string[]).includes(tema)) {
        throw new ErroFerramenta(
          `Tema inválido: "${String(argumentos.tema)}". Use um destes: ${TEMAS_POLITICA.join(', ')}.`,
        );
      }
      const texto = (await carregar())[tema]?.trim();
      if (!texto) {
        throw new ErroFerramenta(
          `A política de ${tema} ainda não foi cadastrada. Chame a equipe.`,
        );
      }
      return JSON.stringify({ tema, texto });
    },
  };
}

export const consultarPolitica = criarConsultarPolitica();
