import { Embeddings } from './embeddings.js';

/**
 * Embeddings pelo Ollama do docker compose (POST /api/embed, que aceita uma
 * lista em "input" e devolve "embeddings"). O nomic-embed-text pede os
 * prefixos "search_document: " e "search_query: ".
 */
export class OllamaEmbeddings extends Embeddings {
  constructor(
    private readonly url = 'http://localhost:11434',
    readonly modelo = 'nomic-embed-text',
    private readonly fetch: typeof globalThis.fetch = globalThis.fetch,
  ) {
    super();
  }

  documentos(textos: string[]): Promise<number[][]> {
    return this.embed(
      textos.map((t) => `search_document: ${t}`),
      60_000,
    );
  }

  async consulta(texto: string): Promise<number[]> {
    const [v] = await this.embed([`search_query: ${texto}`], 5_000);
    return v;
  }

  private async embed(input: string[], timeoutMs: number): Promise<number[][]> {
    const resp = await this.fetch(`${this.url}/api/embed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: this.modelo, input }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!resp.ok) throw new Error(`Ollama respondeu ${resp.status}`);
    const { embeddings } = (await resp.json()) as { embeddings?: number[][] };
    if (!embeddings || embeddings.length !== input.length) {
      throw new Error('Ollama não devolveu os embeddings');
    }
    return embeddings;
  }
}
