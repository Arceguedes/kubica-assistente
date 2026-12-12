/**
 * Cliente HTTP da Nuvemshop (API 2025-03), usado pelos adaptadores de catálogo
 * e de pagamento. Conferido em https://tiendanube.github.io/api-documentation/
 * (intro e authentication): só HTTPS, Authorization: Bearer <token> e
 * User-Agent obrigatório (sem ele, 400); limite de 40 requisições com 2/s
 * (429 quando passa).
 */
export const NUVEMSHOP_API = 'https://api.nuvemshop.com.br/2025-03';

export interface ConfigNuvemshop {
  lojaId: string;
  token: string;
  userAgent: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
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

export class ClienteNuvemshop {
  private readonly fetch: typeof fetch;

  constructor(private readonly config: ConfigNuvemshop) {
    this.fetch = config.fetch ?? fetch;
  }

  get<T>(caminho: string): Promise<T> {
    return this.pedir<T>('GET', caminho);
  }

  post<T>(caminho: string, corpo?: unknown): Promise<T> {
    return this.pedir<T>('POST', caminho, corpo);
  }

  private async pedir<T>(
    metodo: 'GET' | 'POST',
    caminho: string,
    corpo?: unknown,
  ): Promise<T> {
    const resp = await this.fetch(
      `${NUVEMSHOP_API}/${this.config.lojaId}${caminho}`,
      {
        method: metodo,
        headers: {
          Authorization: `Bearer ${this.config.token}`,
          'User-Agent': this.config.userAgent,
          'Content-Type': 'application/json',
        },
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
        signal: AbortSignal.timeout(this.config.timeoutMs ?? 10_000),
      },
    );
    if (!resp.ok) {
      // Nunca põe o token nem o corpo (dados pessoais) na mensagem.
      throw new ErroNuvemshop(
        resp.status,
        `Nuvemshop respondeu ${resp.status} em ${metodo} ${caminho.split('?')[0]}`,
      );
    }
    return (await resp.json()) as T;
  }
}

/** Lê a configuração das variáveis de ambiente; sem loja ou token = erro na partida. */
export function configNuvemshop(
  get: (chave: string) => string | undefined,
  quem: string,
): ConfigNuvemshop {
  // Aceita também os nomes do app da Nuvemshop (store_id e access_token).
  const lojaId = get('NUVEMSHOP_LOJA_ID') || get('NUVEMSHOP_STORE_ID');
  const token = get('NUVEMSHOP_TOKEN') || get('NUVEMSHOP_ACCESS_TOKEN');
  if (!lojaId || !token) {
    throw new Error(
      `${quem} precisa de NUVEMSHOP_LOJA_ID e NUVEMSHOP_TOKEN (veja o .env.example)`,
    );
  }
  return {
    lojaId,
    token,
    userAgent: get('NUVEMSHOP_USER_AGENT') || 'Kubica VIC',
  };
}
