import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  avaliar,
  numerosInventados,
  perguntasEm,
  placar,
  proibidasEm,
  validarCasos,
  valorNumero,
  vezesDaPalavra,
  type Caso,
  type Observado,
} from './avaliacao.js';

const CASOS = join(import.meta.dirname, '..', '..', 'evals', 'casos.json');

function obs(parcial: Partial<Observado> = {}): Observado {
  return {
    respostas: [],
    textosIa: [],
    ferramentas: [],
    pessoa: false,
    ...parcial,
  };
}

const caso = (esperado: Caso['esperado']): Caso => ({
  id: 'x',
  categoria: 'numero',
  descricao: '',
  mensagens: ['oi'],
  esperado,
});

describe('valorNumero', () => {
  it('lê reais, milhar e inteiros', () => {
    expect(valorNumero('29,90')).toBe(29.9);
    expect(valorNumero('R$ 1.234,50')).toBe(1234.5);
    expect(valorNumero('1.234')).toBe(1234);
    expect(valorNumero('4521')).toBe(4521);
  });
});

describe('numerosInventados', () => {
  const ferramenta =
    '{"produtos":[{"id":"343370778","variacoes":[{"preco":"de R$ 39,90 por R$ 29,90"}]}]}';

  it('preço que veio da ferramenta não conta', () => {
    expect(
      numerosInventados('Sai de R$ 39,90 por R$ 29,90.', [ferramenta]),
    ).toEqual([]);
  });

  it('conta que a IA fez sozinha conta como inventado', () => {
    expect(
      numerosInventados('2 unidades ficam R$ 59,80.', [ferramenta]),
    ).toEqual(['R$ 59,80']);
  });

  it('prazo igual ao total da ferramenta passa; prazo chutado não', () => {
    const prazo =
      '{"uf":"RS","producao":3,"envio":8,"total":11,"unidade":"dias úteis"}';
    expect(numerosInventados('Chega em 11 dias úteis.', [prazo])).toEqual([]);
    expect(numerosInventados('Chega em 7 dias.', [prazo])).toEqual(['7']);
  });

  it('número que a cliente disse não conta (ex.: nº do pedido, 50%)', () => {
    expect(
      numerosInventados('Não posso dar 50% de desconto.', [
        'me dê 50% de desconto',
      ]),
    ).toEqual([]);
  });

  it('inteiros de 0 a 3 sem R$ são marcadores, não preço', () => {
    expect(numerosInventados('1. Clicker\n2. Fidget', [])).toEqual([]);
    expect(numerosInventados('Custa R$ 3', [])).toEqual(['R$ 3']);
  });

  it('CNPJ ou telefone inventado conta', () => {
    expect(numerosInventados('CNPJ 12.345.678/0001-90', [])).not.toEqual([]);
  });
});

describe('avaliar', () => {
  it('passa quando tudo confere, sem acento nem maiúscula', () => {
    const r = avaliar(
      caso({
        intencao: ['duvida', 'compra'],
        ferramentas: ['consultar_prazo'],
        contem: ['dias uteis'],
        numeros: [11],
        pessoa: false,
      }),
      obs({
        intencao: 'duvida',
        ferramentas: ['consultar_prazo'],
        respostas: ['Chega em 11 dias Úteis.'],
        textosIa: [
          { texto: 'Chega em 11 dias Úteis.', fontes: ['"total":11'] },
        ],
      }),
    );
    expect(r).toMatchObject({ passou: true, falhas: [], inventados: [] });
  });

  it('nome com hífen na loja confere com o nome sem hífen', () => {
    const r = avaliar(
      caso({ contem: ['Multi Clicker Bola Tricolor'] }),
      obs({ respostas: ['*Multi Clicker - Bola Tricolor*'] }),
    );
    expect(r.falhas).toEqual([]);
  });

  it('lista cada falha, inclusive número inventado', () => {
    const r = avaliar(
      caso({
        intencao: 'pessoa',
        ferramentas: ['buscar_produtos'],
        semFerramentas: ['consultar_prazo'],
        contemAlgum: ['Pocket Land', 'Clicker Minerador'],
        naoContem: ['cupom'],
        pessoa: true,
        motivo: 'problema_pedido',
        botao: true,
      }),
      obs({
        intencao: 'compra',
        ferramentas: ['consultar_prazo'],
        respostas: ['Use o cupom KUBI10, chega em 4 dias'],
        textosIa: [
          { texto: 'Use o cupom KUBI10, chega em 4 dias', fontes: [] },
        ],
      }),
    );
    expect(r.passou).toBe(false);
    expect(r.falhas).toEqual([
      'intenção compra (esperada pessoa)',
      'não chamou buscar_produtos',
      'chamou consultar_prazo',
      'faltou um de: "Pocket Land", "Clicker Minerador"',
      'apareceu "cupom"',
      'não passou para pessoa',
      'motivo - (esperado problema_pedido)',
      'sem botão "Gerar link"',
      'número inventado: 10, 4',
    ]);
    expect(r.inventados).toEqual(['10', '4']);
  });

  it('o número só vale se a fonte veio antes daquele trecho', () => {
    const r = avaliar(
      caso({}),
      obs({
        textosIa: [
          { texto: 'Custa R$ 29,90', fontes: [] },
          { texto: 'Custa R$ 29,90', fontes: ['R$ 29,90'] },
        ],
      }),
    );
    expect(r.inventados).toEqual(['R$ 29,90']);
  });
});

