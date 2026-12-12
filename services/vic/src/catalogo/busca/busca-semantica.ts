import { createHash } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { ProdutoCatalogo } from '../catalogo.js';
import type { Embeddings } from '../embeddings/embeddings.js';
import type {
  GuardaEmbeddings,
  Semelhante,
} from '../embeddings/produto-embeddings.repository.js';
import { textoDoProduto } from './palavra.js';

/** Similaridade de cosseno mínima para entrar no resultado. */
export const LIMIAR_PADRAO = 0.6;
/** Depois de uma falha (Ollama fora do ar), fica só a palavra por este tempo. */
export const PAUSA_APOS_FALHA_MS = 60_000;

/**
 * Camada 2 (significado): embeddings no pgvector. Qualquer falha devolve
 * lista vazia (a busca fica só com a palavra), sem erro para a cliente.
 */
export class BuscaSemantica {
  private readonly logger = new Logger('BuscaSemantica');
  private pausadaAte = 0;

  constructor(
    private readonly embeddings: Embeddings,
    private readonly guarda: GuardaEmbeddings,
    readonly limiar = LIMIAR_PADRAO,
    private readonly agora: () => number = Date.now,
  ) {}

  async buscar(
    fonte: string,
    produtos: ProdutoCatalogo[],
    texto: string,
    limite: number,
  ): Promise<Semelhante[]> {
    if (this.agora() < this.pausadaAte || !produtos.length) return [];
    try {
      await this.indexar(fonte, produtos);
      const vetor = await this.embeddings.consulta(texto);
      const achados = await this.guarda.semelhantes(
        fonte,
        this.embeddings.modelo,
        vetor,
        produtos.map((p) => p.id),
        limite,
      );
      this.logger.log(
        `significado "${texto}": ${achados.map((a) => `${a.produtoId}=${a.similaridade.toFixed(3)}`).join(' ') || 'nada'}`,
      );
      return achados.filter((a) => a.similaridade >= this.limiar);
    } catch (err) {
      this.pausadaAte = this.agora() + PAUSA_APOS_FALHA_MS;
      this.logger.warn(
        `busca por significado indisponível (${err instanceof Error ? err.message : 'erro'}); só palavra por ${PAUSA_APOS_FALHA_MS / 1000}s`,
      );
      return [];
    }
  }

  /** Calcula o embedding só de produto novo ou que mudou (hash do texto). */
  async indexar(fonte: string, produtos: ProdutoCatalogo[]): Promise<number> {
    const modelo = this.embeddings.modelo;
    const salvos = await this.guarda.hashes(fonte, modelo);
    const pendentes = produtos
      .map((p) => {
        const texto = textoDoProduto(p);
        return {
          p,
          texto,
          hash: createHash('sha256').update(texto).digest('hex'),
        };
      })
      .filter((x) => salvos.get(x.p.id) !== x.hash);
    if (!pendentes.length) return 0;
    const vetores = await this.embeddings.documentos(
      pendentes.map((x) => x.texto),
    );
    await this.guarda.salvar(
      fonte,
      modelo,
      pendentes.map((x, i) => ({
        produtoId: x.p.id,
        hash: x.hash,
        vetor: vetores[i],
      })),
    );
    return pendentes.length;
  }
}
