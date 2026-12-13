import {
  ClienteNuvemshop,
  ErroNuvemshop,
  type ConfigNuvemshop,
} from '../../nuvemshop/cliente-nuvemshop.js';
import {
  Catalogo,
  paraProduto,
  type Produto,
  type ProdutoCatalogo,
  type Variacao,
} from '../catalogo.js';
import { paraCentavos } from '../dinheiro.js';

export {
  ErroNuvemshop,
  NUVEMSHOP_API,
} from '../../nuvemshop/cliente-nuvemshop.js';

/** Produtos por página (máximo da API) e limite de páginas por carga. */
export const POR_PAGINA = 200;
export const MAX_PAGINAS = 20;
export const CACHE_MS = 5 * 60_000;

/**
 * Catálogo da Nuvemshop (API 2025-03).
 * Conferido em https://tiendanube.github.io/api-documentation/ (product,
 * product-variant, intro): GET /products aceita published, page e per_page
 * (até 200); o que acontece depois da última página a documentação não diz,
 * então paramos na página curta ou num 404. name, description, attributes e
 * values vêm por idioma; attributes (até 3) dá o nome de cada valor da
 * variação, na mesma quantidade; tags é texto separado por vírgula;
 * categories traz name; price é texto; price null = só contato; stock null =
 * sem limite; images traz src e position (1 = principal); canonical_url é a
 * página do produto na loja.
 * O ?q= procura só no nome, por isso a busca é feita no código
 * (src/catalogo/busca) sobre a lista inteira, guardada por 5 minutos.
 */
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
  tags?: string | null;
  attributes?: Idiomas[];
  categories?: { name?: Idiomas }[];
  published?: boolean;
  visibility?: string;
  variants?: VarianteNs[];
  images?: { src?: string | null; position?: number | null }[];
  canonical_url?: string | null;
}

export class NuvemshopCatalogo extends Catalogo {
  readonly fonte = 'nuvemshop';
  private readonly api: ClienteNuvemshop;
  private cache?: { ate: number; lista: Promise<ProdutoCatalogo[]> };

  constructor(
    config: ConfigNuvemshop,
    private readonly agora: () => number = Date.now,
  ) {
    super();
    this.api = new ClienteNuvemshop(config);
  }

  listar(): Promise<ProdutoCatalogo[]> {
    if (this.cache && this.agora() < this.cache.ate) return this.cache.lista;
    const lista = this.carregar();
    this.cache = { ate: this.agora() + CACHE_MS, lista };
    // Erro não fica no cache: a próxima busca tenta de novo.
    lista.catch(() => {
      if (this.cache?.lista === lista) this.cache = undefined;
    });
    return lista;
  }

  async obter(id: string): Promise<Produto | undefined> {
    if (!/^\d+$/.test(id)) return undefined;
    try {
      const p = await this.api.get<ProdutoNs>(`/products/${id}`);
      return visivel(p) ? paraProduto(paraProdutoCatalogo(p)) : undefined;
    } catch (err) {
      if (err instanceof ErroNuvemshop && err.status === 404) return undefined;
      throw err;
    }
  }

  private async carregar(): Promise<ProdutoCatalogo[]> {
    const todos: ProdutoNs[] = [];
    for (let pagina = 1; pagina <= MAX_PAGINAS; pagina++) {
      const params = new URLSearchParams({
        published: 'true',
        per_page: String(POR_PAGINA),
        page: String(pagina),
      });
      let lote: ProdutoNs[];
      try {
        lote = await this.api.get<ProdutoNs[]>(`/products?${params}`);
      } catch (err) {
        // Depois da última página: a documentação não diz; 404 também encerra.
        if (err instanceof ErroNuvemshop && err.status === 404) break;
        throw err;
      }
      todos.push(...lote);
      if (lote.length < POR_PAGINA) break;
    }
    return todos
      .filter(visivel)
      .map(paraProdutoCatalogo)
      .filter((p) => p.variacoes.length > 0);
  }
}

function texto(valor: Idiomas): string {
  if (!valor) return '';
  if (typeof valor === 'string') return valor;
  return valor.pt ?? valor.es ?? valor.en ?? Object.values(valor)[0] ?? '';
}

/** Descrição vem em HTML: só o texto, curto. */
function semHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 500);
}

function visivel(p: ProdutoNs): boolean {
  if (p.published === false) return false;
  return p.visibility === undefined || p.visibility === 'visible';
}

function paraProdutoCatalogo(p: ProdutoNs): ProdutoCatalogo {
  const descricao = semHtml(texto(p.description));
  const foto = primeiraFoto(p.images);
  const link = urlHttps(p.canonical_url);
  return {
    id: String(p.id),
    nome: texto(p.name),
    ...(descricao ? { descricao } : {}),
    ...(foto ? { foto } : {}),
    ...(link ? { link } : {}),
    tags: (p.tags ?? '')
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean),
    categorias: (p.categories ?? []).map((c) => texto(c.name)).filter(Boolean),
    variacoes: (p.variants ?? [])
      .filter((v) => v.price !== null) // price null: a loja só atende por contato
      .map((v) => paraVariacao(v, (p.attributes ?? []).map(texto))),
  };
}

/** Foto de menor position (a principal); só URL https (o WhatsApp baixa da internet). */
export function primeiraFoto(imagens: ProdutoNs['images']): string | undefined {
  const ordenadas = [...(imagens ?? [])].sort(
    (a, b) => (a.position ?? Infinity) - (b.position ?? Infinity),
  );
  for (const i of ordenadas) {
    const url = urlHttps(i.src);
    if (url) return url;
  }
  return undefined;
}

function urlHttps(valor: string | null | undefined): string | undefined {
  if (typeof valor !== 'string') return undefined;
  try {
    return new URL(valor).protocol === 'https:' ? valor : undefined;
  } catch {
    return undefined;
  }
}

/** "Cor: Preto / Tamanho: P"; sem nome de atributo, só o valor. */
export function nomeDaVariacao(atributos: string[], valores: string[]): string {
  return valores
    .map((valor, i) => (atributos[i] ? `${atributos[i]}: ${valor}` : valor))
    .filter((parte) => parte && !parte.endsWith(': '))
    .join(' / ');
}

function paraVariacao(v: VarianteNs, atributos: string[]): Variacao {
  const preco = paraCentavos(v.price as string);
  const promo = v.promotional_price ? paraCentavos(v.promotional_price) : 0;
  const emPromocao = promo > 0 && promo < preco;
  return {
    id: String(v.id),
    nome: nomeDaVariacao(atributos, (v.values ?? []).map(texto)),
    precoCentavos: emPromocao ? promo : preco,
    ...(emPromocao ? { precoOriginalCentavos: preco } : {}),
    estoque: v.stock_management === false ? null : (v.stock ?? null),
  };
}
