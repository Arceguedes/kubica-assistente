import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ArquivoCatalogo } from '../catalogo/adaptadores/arquivo.catalogo.js';
import { TabelaFrete } from './frete.js';
import type { PedidosRepository } from './pedidos.repository.js';
import {
  ErroPedido,
  PedidosService,
  VALIDADE_RESUMO_MS,
} from './pedidos.service.js';
import { resumoDoPedido } from './resumo.js';
import { validarEmail } from './contato.js';

function tabelaFrete(valores: Record<string, number | null>) {
  const pasta = mkdtempSync(join(tmpdir(), 'fretes-'));
  const arquivo = join(pasta, 'fretes.json');
  writeFileSync(arquivo, JSON.stringify({ freteCentavosPorUf: valores }));
  return new TabelaFrete(arquivo);
}

function montar(frete: Record<string, number | null> = { CE: 1590, SP: null }) {
  const repo = { criar: vi.fn().mockResolvedValue(undefined) };
  const service = new PedidosService(
    repo as unknown as PedidosRepository,
    new ArquivoCatalogo(),
    tabelaFrete(frete),
  );
  return { repo, service };
}

const BASE = {
  conversaId: '5b0d8f0e-6c1a-4a53-9a55-2f0f4a1c9a11',
  agente: 'vic',
  nome: 'Ana',
  sobrenome: 'Souza',
  email: ' Ana.Souza@Gmail.com ',
  uf: 'ce',
};

describe('PedidosService.preparar', () => {
  it('preço do catálogo (o promocional, se houver), frete da tabela, tudo em centavos', async () => {
    const { repo, service } = montar();

    const p = await service.preparar({
      ...BASE,
      itens: [
        {
          produtoId: 'chaveiro-pikachu',
          variacaoId: 'chaveiro-pikachu-amarelo',
          quantidade: 2,
        },
        {
          produtoId: 'fidget-cubo',
          variacaoId: 'fidget-cubo-azul',
          quantidade: 1,
        },
      ],
    });

    expect(p).toMatchObject({
      estado: 'resumo',
      uf: 'CE',
      contato: {
        nome: 'Ana',
        sobrenome: 'Souza',
        email: 'ana.souza@gmail.com',
      },
      subtotalCentavos: 1990 * 2 + 3990,
      freteCentavos: 1590,
      freteACombinar: false,
      totalCentavos: 1990 * 2 + 3990 + 1590,
    });
    expect(repo.criar).toHaveBeenCalledWith(p);
  });

  it('UF sem valor na tabela: frete a combinar, cost 0, total sem frete', async () => {
    const { service } = montar();

    const p = await service.preparar({
      ...BASE,
      uf: 'SP',
      itens: [
        {
          produtoId: 'fidget-cubo',
          variacaoId: 'fidget-cubo-azul',
          quantidade: 1,
        },
      ],
    });

    expect(p).toMatchObject({
      freteCentavos: 0,
      freteACombinar: true,
      totalCentavos: 3990,
    });
    expect(resumoDoPedido(p)).toContain('Frete para SP: a combinar');
  });

  it('junta todos os problemas: e-mail inválido, esgotado, estoque, quantidade', async () => {
    const { repo, service } = montar();

    const erro = await service
      .preparar({
        ...BASE,
        email: 'ana@',
        itens: [
          {
            produtoId: 'fidget-cubo',
            variacaoId: 'fidget-cubo-preto',
            quantidade: 1,
          },
          {
            produtoId: 'chaveiro-pokebola',
            variacaoId: 'chaveiro-pokebola-azul',
            quantidade: 4,
          },
          {
            produtoId: 'fidget-cubo',
            variacaoId: 'fidget-cubo-azul',
            quantidade: 0,
          },
          { produtoId: 'inventado', variacaoId: 'x', quantidade: 1 },
        ],
      })
      .catch((e: unknown) => e);

    expect(erro).toBeInstanceOf(ErroPedido);
    const problemas = (erro as ErroPedido).problemas.join(' | ');
    expect(problemas).toContain('e-mail');
    expect(problemas).toContain('esgotado');
    expect(problemas).toContain('Só há 3');
    expect(problemas).toContain('Quantidade inválida');
    expect(problemas).toContain('não encontrado');
    expect(repo.criar).not.toHaveBeenCalled();
  });

  it('sem nome, sobrenome, UF e itens: pede o que falta', async () => {
    const { service } = montar();
    const erro = (await service
      .preparar({
        ...BASE,
        nome: '',
        sobrenome: undefined,
        uf: 'XX',
        itens: [],
      })
      .catch((e: unknown) => e)) as ErroPedido;
    expect(erro.problemas).toEqual([
      'Falta o nome da cliente.',
      'Falta o sobrenome da cliente: pergunte só o sobrenome e chame de novo com o nome completo.',
      'Falta o estado (UF) de entrega.',
      'Nenhum item escolhido.',
    ]);
  });
});

describe('PedidosService.conferirResumo', () => {
  async function resumo() {
    const { service } = montar();
    const pedido = await service.preparar({
      ...BASE,
      itens: [
        {
          produtoId: 'chaveiro-pikachu',
          variacaoId: 'chaveiro-pikachu-amarelo',
          quantidade: 1,
        },
      ],
    });
    return { service, pedido: { ...pedido, criadoEm: new Date(0) } };
  }

  it('dentro de 24 h e com o mesmo preço: ok (9 h depois ainda vale)', async () => {
    const { service, pedido } = await resumo();
    expect(await service.conferirResumo(pedido, 9 * 3_600_000)).toBe('ok');
  });

  it('depois de 24 h: vencido', async () => {
    const { service, pedido } = await resumo();
    expect(await service.conferirResumo(pedido, VALIDADE_RESUMO_MS + 1)).toBe(
      'vencido',
    );
  });

  it('preço, variação ou estoque diferente do catálogo: mudou', async () => {
    const { service, pedido } = await resumo();
    const item = pedido.itens[0];
    for (const mudado of [
      { ...item, precoUnitCentavos: item.precoUnitCentavos - 1 },
      { ...item, refVariacao: 'nao-existe' },
      { ...item, quantidade: 999 },
    ]) {
      expect(
        await service.conferirResumo({ ...pedido, itens: [mudado] }, 1000),
      ).toBe('mudou');
    }
  });
});

describe('resumoDoPedido', () => {
  it('itens, subtotal, frete, total e contato, com valores do código', async () => {
    const { service } = montar();
    const p = await service.preparar({
      ...BASE,
      itens: [
        {
          produtoId: 'chaveiro-pikachu',
          variacaoId: 'chaveiro-pikachu-amarelo',
          quantidade: 2,
        },
      ],
    });

    expect(resumoDoPedido(p)).toBe(
      [
        '*Resumo do pedido*',
        '1. 2x Chaveiro Pikachu (Amarelo): R$ 39,80 (R$ 19,90 cada)',
        'Subtotal: R$ 39,80',
        'Frete para CE: R$ 15,90',
        '*Total: R$ 55,70*',
        'Em nome de: Ana Souza (ana.souza@gmail.com)',
      ].join('\n'),
    );
  });
});

describe('validarEmail', () => {
  it.each([
    ['ana@gmail.com', 'ana@gmail.com'],
    [' ANA.S+loja@kubica.com.br ', 'ana.s+loja@kubica.com.br'],
    ['ana@gmail', undefined],
    ['ana gmail.com', undefined],
    ['@gmail.com', undefined],
    [42, undefined],
  ])('%s → %s', (entrada, saida) => {
    expect(validarEmail(entrada)).toBe(saida);
  });
});
