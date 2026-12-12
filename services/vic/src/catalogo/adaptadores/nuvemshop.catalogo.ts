import { Catalogo, type Produto, type Variacao } from '../catalogo.js';
import { paraCentavos } from '../dinheiro.js';

/**
 * Catálogo da Nuvemshop (API 2025-03).
 * Conferido em https://tiendanube.github.io/api-documentation/ (intro,
 * authentication, product, product-variant): cabeçalhos Authorization: Bearer
 * e User-Agent obrigatórios; GET /products?q= busca em nome, tags e SKU;
 * name e values vêm por idioma; price é texto; stock null com
 * stock_management false = estoque infinito; price null = só contato.
 */
export const NUVEMSHOP_API = 'https://api.nuvemshop.com.br/2025-03';

export interface ConfigNuvemshop {
  lojaId: string;
  token: string;
  userAgent: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

type Idiomas = Record<string, string> | string | null | undefined;

interface VarianteNs {
  id: number;
  price: string | null;
  promotional_price: string | null;
  stock: number | null;
  stock_management?: boolean;
  values?: Idiomas[];
}

interface ProdutoNs {
  id: number;
  name: Idiomas;
  description?: Idiomas;
  published?: boolean;
  visibility?: string;
  variants?: VarianteNs[];
}

export class NuvemshopCatalogo extends Catalogo {
  private readonly fetch: typeof fetch;

  constructor(private readonly config: ConfigNuvemshop) {
    super();
    this.fetch = config.fetch ?? fetch;
  }

  async buscar(texto: string, limite: number): Promise<Produto[]> {
    const params = new URLSearchParams({ q: texto, per_page: '30' });
    const lista = await this.get<ProdutoNs[]>(`/products?${params}`);
    return lista
      .filter(visivel)
      .map(paraProduto)
      .filter((p) => p.variacoes.length > 0)
      .slice(0, limite);
  }

  async obter(id: string): Promise<Produto | undefined> {
    if (!/^\d+$/.test(id)) return undefined;
    try {
      const p = await this.get<ProdutoNs>(`/products/${id}`);
      return visivel(p) ? paraProduto(p) : undefined;
    } catch (err) {
      if (err instanceof ErroNuvemshop && err.status === 404) return undefined;
      throw err;
    }
  }

  private async get<T>(caminho: string): Promise<T> {
    const resp = await this.fetch(
      `${NUVEMSHOP_API}/${this.config.lojaId}${caminho}`,
      {
        headers: {
          Authorization: `Bearer ${this.config.token}`,
          'User-Agent': this.config.userAgent,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(this.config.timeoutMs ?? 10_000),
      },
    );
    if (!resp.ok) {
      // Nunca põe o token na mensagem.
      throw new ErroNuvemshop(
        resp.status,
        `Nuvemshop respondeu ${resp.status} em ${caminho.split('?')[0]}`,
      );
    }
    return (await resp.json()) as T;
  }
}

export class ErroNuvemshop extends Error {
  constructor(
    readonly status: number,
    mensagem: string,
  ) {
    super(mensagem);
    this.name = 'ErroNuvemshop';
  }
}

function texto(valor: Idiomas): string {
  if (!valor) return '';
  if (typeof valor === 'string') return valor;
  return valor.pt ?? valor.es ?? valor.en ?? Object.values(valor)[0] ?? '';
}

function visivel(p: ProdutoNs): boolean {
  if (p.published === false) return false;
  return p.visibility === undefined || p.visibility === 'visible';
}

function paraProduto(p: ProdutoNs): Produto {
  return {
    id: String(p.id),
    nome: texto(p.name),
    variacoes: (p.variants ?? [])
      .filter((v) => v.price !== null) // price null: a loja só atende por contato
      .map(paraVariacao),
  };
}

function paraVariacao(v: VarianteNs): Variacao {
  const preco = paraCentavos(v.price as string);
  const promo = v.promotional_price
    ? paraCentavos(v.promotional_price)
    : undefined;
  return {
    id: String(v.id),
    nome: (v.values ?? []).map(texto).filter(Boolean).join(' / '),
    precoCentavos:
      promo !== undefined && promo > 0 && promo < preco ? promo : preco,
    estoque: v.stock_management === false ? null : (v.stock ?? null),
  };
}
