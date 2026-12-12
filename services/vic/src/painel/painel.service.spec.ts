import type { NumerosPainel, PainelRepository } from './painel.repository.js';
import { paginaPainel } from './painel.html.js';
import { PainelService, porcentagem } from './painel.service.js';

const NUMEROS: NumerosPainel = {
  conversas: 12,
  funil: {
    mensagem_recebida: 10,
    opcoes_mostradas: 6,
    resumo_pedido: 3,
    link_gerado: 2,
    pago: 1,
  },
  intencoes: { compra: 7, duvida: 4, pessoa: 1 },
  passagens: { falha_ia: 1, limite_ferramentas: 1, pessoa: 2 },
  respostas: { total: 20, mediaMs: 1800, p90Ms: 3200 },
  pedidos: { pagos: 2, receitaCentavos: 9970 },
};

function montar(fila: Awaited<ReturnType<PainelRepository['fila']>> = []) {
  const repo = {
    numeros: vi.fn().mockResolvedValue(NUMEROS),
    fila: vi.fn().mockResolvedValue(fila),
    resolver: vi.fn().mockResolvedValue(true),
  };
  return {
    repo,
    service: new PainelService(repo as unknown as PainelRepository),
  };
}

describe('PainelService', () => {
  it('funil com taxa do topo, plano B, receita e ticket médio formatados', async () => {
    const { service, repo } = montar();

    const p = await service.montar(7, new Date('2026-12-12T12:00:00Z'));

    expect(repo.numeros).toHaveBeenCalledWith(7);
    expect(p.funil.map((e) => `${e.rotulo} ${e.conversas} ${e.taxa}`)).toEqual([
      'Conversaram 10 100%',
      'Viram opções 6 60%',
      'Receberam resumo 3 30%',
      'Geraram link 2 20%',
      'Pagaram 1 10%',
    ]);
    expect(p.planoB).toBe(2);
    expect(p.pedidos).toEqual({
      pagos: 2,
      receita: 'R$ 99,70',
      ticketMedio: 'R$ 49,85',
    });
  });

  it('fila com minutos de espera', async () => {
    const { service } = montar([
      {
        id: '1',
        conversaId: 'c1',
        agente: 'vic',
        motivo: 'pessoa',
        fatos: {},
        resumo: null,
        avisadoEm: new Date('2026-12-12T11:35:30Z'),
      },
    ]);
    const p = await service.montar(7, new Date('2026-12-12T12:00:00Z'));
    expect(p.fila[0].esperandoMin).toBe(24);
  });

  it('porcentagem sem base é "-"', () => {
    expect(porcentagem(0, 0)).toBe('-');
    expect(porcentagem(1, 3)).toBe('33%');
  });
});

describe('paginaPainel', () => {
  it('escapa o que vem do banco e mostra a fila', async () => {
    const { service } = montar([
      {
        id: '1',
        conversaId: 'c1',
        agente: 'vic',
        motivo: 'falha_pagamento',
        fatos: {
          intencao: 'compra',
          pedido: {
            estado: 'resumo',
            itens: ['1x <script>alert(1)</script>'],
            total: 'R$ 39,90',
          },
        },
        resumo: 'Quer pagar.\nGerar link à mão.',
        avisadoEm: new Date('2026-12-12T11:50:00Z'),
      },
    ]);

    const html = paginaPainel(
      await service.montar(7, new Date('2026-12-12T12:00:00Z')),
    );

    expect(html).not.toContain('<script>');
    expect(html).toContain('1x &lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('Quer pagar.<br>Gerar link à mão.');
    expect(html).toContain('10 min');
    expect(html).toContain('R$ 99,70');
  });
});
