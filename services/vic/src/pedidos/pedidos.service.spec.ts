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
import type { DadosPedido } from './dados-pedido.js';
import { faltaParaCliente } from './dados-pedido.js';
import type { ConsultaCep } from '../cep/consulta-cep.js';
import { FalsoConsultaCep } from '../cep/adaptadores/falso.consulta-cep.js';
import { fraseFaltaDado } from '../frases.js';

function tabelaFrete(valores: Record<string, number | null>) {
  const pasta = mkdtempSync(join(tmpdir(), 'fretes-'));
  const arquivo = join(pasta, 'fretes.json');
  writeFileSync(arquivo, JSON.stringify({ freteCentavosPorUf: valores }));
  return new TabelaFrete(arquivo);
}

/** Guarda de dados em memória, igual ao DadosPedidoRepository. */
function guardaDados() {
  const mapa = new Map<string, DadosPedido>();
  return {
    obter: (id: string) => Promise.resolve(mapa.get(id) ?? {}),
    salvar: (id: string, d: DadosPedido) => {
      mapa.set(id, d);
      return Promise.resolve();
    },
  };
}

const CONVERSA = '5b0d8f0e-6c1a-4a53-9a55-2f0f4a1c9a11';

/** Os dados que a IA separou da mensagem da cliente. */
const DADOS = {
  nome: 'Ana',
  sobrenome: 'Souza',
  email: ' Ana.Souza@Gmail.com ',
  cep: '60160-230',
  rua: 'Rua das Flores',
  numero: '120',
  complemento: 'apto 302',
  bairro: 'Aldeota',
  cidade: 'Fortaleza',
  uf: 'ce',
};

async function montar(
  frete: Record<string, number | null> = { CE: 1590, SP: null },
  dados: Record<string, unknown> | null = DADOS,
  cep: ConsultaCep = new FalsoConsultaCep({}),
) {
  const repo = { criar: vi.fn().mockResolvedValue(undefined) };
  const service = new PedidosService(
    repo as unknown as PedidosRepository,
    new ArquivoCatalogo(),
    tabelaFrete(frete),
    guardaDados(),
    cep,
  );
  if (dados) await service.registrarDados(CONVERSA, dados);
  return { repo, service };
}

const BASE = { conversaId: CONVERSA, agente: 'vic' };

