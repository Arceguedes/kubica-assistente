import {
  Inject,
  Logger,
  Module,
  type OnApplicationBootstrap,
  type Provider,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { configNuvemshop } from '../nuvemshop/cliente-nuvemshop.js';
import { ArquivoCatalogo } from './adaptadores/arquivo.catalogo.js';
import { NuvemshopCatalogo } from './adaptadores/nuvemshop.catalogo.js';
import { BuscaCatalogo } from './busca/busca-catalogo.js';
import { Sinonimos } from './busca/sinonimos.js';
import { BuscaSemantica } from './busca/busca-semantica.js';
import { Catalogo } from './catalogo.js';
import { Embeddings } from './embeddings/embeddings.js';
import { OllamaEmbeddings } from './embeddings/ollama.embeddings.js';
import {
  GuardaEmbeddings,
  ProdutoEmbeddingsRepository,
} from './embeddings/produto-embeddings.repository.js';

export const PROVEDORES_CATALOGO = ['arquivo', 'nuvemshop'] as const;

/** Escolhe o adaptador pelo CATALOGO_PROVEDOR (padrão arquivo). */
export function escolherCatalogo(config: ConfigService): Catalogo {
  const provedor = (config.get<string>('CATALOGO_PROVEDOR') || 'arquivo')
    .trim()
    .toLowerCase();
  switch (provedor) {
    case 'arquivo':
      return new ArquivoCatalogo();
    case 'nuvemshop':
      return new NuvemshopCatalogo(
        configNuvemshop(
          (k) => config.get<string>(k),
          'CATALOGO_PROVEDOR=nuvemshop',
        ),
      );
    default:
      throw new Error(
        `CATALOGO_PROVEDOR inválido: "${provedor}". Use um destes: ${PROVEDORES_CATALOGO.join(', ')}.`,
      );
  }
}

const provedores: Provider[] = [
  { provide: Catalogo, inject: [ConfigService], useFactory: escolherCatalogo },
  {
    provide: Embeddings,
    inject: [ConfigService],
    useFactory: (config: ConfigService) =>
      new OllamaEmbeddings(
        config.get<string>('OLLAMA_URL') || 'http://localhost:11434',
        config.get<string>('EMBEDDINGS_MODELO') || 'nomic-embed-text',
      ),
  },
  { provide: GuardaEmbeddings, useClass: ProdutoEmbeddingsRepository },
  {
    provide: BuscaSemantica,
    inject: [Embeddings, GuardaEmbeddings],
    useFactory: (e: Embeddings, g: GuardaEmbeddings) =>
      new BuscaSemantica(e, g),
  },
  {
    provide: BuscaCatalogo,
    inject: [Catalogo, BuscaSemantica],
    // Apelidos de data/sinonimos.json (o código lê; a IA não).
    useFactory: (c: Catalogo, s: BuscaSemantica) =>
      new BuscaCatalogo(c, s, Sinonimos.doArquivo()),
  },
];

@Module({
  providers: provedores,
  exports: [Catalogo, BuscaCatalogo],
})
export class CatalogoModule implements OnApplicationBootstrap {
  private readonly logger = new Logger('CatalogoModule');

  constructor(
    @Inject(Catalogo) private readonly catalogo: Catalogo,
    @Inject(BuscaSemantica) private readonly semantica: BuscaSemantica,
  ) {}

  /** Calcula os embeddings que faltam na partida, sem segurar a subida. */
  onApplicationBootstrap(): void {
    void this.catalogo
      .listar()
      .then((p) => this.semantica.indexar(this.catalogo.fonte, p))
      .then((n) => this.logger.log(`embeddings atualizados: ${n} produto(s)`))
      .catch((err: unknown) =>
        this.logger.warn(
          `embeddings não atualizados na partida (${err instanceof Error ? err.message : 'erro'}); a busca por palavra segue`,
        ),
      );
  }
}
