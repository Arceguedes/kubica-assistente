/**
 * Nome da variação em linguagem natural, para a cliente:
 * "Cor: Preto" → "cor Preto"; "Cor: Azul / Tamanho: P" → "cor Azul, tamanho P";
 * sem atributo ("Azul") fica como está. A Vic usa "na cor Preto".
 */
export function variacaoNatural(nome: string): string {
  return nome
    .split(' / ')
    .map((parte) => {
      const m = /^\s*([^:]+):\s*(.+)$/.exec(parte);
      return m ? `${m[1].trim().toLowerCase()} ${m[2].trim()}` : parte.trim();
    })
    .filter(Boolean)
    .join(', ');
}
