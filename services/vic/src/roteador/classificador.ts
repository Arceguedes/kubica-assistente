import { Inject, Injectable, Logger } from '@nestjs/common';
import { MODELO_RAPIDO } from '../ia/ia.module.js';
import type { ModeloLinguagem } from '../ia/modelo-linguagem.js';
import type { MensagemSalva } from '../chat/chat.repository.js';

export const INTENCOES = [
  'duvida',
  'compra',
  'orcamento',
  'problema',
  'pessoa',
] as const;
export type Intencao = (typeof INTENCOES)[number];

export interface Classificacao {
  intencao: Intencao;
  /**
   * 'ia' = modelo rápido; 'regra' = palavras-chave (IA falhou ou respondeu
   * lixo); 'contexto' = resposta a uma pergunta do bot (sem classificar).
   */
  origem: 'ia' | 'regra' | 'contexto';
}

export const PROMPT_CLASSIFICADOR = `Você classifica a ÚLTIMA mensagem da cliente da Kubica, loja de impressão 3D (fidgets, chaveiros, peças geek), em UMA intenção:
- duvida: pergunta sobre produto, prazo, frete, trocas, cuidados, pagamento, foto de produto, aviso de que mandou o comprovante, ou só um cumprimento.
- compra: quer comprar, ver opções prontas, escolher cor, tema, variação ou quantidade de um produto da loja.
- orcamento: orçamento personalizado: clicker ou fidget com a arte ou a logo da pessoa (mesmo que a loja tenha um produto "personalizado"), placa, expositor ou peça de Artist Alley sob medida, cor ou tamanho fora do catálogo, impressão de arquivo dela (STL/3MF), modelagem, pedido de empresa, brinde, revenda ou atacado.
- problema: pedido atrasado, que não chegou, com defeito, quebrado, errado, cobrança indevida, troca, reembolso ou reclamação.
- pessoa: pede para falar com uma pessoa, atendente ou humano.
Use o histórico só para entender o contexto (ex.: "azul" no meio de uma compra é compra).
Responda só com a palavra da intenção, minúscula e sem acento. Nada mais.`;

/** Classificador de intenção: base do roteador entre agentes. */
@Injectable()
export class Classificador {
  private readonly logger = new Logger(Classificador.name);

  constructor(
    @Inject(MODELO_RAPIDO) private readonly modelo: ModeloLinguagem,
  ) {}

  async classificar(
    historico: MensagemSalva[],
    mensagem: string,
    anterior?: string | null,
  ): Promise<Classificacao> {
    try {
      let texto = '';
      for await (const evento of this.modelo.conversar({
        sistema: PROMPT_CLASSIFICADOR,
        mensagens: [
          {
            papel: 'usuario',
            partes: [
              {
                tipo: 'texto',
                texto: montarEntrada(historico, mensagem, anterior),
              },
            ],
          },
        ],
        ferramentas: [],
        maxTokens: 200,
      })) {
        if (evento.tipo === 'texto') texto += evento.texto;
      }
      const intencao = lerIntencao(texto);
      if (intencao) return { intencao, origem: 'ia' };
      this.logger.warn('classificador respondeu fora da lista; usando regra');
    } catch (err) {
      this.logger.warn(
        `classificador falhou (${err instanceof Error ? err.message : 'erro'}); usando regra`,
      );
    }
    return {
      intencao: classificarPorRegra(mensagem, anterior),
      origem: 'regra',
    };
  }
}

function montarEntrada(
  historico: MensagemSalva[],
  mensagem: string,
  anterior?: string | null,
): string {
  const linhas = historico
    .slice(-6)
    .map((m) => `${m.papel === 'user' ? 'Cliente' : 'Loja'}: ${m.texto}`);
  return [
    `Intenção anterior: ${anterior ?? 'nenhuma'}`,
    'Histórico:',
    linhas.length ? linhas.join('\n') : '(vazio)',
    '',
    `Última mensagem da cliente: ${mensagem}`,
  ].join('\n');
}

function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Aceita só uma palavra da lista (com ou sem acento, pontuação em volta). */
export function lerIntencao(texto: string): Intencao | undefined {
  const palavra = semAcento(texto)
    .trim()
    .replace(/[^a-z]/g, '');
  return (INTENCOES as readonly string[]).includes(palavra)
    ? (palavra as Intencao)
    : undefined;
}

const REGRAS: [Intencao, RegExp][] = [
  [
    'pessoa',
    /\b(atendente|humano|pessoa de verdade|falar com (alguem|uma pessoa|voces))\b/,
  ],
  [
    'problema',
    /\b(defeito|quebrad|nao chegou|atrasad|veio errad|reclama|cobranca|cobrad)/,
  ],
  [
    'orcamento',
    /\b(orcamento|personalizad|encomenda|atacado|minha arte|minha logo|logo da empresa)/,
  ],
  [
    'compra',
    /\b(comprar|quero|queria|presente|chaveiro|fidget|tem (de|do|da|em|na|no)\b|cor|tamanho)/,
  ],
];

/** Plano B sem IA: palavras-chave; sem pista, mantém a anterior ou dúvida. */
export function classificarPorRegra(
  mensagem: string,
  anterior?: string | null,
): Intencao {
  const texto = semAcento(mensagem);
  for (const [intencao, regra] of REGRAS) {
    if (regra.test(texto)) return intencao;
  }
  return anterior && (INTENCOES as readonly string[]).includes(anterior)
    ? (anterior as Intencao)
    : 'duvida';
}
