import { Module, type Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ArquivoCatalogo } from './adaptadores/arquivo.catalogo.js';
import { NuvemshopCatalogo } from './adaptadores/nuvemshop.catalogo.js';
import { Catalogo } from './catalogo.js';

export const PROVEDORES_CATALOGO = ['arquivo', 'nuvemshop'] as const;

/** Escolhe o adaptador pelo CATALOGO_PROVEDOR (padrão arquivo). */
export function escolherCatalogo(config: ConfigService): Catalogo {
  const provedor = (config.get<string>('CATALOGO_PROVEDOR') || 'arquivo')
    .trim()
    .toLowerCase();
  switch (provedor) {
    case 'arquivo':
      return new ArquivoCatalogo();
    case 'nuvemshop': {
      const lojaId = config.get<string>('NUVEMSHOP_LOJA_ID');
      const token = config.get<string>('NUVEMSHOP_TOKEN');
      if (!lojaId || !token) {
        throw new Error(
          'CATALOGO_PROVEDOR=nuvemshop precisa de NUVEMSHOP_LOJA_ID e NUVEMSHOP_TOKEN no .env da raiz',
        );
      }
      return new NuvemshopCatalogo({
        lojaId,
        token,
        userAgent: config.get<string>('NUVEMSHOP_USER_AGENT') || 'Kubica VIC',
      });
    }
    default:
      throw new Error(
        `CATALOGO_PROVEDOR inválido: "${provedor}". Use um destes: ${PROVEDORES_CATALOGO.join(', ')}.`,
      );
  }
}

const catalogoProvider: Provider = {
  provide: Catalogo,
  inject: [ConfigService],
  useFactory: escolherCatalogo,
};

@Module({
  providers: [catalogoProvider],
  exports: [Catalogo],
})
export class CatalogoModule {}
