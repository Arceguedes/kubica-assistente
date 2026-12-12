import type { Logger } from '@nestjs/common';
import {
  ErroFerramenta,
  type ContextoFerramenta,
  type FerramentaExecutavel,
  type SaidaConversa,
} from '../ferramentas/ferramenta.js';
import type { RegistroFerramentas } from '../ferramentas/registro.js';
import { mascararArgumentos } from '../lgpd/mascarar.js';
import type { Mensagem, ModeloLinguagem, Parte } from './modelo-linguagem.js';

/** No máximo 3 execuções de ferramenta por resposta (regra no código). */
export const MAX_RODADAS_FERRAMENTA = 3;

/** Como o laço terminou: 'ok' ou passou do limite de rodadas de ferramenta. */
export type FimLaco = 'ok' | 'limite_ferramentas';

export interface PedidoLaco {
  conversaId: string;
  modelo: ModeloLinguagem;
  sistema: string;
  /** Histórico + mensagem nova. O laço acrescenta as rodadas de ferramenta. */
  mensagens: Mensagem[];
  ferramentas: RegistroFerramentas;
  maxTokens: number;
  logger: Logger;
  maxRodadas?: number;
  /** Onde as ferramentas põem texto e botões montados pelo código. */
  saida?: SaidaConversa;
}

/**
 * Laço de ferramenta, igual para todos os agentes: chama o modelo, executa as
 * ferramentas pedidas e devolve o resultado, até o modelo concluir.
 * Só o texto sai (yield); o retorno diz como terminou.
 */
export async function* rodarLaco(
  pedido: PedidoLaco,
): AsyncGenerator<string, FimLaco, void> {
  const {
    conversaId,
    modelo,
    sistema,
    mensagens,
    ferramentas,
    maxTokens,
    logger,
  } = pedido;
  const maxRodadas = pedido.maxRodadas ?? MAX_RODADAS_FERRAMENTA;
  const definicoes = ferramentas.definicoes();

  for (let rodada = 0; ; rodada++) {
    const partes: Parte[] = [];
    let pediuFerramenta = false;

    for await (const evento of modelo.conversar({
      sistema,
      mensagens,
      ferramentas: definicoes,
      maxTokens,
    })) {
      if (evento.tipo === 'texto') {
        const ultima = partes.at(-1);
        if (ultima?.tipo === 'texto') ultima.texto += evento.texto;
        else partes.push({ tipo: 'texto', texto: evento.texto });
        yield evento.texto;
      } else if (evento.tipo === 'fim') {
        pediuFerramenta = evento.motivo === 'ferramenta';
      } else {
        partes.push(evento);
      }
    }

    const chamadas = partes.filter((p) => p.tipo === 'chamada_ferramenta');
    if (!pediuFerramenta || chamadas.length === 0) return 'ok';
    if (rodada >= maxRodadas) return 'limite_ferramentas';

    mensagens.push({ papel: 'assistente', partes });
    const resultados: Parte[] = [];
    for (const c of chamadas) {
      resultados.push(
        await executar(c, ferramentas, logger, {
          conversaId,
          saida: pedido.saida,
        }),
      );
    }
    mensagens.push({ papel: 'usuario', partes: resultados });
  }
}

async function executar(
  chamada: Extract<Parte, { tipo: 'chamada_ferramenta' }>,
  ferramentas: RegistroFerramentas,
  logger: Logger,
  contexto: ContextoFerramenta,
): Promise<Parte> {
  const { id, nome, argumentos } = chamada;
  const ferramenta = ferramentas.buscar(nome);
  logger.log(`ferramenta ${nome} ${paraLog(argumentos, ferramenta)}`);
  if (!ferramenta) {
    return {
      tipo: 'resultado_ferramenta',
      id,
      conteudo: `Ferramenta desconhecida: ${nome}`,
      erro: true,
    };
  }
  try {
    const conteudo = await ferramenta.executar(argumentos, contexto);
    return { tipo: 'resultado_ferramenta', id, conteudo };
  } catch (err) {
    if (!(err instanceof ErroFerramenta)) {
      logger.error(
        `ferramenta ${nome} falhou: ${err instanceof Error ? err.message : 'erro'}`,
      );
    }
    return {
      tipo: 'resultado_ferramenta',
      id,
      conteudo:
        err instanceof ErroFerramenta
          ? err.message
          : 'Erro interno ao consultar. Não invente a resposta.',
      erro: true,
    };
  }
}

/** Argumentos para o log, sem dado pessoal (campos marcados, telefone e e-mail). */
export function paraLog(
  argumentos: Record<string, unknown>,
  ferramenta?: FerramentaExecutavel,
): string {
  return mascararArgumentos(argumentos, ferramenta?.camposPessoais ?? []);
}
