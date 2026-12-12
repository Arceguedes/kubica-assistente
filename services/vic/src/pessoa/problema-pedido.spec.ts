import { FalsoModelo, textoSimples } from '../ia/adaptadores/falso.modelo.js';
import type { ModeloLinguagem } from '../ia/modelo-linguagem.js';
import {
  aguardandoNumeroPedido,
  extrairNumeroPedido,
  limparReconhecimento,
  numeroNaConversa,
  PERGUNTA_NUMERO_PEDIDO,
  PROMPT_RECONHECIMENTO,
  Reconhecimento,
  RECONHECIMENTO_PADRAO,
} from './problema-pedido.js';

describe('número do pedido', () => {
  it.each([
    ['meu pedido 1234 veio quebrado', '1234'],
    ['pedido nº 98765', '98765'],
    ['o número do pedido é 4321', '4321'],
    ['#5555', '5555'],
    ['  777 ', '777'],
    ['veio quebrada', undefined],
    ['meu zap é 85999991234', undefined],
    ['comprei 2 peças', undefined],
  ])('"%s" → %s', (texto, numero) => {
    expect(extrairNumeroPedido(texto)).toBe(numero);
  });

  it('procura na mensagem e depois nas mensagens anteriores da cliente', () => {
    const historico = [
      { papel: 'user' as const, texto: 'pedido 111 com defeito' },
      { papel: 'assistant' as const, texto: 'pedido 999 é exemplo' },
    ];
    expect(numeroNaConversa(historico, 'e agora?')).toBe('111');
    expect(numeroNaConversa(historico, '#222')).toBe('222');
  });

  it('sabe quando a última resposta do bot pediu o número', () => {
    expect(
      aguardandoNumeroPedido([
        { papel: 'user', texto: 'quebrou' },
        { papel: 'assistant', texto: `Sinto muito. ${PERGUNTA_NUMERO_PEDIDO}` },
      ]),
    ).toBe(true);
    expect(aguardandoNumeroPedido([{ papel: 'assistant', texto: 'Oi!' }])).toBe(
      false,
    );
    expect(aguardandoNumeroPedido([])).toBe(false);
  });
});

describe('Reconhecimento', () => {
  it('pede 1 frase ao modelo rápido, com a mensagem mascarada', async () => {
    const modelo = new FalsoModelo([
      textoSimples('"Sinto muito que a peça chegou quebrada"'),
    ]);

    const frase = await new Reconhecimento(modelo).frase(
      'quebrou, meu zap 85999991234',
    );

    expect(frase).toBe('Sinto muito que a peça chegou quebrada.');
    expect(modelo.pedidos[0].sistema).toBe(PROMPT_RECONHECIMENTO);
    expect(JSON.stringify(modelo.pedidos[0].mensagens)).not.toContain(
      '85999991234',
    );
  });

  it('falha, pergunta ou texto longo: frase padrão', async () => {
    const quebrado = {
      conversar: () => {
        throw new Error('fora do ar');
      },
    } as unknown as ModeloLinguagem;
    expect(await new Reconhecimento(quebrado).frase('x')).toBe(
      RECONHECIMENTO_PADRAO,
    );
    expect(limparReconhecimento('Qual o número?')).toBeUndefined();
    expect(limparReconhecimento('a'.repeat(200))).toBeUndefined();
    expect(limparReconhecimento('')).toBeUndefined();
  });
});
