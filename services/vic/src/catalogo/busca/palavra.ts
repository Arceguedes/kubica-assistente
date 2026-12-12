import type { ProdutoCatalogo } from '../catalogo.js';

export function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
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
 * Camada 1 (palavra): termo em nome, tags e categorias, sem acento nem
 * maiúscula. Mais termos batendo = mais relevante; empate fica na ordem da loja.
 */
export function buscarPorPalavra(
  produtos: ProdutoCatalogo[],
  texto: string,
): ProdutoCatalogo[] {
  const busca = termos(texto);
  if (!busca.length) return [];
  return produtos
    .map((p, ordem) => {
      const alvo = normalizar([p.nome, ...p.tags, ...p.categorias].join(' '));
      return { p, ordem, pontos: busca.filter((t) => alvo.includes(t)).length };
    })
    .filter((x) => x.pontos > 0)
    .sort((a, b) => b.pontos - a.pontos || a.ordem - b.ordem)
    .map((x) => x.p);
}

/** Texto do produto para o embedding (nome + descrição + tags). */
export function textoDoProduto(p: ProdutoCatalogo): string {
  return [p.nome, p.descricao ?? '', p.tags.join(', ')]
    .map((s) => s.trim())
    .filter(Boolean)
    .join('. ');
}
