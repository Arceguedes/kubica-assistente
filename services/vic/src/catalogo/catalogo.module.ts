import { Module, type Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ArquivoCatalogo } from './adaptadores/arquivo.catalogo.js';
import { NuvemshopCatalogo } from './adaptadores/nuvemshop.catalogo.js';
import { configNuvemshop } from '../nuvemshop/cliente-nuvemshop.js';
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
