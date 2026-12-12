/**
 * Porta do catálogo. Só tipos e a classe abstrata; cada fonte (arquivo,
 * Nuvemshop...) é um adaptador em src/catalogo/adaptadores.
 */

export interface Variacao {
  id: string;
  /** Ex.: "Azul", "Azul / P". Vazio quando o produto não tem variação. */
  nome: string;
  precoCentavos: number;
  /** null = a loja não controla estoque (sempre disponível). */
  estoque: number | null;
}

export interface Produto {
  id: string;
  nome: string;
  descricao?: string;
  variacoes: Variacao[];
}

export abstract class Catalogo {
  /** Produtos que combinam com o texto, os mais relevantes primeiro. */
  abstract buscar(texto: string, limite: number): Promise<Produto[]>;
  /** Um produto pelo id (para conferir preço e estoque antes do pedido). */
  abstract obter(id: string): Promise<Produto | undefined>;
}

export function disponivel(v: Variacao): boolean {
  return v.estoque === null || v.estoque > 0;
}
