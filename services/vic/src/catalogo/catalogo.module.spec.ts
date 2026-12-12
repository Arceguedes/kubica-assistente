import type { ConfigService } from '@nestjs/config';
import { ArquivoCatalogo } from './adaptadores/arquivo.catalogo.js';
import { NuvemshopCatalogo } from './adaptadores/nuvemshop.catalogo.js';
import { escolherCatalogo } from './catalogo.module.js';

function config(valores: Record<string, string>): ConfigService {
  return { get: (chave: string) => valores[chave] } as unknown as ConfigService;
}

describe('escolherCatalogo (CATALOGO_PROVEDOR)', () => {
  it('padrão é arquivo', () => {
    expect(escolherCatalogo(config({}))).toBeInstanceOf(ArquivoCatalogo);
  });

  it('nuvemshop com loja e token', () => {
    expect(
      escolherCatalogo(
        config({
          CATALOGO_PROVEDOR: 'nuvemshop',
          NUVEMSHOP_LOJA_ID: '1',
          NUVEMSHOP_TOKEN: 't',
        }),
      ),
    ).toBeInstanceOf(NuvemshopCatalogo);
  });

  it('nuvemshop sem token: erro claro na partida', () => {
    expect(() =>
      escolherCatalogo(config({ CATALOGO_PROVEDOR: 'nuvemshop' })),
    ).toThrow('NUVEMSHOP_LOJA_ID e NUVEMSHOP_TOKEN');
  });

  it('valor desconhecido: erro claro na partida', () => {
    expect(() =>
      escolherCatalogo(config({ CATALOGO_PROVEDOR: 'shopify' })),
    ).toThrow(
      'CATALOGO_PROVEDOR inválido: "shopify". Use um destes: arquivo, nuvemshop.',
    );
  });

  it('aceita os nomes NUVEMSHOP_STORE_ID e NUVEMSHOP_ACCESS_TOKEN', () => {
    expect(
      escolherCatalogo(
        config({
          CATALOGO_PROVEDOR: 'nuvemshop',
          NUVEMSHOP_STORE_ID: '1',
          NUVEMSHOP_ACCESS_TOKEN: 't',
        }),
      ),
    ).toBeInstanceOf(NuvemshopCatalogo);
  });
});
