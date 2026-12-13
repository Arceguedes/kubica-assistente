/**
 * Porta do catálogo. Só tipos e a classe abstrata; cada fonte (arquivo,
 * Nuvemshop...) é um adaptador em src/catalogo/adaptadores. A busca é a
 * mesma para todos (src/catalogo/busca).
 */

export interface Variacao {
  id: string;
  /** Ex.: "Azul", "Azul / P". Vazio quando o produto não tem variação. */
  nome: string;
  /** Preço de venda (o promocional, se houver). */
  precoCentavos: number;
  /** Preço cheio, só quando há promoção ("de R$ 39,90 por R$ 29,90"). */
  precoOriginalCentavos?: number;
  /** null = sem limite (vende sempre); 0 = esgotado (não oferece). */
  estoque: number | null;
}

export interface Produto {
  id: string;
  nome: string;
  descricao?: string;
  /** 1ª foto do produto (URL https pública). */
  foto?: string;
  /** Página do produto na loja. */
  link?: string;
  variacoes: Variacao[];
}

/** Produto com o que a busca usa (não vai para o modelo). */
export interface ProdutoCatalogo extends Produto {
  tags: string[];
  categorias: string[];
}

export abstract class Catalogo {
  /** Nome do adaptador (chave dos embeddings). */
  abstract readonly fonte: string;
  /** Todos os produtos publicados. */
  abstract listar(): Promise<ProdutoCatalogo[]>;
  /** Um produto pelo id, atualizado (para conferir preço e estoque do pedido). */
  abstract obter(id: string): Promise<Produto | undefined>;
}

export function disponivel(v: Variacao): boolean {
  return v.estoque === null || v.estoque > 0;
}

/** Tira o que só a busca usa. */
export function paraProduto(p: ProdutoCatalogo): Produto {
  const { tags: _t, categorias: _c, ...produto } = p;
  return produto;
}
