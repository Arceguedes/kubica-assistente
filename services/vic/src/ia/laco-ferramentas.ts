import type { Logger } from '@nestjs/common';
import {
  ErroFerramenta,
  type ContextoFerramenta,
  type FerramentaExecutavel,
  type SaidaConversa,
} from '../ferramentas/ferramenta.js';
import type { RegistroFerramentas } from '../ferramentas/registro.js';
import { mascararArgumentos } from '../lgpd/mascarar.js';
import { FRASE_EQUIPE } from '../frases.js';
import {
  fontesDasMensagens,
  problemasDoTexto,
  versaoDoCodigo,
} from './checagem.js';
import type { Mensagem, ModeloLinguagem, Parte } from './modelo-linguagem.js';

/** Instrução da 2ª tentativa, quando a checagem acha erro no texto. */
export const INSTRUCAO_REFAZER =
  'Sua resposta anterior não foi enviada porque tinha: {problemas}. Escreva a resposta inteira de novo, do zero, só com números que vieram da cliente ou das ferramentas, sem falar de correção e sem descrever fotos (você não vê fotos). Não chame ferramentas.';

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
 * O texto só sai (yield) no fim, depois da checagem (src/ia/checagem.ts):
 * com erro, a resposta inteira é refeita 1 vez (sem ferramentas); errou de
 * novo, vai a versão montada pelo código (lista do buscar_produtos ou
 * FRASE_EQUIPE). A correção nunca aparece para a cliente.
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

  // Fontes de antes da resposta (histórico + mensagem nova).
  const inicio = mensagens.length;
  let texto = '';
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
        texto += evento.texto;
      } else if (evento.tipo === 'fim') {
        pediuFerramenta = evento.motivo === 'ferramenta';
      } else {
        partes.push(evento);
      }
    }

    const chamadas = partes.filter((p) => p.tipo === 'chamada_ferramenta');
    if (!pediuFerramenta || chamadas.length === 0) {
      const final = await checado(texto, mensagens, inicio, pedido, definicoes);
      if (final) yield final;
      return 'ok';
    }
    if (rodada >= maxRodadas) {
      if (texto) yield texto;
      return 'limite_ferramentas';
    }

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

/**
 * Checa o texto da resposta. Com problema, refaz 1 vez; com problema de
 * novo (ou se o modelo tentar ferramenta), vai a versão do código.
 */
async function checado(
  texto: string,
  mensagens: Mensagem[],
  inicio: number,
  pedido: PedidoLaco,
  definicoes: ReturnType<RegistroFerramentas['definicoes']>,
): Promise<string> {
  if (!texto.trim()) return texto;
  const fontes = fontesDasMensagens(mensagens);
  // O texto que a própria IA escreveu nesta resposta não é fonte.
  const minhas = new Set(
    mensagens
      .slice(inicio)
      .filter((m) => m.papel === 'assistente')
      .flatMap((m) => m.partes)
      .flatMap((p) => (p.tipo === 'texto' ? [p.texto] : [])),
  );
  const daqui = fontes.filter((f) => !minhas.has(f));
  const problemas = problemasDoTexto(texto, daqui);
  if (!problemas.length) return texto;
  pedido.logger.warn(
    `checagem achou ${problemas.join('; ')}: refazendo a resposta (conversa ${pedido.conversaId})`,
  );

  let refeito = '';
  let pediuFerramenta = false;
  try {
    for await (const evento of pedido.modelo.conversar({
      sistema: `${pedido.sistema}\n${INSTRUCAO_REFAZER.replace('{problemas}', problemas.join('; '))}`,
      mensagens,
      ferramentas: definicoes,
      maxTokens: pedido.maxTokens,
    })) {
      if (evento.tipo === 'texto') refeito += evento.texto;
      else if (evento.tipo === 'chamada_ferramenta') pediuFerramenta = true;
    }
  } catch (err) {
    pedido.logger.warn(
      `refazer falhou: ${err instanceof Error ? err.message : 'erro'}`,
    );
  }
  const deNovo = refeito.trim() ? problemasDoTexto(refeito, daqui) : ['vazio'];
  if (!pediuFerramenta && !deNovo.length) return refeito;
  pedido.logger.warn(
    `checagem achou ${deNovo.join('; ') || 'ferramenta'} de novo: vai a versão do código`,
  );
  return versaoDoCodigo(mensagens) ?? FRASE_EQUIPE;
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
