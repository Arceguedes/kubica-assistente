import type { ProdutoCatalogo } from '../catalogo.js';
import type { Sinonimos } from './sinonimos.js';

export function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Texto comparável como frase: sem acento, minúsculo, só letras e números. */
export function frase(texto: string): string {
  return normalizar(texto)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Palavras da busca com 3+ letras; plural simples vira singular. */
export function termos(texto: string): string[] {
  return [
    ...new Set(
      normalizar(texto)
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length >= 3)
        .map((t) => (t.length > 4 && t.endsWith('s') ? t.slice(0, -1) : t)),
    ),
  ];
}

/**
 * Em que passo a camada de palavra achou: a frase inteira (apelido, tag ou
 * nome), todas as palavras, ou só parte delas.
 */
export type Fase = 'frase' | 'todas' | 'parte';

export interface AchadoPalavra {
  fase?: Fase;
  produtos: ProdutoCatalogo[];
}

/**
 * Camada 1 (palavra), sem acento nem maiúscula, sobre nome, tags,
 * categorias e apelidos (data/sinonimos.json). Ordem:
 * 1. a frase inteira igual a um apelido, tag ou nome: só esses;
 * 2. senão, os produtos com TODAS as palavras;
 * 3. senão, os que têm parte das palavras (mais palavras primeiro).
 * Apelido de variação ("morango" = Cor: Bege) deixa só essa variação.
 */
export function buscarPorFases(
  produtos: ProdutoCatalogo[],
  texto: string,
  sinonimos?: Sinonimos,
): AchadoPalavra {
  const inteira = frase(texto);
  const busca = termos(texto);
  if (!inteira) return { produtos: [] };

  const fichas = produtos.map((p, ordem) => {
    const apelidosVariacao = p.variacoes.flatMap((v) =>
      sinonimos ? sinonimos.daVariacao(p, v) : [],
    );
    const apelidos = sinonimos ? sinonimos.doProduto(p) : [];
    const frases = [p.nome, ...p.tags, ...apelidos, ...apelidosVariacao].map(
      frase,
    );
    const alvo = normalizar(
      [
        p.nome,
        ...p.tags,
        ...p.categorias,
        ...apelidos,
        ...apelidosVariacao,
      ].join(' '),
    );
    return {
      p,
      ordem,
      frases,
      pontos: busca.filter((t) => alvo.includes(t)).length,
    };
  });

  const escolher = (fase: Fase, lista: typeof fichas): AchadoPalavra => ({
    fase,
    produtos: lista.map((f) => comVariacaoPedida(f.p, inteira, sinonimos)),
  });

  const porFrase = fichas.filter((f) => f.frases.includes(inteira));
  if (porFrase.length) return escolher('frase', porFrase);
  if (!busca.length) return { produtos: [] };
  const todas = fichas.filter((f) => f.pontos === busca.length);
  if (todas.length) return escolher('todas', todas);
  const parte = fichas
    .filter((f) => f.pontos > 0)
    .sort((a, b) => b.pontos - a.pontos || a.ordem - b.ordem);
  return parte.length ? escolher('parte', parte) : { produtos: [] };
}

/** Só a lista de produtos da camada de palavra (mesma ordem de buscarPorFases). */
export function buscarPorPalavra(
  produtos: ProdutoCatalogo[],
  texto: string,
  sinonimos?: Sinonimos,
): ProdutoCatalogo[] {
  return buscarPorFases(produtos, texto, sinonimos).produtos;
}

/** A busca cita o apelido de uma variação: o produto volta só com ela. */
function comVariacaoPedida(
  p: ProdutoCatalogo,
  inteira: string,
  sinonimos?: Sinonimos,
): ProdutoCatalogo {
  if (!sinonimos) return p;
  const pedidas = p.variacoes.filter((v) =>
    sinonimos
      .daVariacao(p, v)
      .some((a) => ` ${inteira} `.includes(` ${frase(a)} `)),
  );
  return pedidas.length ? { ...p, variacoes: pedidas } : p;
}

/** Texto do produto para o embedding (nome + descrição + todas as tags). */
export function textoDoProduto(p: ProdutoCatalogo): string {
  return [p.nome, p.descricao ?? '', p.tags.join(', ')]
    .map((s) => s.trim())
    .filter(Boolean)
    .join('. ');
}
