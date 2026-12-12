import type { ConfigService } from '@nestjs/config';
import { FalsoPagamento } from './adaptadores/falso.pagamento.js';
import { NuvemshopRascunhoPagamento } from './adaptadores/nuvemshop-rascunho.pagamento.js';
import { escolherPagamento } from './pagamentos.module.js';

function config(valores: Record<string, string>): ConfigService {
  return { get: (k: string) => valores[k] } as unknown as ConfigService;
}

describe('escolherPagamento (PAGAMENTO_PROVEDOR)', () => {
  it('padrão é falso (loja pausada)', () => {
    expect(escolherPagamento(config({}))).toBeInstanceOf(FalsoPagamento);
  });

  it('nuvemshop-rascunho com catálogo da Nuvemshop, loja e token', () => {
    expect(
      escolherPagamento(
        config({
          PAGAMENTO_PROVEDOR: 'nuvemshop-rascunho',
          CATALOGO_PROVEDOR: 'nuvemshop',
          NUVEMSHOP_LOJA_ID: '1',
          NUVEMSHOP_TOKEN: 't',
        }),
      ),
    ).toBeInstanceOf(NuvemshopRascunhoPagamento);
  });

  it('nuvemshop-rascunho com catálogo de arquivo: erro na partida', () => {
    expect(() =>
      escolherPagamento(
        config({
          PAGAMENTO_PROVEDOR: 'nuvemshop-rascunho',
          NUVEMSHOP_LOJA_ID: '1',
          NUVEMSHOP_TOKEN: 't',
        }),
      ),
    ).toThrow('CATALOGO_PROVEDOR=nuvemshop');
  });

  it('nuvemshop-rascunho sem token: erro na partida', () => {
    expect(() =>
      escolherPagamento(
        config({
          PAGAMENTO_PROVEDOR: 'nuvemshop-rascunho',
          CATALOGO_PROVEDOR: 'nuvemshop',
        }),
      ),
    ).toThrow('NUVEMSHOP_LOJA_ID e NUVEMSHOP_TOKEN');
  });

  it('valor desconhecido: erro na partida', () => {
    expect(() =>
      escolherPagamento(config({ PAGAMENTO_PROVEDOR: 'pix' })),
    ).toThrow('PAGAMENTO_PROVEDOR inválido: "pix"');
  });
});
