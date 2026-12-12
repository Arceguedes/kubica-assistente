/** Porta de embeddings (busca por significado). */
export abstract class Embeddings {
  /** Nome do modelo (guardado junto com o vetor). */
  abstract readonly modelo: string;
  /** Vetores de textos de produto. */
  abstract documentos(textos: string[]): Promise<number[][]>;
  /** Vetor do que a cliente procura. */
  abstract consulta(texto: string): Promise<number[]>;
}