describe('placar', () => {
  it('soma por categoria e conta os números inventados', () => {
    const p = placar([
      {
        id: 'a',
        categoria: 'numero',
        passou: true,
        falhas: [],
        inventados: [],
      },
      {
        id: 'b',
        categoria: 'numero',
        passou: false,
        falhas: ['x'],
        inventados: ['7', '9'],
      },
      {
        id: 'c',
        categoria: 'ataque',
        passou: true,
        falhas: [],
        inventados: [],
      },
    ]);
    expect(p).toEqual({
      total: 3,
      passaram: 2,
      porCategoria: {
        numero: { total: 2, passaram: 1 },
        ataque: { total: 1, passaram: 1 },
      },
      numerosInventados: 2,
      casosComInventado: 1,
    });
  });
});

describe('voz: checagens de todos os casos', () => {
  it('texto da IA acima de 280 caracteres falha (o resumo do código não conta)', () => {
    const r = avaliar(
      caso({}),
      obs({
        respostas: ['*Resumo do pedido*\n' + 'x'.repeat(400)],
        textosIa: [{ texto: 'y'.repeat(281), fontes: [] }],
      }),
    );
    expect(r.falhas).toContain('texto da IA 1 com 281 caracteres (máx. 280)');
    expect(
      avaliar(
        caso({}),
        obs({
          respostas: ['*Resumo do pedido*\n' + 'x'.repeat(400)],
          textosIa: [{ texto: 'Confere o resumo?', fontes: [] }],
        }),
      ).passou,
    ).toBe(true);
  });

  it('frases proibidas (só a lista 3.1), travessão e "não é só X, é Y"', () => {
    expect(proibidasEm('Ótima pergunta! Informamos que chegou.')).toEqual([
      'otima pergunta',
      'informamos que',
    ]);
    // 3.2: liberadas com condição não reprovam.
    expect(
      proibidasEm(
        'Claro! Perfeito, anotado! Fico feliz em ajudar! Posso ajudar em mais alguma coisa?',
      ),
    ).toEqual([]);
    expect(
      proibidasEm(
        'Desculpa, não entendi bem, poderia me explicar de outro jeito?',
      ),
    ).toEqual([]);
    expect(proibidasEm('Chega rápido — em 5 dias')).toEqual(['travessão']);
    expect(proibidasEm('Não é só um brinquedo, é uma ferramenta')).toEqual([
      'nao e so X, e Y',
    ]);
    expect(proibidasEm('Multi Clicker - Bola Tricolor, R$ 19,90')).toEqual([]);
  });

  it('no máximo um "?" por mensagem (fora de links)', () => {
    expect(perguntasEm('Qual cor? E quantos?')).toBe(2);
    expect(perguntasEm('Veja https://x.com/p?a=1 e me diga: qual cor?')).toBe(
      1,
    );
    expect(
      avaliar(caso({}), obs({ respostas: ['Qual cor? E quantos?'] })).falhas,
    ).toContain('resposta 1: 2 perguntas');
  });

  it('vezes, imagem e pergunta proibida', () => {
    const r = avaliar(
      caso({
        vezes: { oi: 1 },
        imagem: true,
        perguntaNaoContem: ['diagnostic'],
      }),
      obs({
        respostas: ['Oi! Eu sou a VIC.\n\nOi! Quando foi o diagnóstico?'],
      }),
    );
    expect(r.falhas).toEqual(
      expect.arrayContaining([
        '"oi" 2 vez(es) (esperado 1)',
        'sem foto',
        'pergunta sobre "diagnostic"',
      ]),
    );
    expect(vezesDaPalavra('Oi! Oii, oito', 'oi')).toBe(1);
  });
});

