/** Dinheiro sempre em centavos inteiros; texto só na hora de mostrar. */

/** 3990 → "R$ 39,90"; 123450 → "R$ 1.234,50". */
export function formatarReais(centavos: number): string {
  if (!Number.isInteger(centavos)) {
    throw new Error(`Valor em centavos não inteiro: ${centavos}`);
  }
  const negativo = centavos < 0;
  const abs = Math.abs(centavos);
  const reais = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const resto = (abs % 100).toString().padStart(2, '0');
  return `${negativo ? '-' : ''}R$ ${reais},${resto}`;
}

/**
 * Texto decimal com ponto ("25.00", "25.5", "25") → centavos, sem float.
 * Qualquer outro formato é erro.
 */
export function paraCentavos(texto: string | number): number {
  const s = String(texto).trim();
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) throw new Error(`Preço em formato inesperado: "${s}"`);
  return Number(m[1]) * 100 + Number((m[2] ?? '0').padEnd(2, '0'));
}
