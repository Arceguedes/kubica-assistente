import { FalsoModelo, textoSimples } from '../ia/adaptadores/falso.modelo.js';
import type { ModeloLinguagem } from '../ia/modelo-linguagem.js';
import {
  limparResumo,
  MAX_LINHA,
  PROMPT_RESUMO,
  ResumoPassagem,
} from './resumo-passagem.js';

describe('ResumoPassagem', () => {
  it('manda fatos e conversa mascarados ao modelo rápido e devolve 2 linhas', async () => {
    const modelo = new FalsoModelo([
      textoSimples(
        '- Quer 2 chaveiros e o link falhou.\n- Gerar o link à mão.\n- Linha a mais.',
      ),
    ]);

    const r = await new ResumoPassagem(modelo).resumir(
      [
        {
          papel: 'user',
          texto: 'meu zap é 85 99999-1234 e email ana@gmail.com',
        },
        { papel: 'assistant', texto: 'Anotado.' },
      ],
      { motivo: 'falha_pagamento' },
    );

    expect(r).toBe('Quer 2 chaveiros e o link falhou.\nGerar o link à mão.');
    const pedido = modelo.pedidos[0];
    expect(pedido.sistema).toBe(PROMPT_RESUMO);
    expect(pedido.ferramentas).toEqual([]);
    const entrada = JSON.stringify(pedido.mensagens);
    expect(entrada).toContain('falha_pagamento');
    expect(entrada).toContain('Cliente: meu zap');
    expect(entrada).not.toMatch(/99999-1234|ana@gmail\.com/);
  });

  it('IA falhou: undefined (o painel fica com os fatos)', async () => {
    const modelo = {
      conversar: () => {
        throw new Error('fora do ar');
      },
    } as unknown as ModeloLinguagem;
    expect(await new ResumoPassagem(modelo).resumir([], {})).toBeUndefined();
  });
});

describe('limparResumo', () => {
  it('vazio → undefined', () => {
    expect(limparResumo('  \n ')).toBeUndefined();
  });

  it('tira numeração, corta linha longa e mascara contato', () => {
    const r = limparResumo(`1. ${'a'.repeat(300)}\n2) ligar 85999991234`)!;
    const [l1, l2] = r.split('\n');
    expect(l1).toHaveLength(MAX_LINHA);
    expect(l1.endsWith('…')).toBe(true);
    expect(l2).toBe('ligar 8599*****34');
  });
});