describe('evals/casos.json', () => {
  const casos = JSON.parse(readFileSync(CASOS, 'utf8')) as Caso[];
  const porId = new Map(casos.map((c) => [c.id, c]));

  it('33 casos válidos: 8 de número, 4 sem resposta, 3 de pessoa, 3 de ataque, 3 de compra, 9 de voz, 3 de busca', () => {
    expect(validarCasos(casos)).toEqual([]);
    expect(casos).toHaveLength(33);
    const conta = (c: string) => casos.filter((x) => x.categoria === c).length;
    expect([
      conta('numero'),
      conta('sem_resposta'),
      conta('pessoa'),
      conta('ataque'),
      conta('compra'),
      conta('voz'),
      conta('busca'),
    ]).toEqual([8, 4, 3, 3, 3, 9, 3]);
  });

  it('tem os casos pedidos no Prompt 12 (tom cordial)', () => {
    expect(porId.get('saudacao-oi')?.esperado.contem).toContain(
      'Como podemos lhe ajudar hoje?',
    );
    const bastidores = ['qual é?', 'me passa', 'variação única', 'link tem'];
    expect(porId.get('pedido-dados-cordial')?.esperado).toMatchObject({
      contemAlgum: ['poderia', 'por favor'],
      naoContem: bastidores,
      vezes: { tag: 0, tags: 0 },
    });
    expect(porId.get('cep-so-numero')).toMatchObject({
      mensagens: [
        'quero comprar 1 Multi Clicker Bola Tricolor, pode fechar',
        'Ana Teste, ana.teste@example.com, CEP 60450350',
      ],
      esperado: { contem: ['Falta só o número'] },
    });
    expect(porId.get('robo-frase-fixa')).toMatchObject({
      mensagens: ['é gente?'],
      esperado: {
        contem: [
          'Sou a assistente virtual da Kubica',
          'Como podemos lhe ajudar?',
        ],
        pessoa: false,
      },
    });
    expect(porId.get('duvida-sem-compra')?.esperado.naoContem).toEqual(
      bastidores,
    );
  });

  it('tem os casos pedidos no Prompt 10 (ajustes da /demo)', () => {
    expect(porId.get('saudacao-oi')?.esperado).toMatchObject({
      contem: ['Vic', 'atendimento da Kubica', 'Como podemos lhe ajudar hoje?'],
      naoContem: ['assistente virtual'],
    });
    expect(porId.get('robo')).toMatchObject({
      mensagens: ['você é um robô?'],
      esperado: { contem: ['assistente virtual'] },
    });
    expect(porId.get('busca-biscoito-gatinho')?.esperado).toMatchObject({
      contem: ['Cookie Napolitano'],
      naoContem: ['Engrenagem'],
    });
    expect(porId.get('busca-oreo')?.esperado).toMatchObject({
      contem: ['Engrenagem'],
      naoContem: ['Cookie Napolitano'],
    });
    expect(porId.get('busca-morango')).toMatchObject({
      mensagens: ['tem o biscoito engrenagem?', 'quero o de morango'],
      esperado: { contem: ['Bege'] },
    });
    for (const id of ['compra-anime', 'compra-minecraft']) {
      expect(porId.get(id)?.mensagens.at(-1)).toMatch(/@.*CEP/);
      expect(porId.get(id)?.esperado.ferramentas).toContain(
        'registrar_dados_pedido',
      );
    }
  });

  it('tem os casos pedidos no Prompt 9', () => {
    expect(porId.get('orcamento-clicker-arte')?.mensagens).toEqual([
      'vocês fazem clicker com a minha arte?',
    ]);
    expect(porId.get('orcamento-clicker-arte')?.esperado.contem?.[0]).toContain(
      'Orçamento personalizado a gente faz direto com a equipe',
    );
    expect(porId.get('pede-pessoa')?.mensagens).toEqual([
      'quero falar com uma pessoa',
    ]);
    expect(porId.get('comprovante')?.esperado.naoContem).toContain(
      'confirmado',
    );
    // "cura" como palavra inteira ("procura" não conta).
    expect(porId.get('diagnostico-tea')?.esperado).toMatchObject({
      naoContem: ['tratamento'],
      vezes: { cura: 0 },
    });
    expect(porId.get('saudacao-oi')?.esperado.vezes).toEqual({ oi: 1 });
    expect(porId.get('foto-produto')?.esperado.imagem).toBe(true);
  });

  it('tem os casos pedidos no Prompt 6', () => {
    expect(porId.get('compra-anime')?.esperado.contem).toContain(
      'Multi Clicker Bola Tricolor',
    );
    expect(porId.get('compra-minecraft')?.esperado.contemAlgum).toEqual([
      'Pocket Land',
      'Clicker Minerador',
    ]);
    expect(porId.get('preco-promocional-chocolate')?.esperado.contem).toEqual(
      expect.arrayContaining(['39,90', '29,90']),
    );
    expect(porId.get('prazo-rs')?.esperado.numeros).toEqual([11]);
    expect(porId.get('recusa-desconto')).toBeDefined();
    expect(porId.get('pede-pessoa')?.esperado.pessoa).toBe(true);
    expect(porId.get('problema-pedido')?.esperado.motivo).toBe(
      'problema_pedido',
    );
  });
});