describe('PedidosService.preparar', () => {
  it('preço do catálogo (o promocional, se houver), frete da tabela, tudo em centavos', async () => {
    const { repo, service } = await montar();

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
    const { service } = await montar(undefined, { ...DADOS, uf: 'SP' });

    const p = await service.preparar({
      ...BASE,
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
    const { repo, service } = await montar();

    const erro = await service
      .preparar({
        ...BASE,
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
    expect(problemas).toContain('esgotado');
    expect(problemas).toContain('Só há 3');
    expect(problemas).toContain('Quantidade inválida');
    expect(problemas).toContain('não encontrado');
    expect(repo.criar).not.toHaveBeenCalled();
  });

  it('sem dados guardados e sem itens: diz o que falta para a Vic pedir numa mensagem', async () => {
    const { service } = await montar(undefined, { nome: 'Ana' });
    const erro = (await service
      .preparar({ ...BASE, itens: [] })
      .catch((e: unknown) => e)) as ErroPedido;
    expect(erro.problemas).toEqual([
      'Faltam dados da cliente: sobrenome, e-mail, CEP, rua, número, bairro, cidade, estado. Peça só isso, numa mensagem, e chame registrar_dados_pedido.',
      'Nenhum item escolhido.',
    ]);
  });

  it('a UF do frete sai do endereço e o endereço vai no pedido', async () => {
    const { service } = await montar();
    const p = await service.preparar({
      ...BASE,
      itens: [
        {
          produtoId: 'fidget-cubo',
          variacaoId: 'fidget-cubo-azul',
          quantidade: 1,
        },
      ],
    });
    expect(p).toMatchObject({
      uf: 'CE',
      retirada: false,
      freteCentavos: 1590,
      entrega: {
        cep: '60160230',
        rua: 'Rua das Flores',
        numero: '120',
        complemento: 'apto 302',
        bairro: 'Aldeota',
        cidade: 'Fortaleza',
        uf: 'CE',
      },
    });
  });

  it('retirada: sem endereço, sem frete, e o resumo diz retirada', async () => {
    const { service } = await montar(undefined, {
      nome: 'Ana Souza',
      email: 'ana@gmail.com',
      retirada: true,
    });
    const p = await service.preparar({
      ...BASE,
      itens: [
        {
          produtoId: 'fidget-cubo',
          variacaoId: 'fidget-cubo-azul',
          quantidade: 1,
        },
      ],
    });
    expect(p).toMatchObject({
      retirada: true,
      entrega: null,
      freteCentavos: 0,
      freteACombinar: false,
      totalCentavos: 3990,
    });
    expect(resumoDoPedido(p)).toContain('Retirada na loja: sem frete');
    expect(resumoDoPedido(p)).not.toContain('Entrega:');
  });
});

describe('PedidosService.registrarDados com CEP', () => {
  const VIACEP = new FalsoConsultaCep({
    '60450350': {
      rua: 'Rua Exemplo',
      bairro: 'Benfica',
      cidade: 'Fortaleza',
      uf: 'CE',
    },
  });

  it('CEP 60450350 sem número: rua, bairro, cidade e UF vêm da consulta; falta só o número', async () => {
    const { service } = await montar(undefined, null, VIACEP);
    const r = await service.registrarDados(CONVERSA, {
      nome: 'Ana',
      sobrenome: 'Souza',
      email: 'ana@gmail.com',
      cep: '60450350',
    });
    expect(r.dados).toMatchObject({
      cep: '60450350',
      rua: 'Rua Exemplo',
      bairro: 'Benfica',
      cidade: 'Fortaleza',
      uf: 'CE',
    });
    expect(r.faltando).toEqual(['numero']);
    expect(fraseFaltaDado(faltaParaCliente(r.faltando))).toBe(
      'Falta só o número, poderia me informar?',
    );
  });

  it('o que a cliente escreveu vale mais que a consulta', async () => {
    const { service } = await montar(undefined, null, VIACEP);
    const r = await service.registrarDados(CONVERSA, {
      cep: '60450350',
      rua: 'Av. da Universidade',
      numero: '10',
    });
    expect(r.dados).toMatchObject({
      rua: 'Av. da Universidade',
      bairro: 'Benfica',
    });
  });

  it('consulta falhou: pede o que falta como antes (o endereço com CEP vira itens)', async () => {
    const { service } = await montar(undefined, null);
    const r = await service.registrarDados(CONVERSA, {
      nome: 'Ana Souza',
      email: 'ana@gmail.com',
      cep: '60450350',
    });
    expect(fraseFaltaDado(faltaParaCliente(r.faltando))).toBe(
      'Falta só a rua, o número, o bairro, a cidade e o estado, poderia me informar?',
    );
  });

  it('frases de falta: nome completo, endereço com CEP, e-mail completo', () => {
    expect(
      fraseFaltaDado(
        faltaParaCliente(
          [
            'nome',
            'sobrenome',
            'cep',
            'rua',
            'numero',
            'bairro',
            'cidade',
            'uf',
          ],
          [],
        ),
      ),
    ).toBe(
      'Falta só o nome completo e o endereço com CEP, poderia me informar?',
    );
    expect(fraseFaltaDado(faltaParaCliente(['email'], ['email']))).toBe(
      'Falta só o e-mail completo, poderia me informar?',
    );
  });
});

describe('PedidosService.conferirResumo', () => {
  async function resumo() {
    const { service } = await montar();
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
    const { service } = await montar();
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
        'Entrega: Rua das Flores, 120, apto 302, Aldeota, Fortaleza/CE, CEP 60160-230',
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
