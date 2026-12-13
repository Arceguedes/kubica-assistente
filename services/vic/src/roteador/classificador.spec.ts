import { FRASE_PASSAGEM_HEX } from '../frases.js';
import { FalsoModelo, textoSimples } from '../ia/adaptadores/falso.modelo.js';
import {
  Classificador,
  classificarPorRegra,
  lerIntencao,
  PROMPT_CLASSIFICADOR,
} from './classificador.js';
import { rotear } from './roteador.js';

describe('Classificador', () => {
  it('usa a palavra que o modelo rápido devolve', async () => {
    const modelo = new FalsoModelo([textoSimples('Compra.')]);
    const c = new Classificador(modelo);

    const r = await c.classificar(
      [{ papel: 'user', texto: 'oi' }],
      'azul',
      'compra',
    );

    expect(r).toEqual({ intencao: 'compra', origem: 'ia' });
    const pedido = modelo.pedidos[0];
    expect(pedido.sistema).toBe(PROMPT_CLASSIFICADOR);
    expect(pedido.ferramentas).toEqual([]);
    const entrada = JSON.stringify(pedido.mensagens);
    expect(entrada).toContain('Intenção anterior: compra');
    expect(entrada).toContain('Última mensagem da cliente: azul');
  });

  it('resposta fora da lista: cai na regra de palavras-chave', async () => {
    const c = new Classificador(
      new FalsoModelo([textoSimples('talvez compra')]),
    );
    expect(await c.classificar([], 'meu pedido veio com defeito')).toEqual({
      intencao: 'problema',
      origem: 'regra',
    });
  });

  it('IA falhou: cai na regra', async () => {
    const c = new Classificador(
      new FalsoModelo([
        () => {
          throw new Error('fora do ar');
        },
      ]),
    );
    expect(await c.classificar([], 'quero falar com um atendente')).toEqual({
      intencao: 'pessoa',
      origem: 'regra',
    });
  });
});

describe('lerIntencao', () => {
  it('aceita acento, maiúscula e pontuação; recusa frase', () => {
    expect(lerIntencao(' Dúvida! ')).toBe('duvida');
    expect(lerIntencao('ORÇAMENTO')).toBe('orcamento');
    expect(lerIntencao('acho que é compra')).toBeUndefined();
  });
});

describe('classificarPorRegra', () => {
  it.each([
    ['quero falar com um atendente', 'pessoa'],
    ['meu pedido não chegou', 'problema'],
    ['quero 50 chaveiros com a logo da empresa', 'orcamento'],
    ['queria um chaveiro de presente', 'compra'],
    ['qual o horário de vocês?', 'duvida'],
  ])('"%s" → %s', (mensagem, esperado) => {
    expect(classificarPorRegra(mensagem)).toBe(esperado);
  });

  it('sem pista, mantém a intenção anterior', () => {
    expect(classificarPorRegra('azul', 'compra')).toBe('compra');
  });
});

describe('rotear', () => {
  it('dúvida e compra → VIC; problema → fluxo de problema; pessoa → pessoa', () => {
    expect(rotear('duvida', ['vic'])).toEqual({
      tipo: 'agente',
      agente: 'vic',
    });
    expect(rotear('compra', ['vic'])).toEqual({
      tipo: 'agente',
      agente: 'vic',
    });
    expect(rotear('problema', ['vic'])).toEqual({ tipo: 'problema' });
    expect(rotear('pessoa', ['vic'])).toMatchObject({
      tipo: 'pessoa',
      motivo: 'pessoa',
    });
  });

  it('orçamento: HEX_ATIVA=false → FRASE_ORCAMENTO; true → HEX (ou a passagem para ela)', () => {
    expect(rotear('orcamento', ['vic'])).toEqual({ tipo: 'orcamento' });
    expect(rotear('orcamento', ['vic', 'hex'])).toEqual({ tipo: 'orcamento' });
    expect(rotear('orcamento', ['vic'], true)).toMatchObject({
      tipo: 'pessoa',
      motivo: 'orcamento',
      frase: FRASE_PASSAGEM_HEX,
    });
    expect(rotear('orcamento', ['vic', 'hex'], true)).toEqual({
      tipo: 'agente',
      agente: 'hex',
    });
  });
});
