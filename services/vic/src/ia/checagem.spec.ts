import { Logger } from '@nestjs/common';
import { FRASE_EQUIPE } from '../frases.js';
import { RegistroFerramentas } from '../ferramentas/registro.js';
import {
  chamada,
  FalsoModelo,
  textoSimples,
} from './adaptadores/falso.modelo.js';
import { problemasDoTexto, versaoDoCodigo } from './checagem.js';
import { INSTRUCAO_REFAZER, rodarLaco } from './laco-ferramentas.js';
import type { Mensagem } from './modelo-linguagem.js';
import type { Rodada } from './adaptadores/falso.modelo.js';
import type { FerramentaExecutavel } from '../ferramentas/ferramenta.js';

const BUSCA = JSON.stringify({
  produtos: [
    {
      id: '353249019',
      nome: 'Cookie Napolitano 2.0',
      variacoes: [
        { id: 'v', nome: 'única', preco: 'de R$ 49,90 por R$ 44,90' },
      ],
    },
  ],
});

describe('problemasDoTexto', () => {
  it('"de R$ 44,90 por R$ 44,90", "Corrigindo" e foto descrita (caso do biscoito gatinho)', () => {
    const texto =
      'O Cookie sai de R$ 44,90 por R$ 44,90. Corrigindo: o preço é de R$ 49,90 por R$ 44,90. Pelas fotos tem tema de gato.';
    expect(problemasDoTexto(texto, [BUSCA])).toEqual([
      'preço "de R$ 44,90 por R$ 44,90"',
      'correção no texto',
      'descreve foto',
    ]);
  });

  it('número sem fonte; com fonte (ferramenta ou cliente) passa', () => {
    expect(problemasDoTexto('Fica R$ 89,80 as duas.', [BUSCA])).toEqual([
      'número sem fonte: R$ 89,80',
    ]);
    expect(
      problemasDoTexto('O Cookie sai de R$ 49,90 por R$ 44,90.', [BUSCA]),
    ).toEqual([]);
  });

  it('versão do código: a última lista do buscar_produtos, nome e preço como vieram', () => {
    const mensagens: Mensagem[] = [
      {
        papel: 'usuario',
        partes: [{ tipo: 'texto', texto: 'biscoito gatinho' }],
      },
      {
        papel: 'usuario',
        partes: [{ tipo: 'resultado_ferramenta', id: 't1', conteudo: BUSCA }],
      },
    ];
    expect(versaoDoCodigo(mensagens)).toBe(
      '*Cookie Napolitano 2.0*: de R$ 49,90 por R$ 44,90\nGostaria de levar alguma destas opções?',
    );
    expect(versaoDoCodigo(mensagens.slice(0, 1))).toBeUndefined();
  });
});

describe('rodarLaco com checagem', () => {
  const busca: FerramentaExecutavel = {
    definicao: {
      nome: 'buscar_produtos',
      descricao: '',
      parametros: { type: 'object' as const, properties: {} },
    },
    executar: () => Promise.resolve(BUSCA),
  };

  async function rodar(...rodadas: Rodada[]) {
    const modelo = new FalsoModelo(rodadas);
    const gen = rodarLaco({
      conversaId: 'c1',
      modelo,
      sistema: 'S',
      mensagens: [
        {
          papel: 'usuario',
          partes: [{ tipo: 'texto', texto: 'biscoito gatinho' }],
        },
      ],
      ferramentas: new RegistroFerramentas([busca]),
      maxTokens: 100,
      logger: new Logger('teste'),
    });
    const pedacos: string[] = [];
    for (;;) {
      const r = await gen.next();
      if (r.done) break;
      pedacos.push(r.value);
    }
    return { texto: pedacos.join(''), pedacos, modelo };
  }

  it('texto certo: sai inteiro, numa vez, sem refazer', async () => {
    const { pedacos, modelo } = await rodar(
      chamada('t1', 'buscar_produtos', { busca: 'biscoito gatinho' }),
      textoSimples('Tem sim: ', 'de R$ 49,90 por R$ 44,90. Qual você quer?'),
    );
    expect(pedacos).toEqual([
      'Tem sim: de R$ 49,90 por R$ 44,90. Qual você quer?',
    ]);
    expect(modelo.pedidos).toHaveLength(2);
  });

  it('errou: a resposta inteira é refeita 1 vez e só a nova sai (a correção nunca aparece)', async () => {
    const { texto, modelo } = await rodar(
      chamada('t1', 'buscar_produtos', { busca: 'biscoito gatinho' }),
      textoSimples('Sai de R$ 44,90 por R$ 44,90. Corrigindo: R$ 49,90.'),
      textoSimples(
        'O Cookie Napolitano 2.0 sai de R$ 49,90 por R$ 44,90. Quer?',
      ),
    );
    expect(texto).toBe(
      'O Cookie Napolitano 2.0 sai de R$ 49,90 por R$ 44,90. Quer?',
    );
    expect(texto).not.toContain('Corrigindo');
    expect(modelo.pedidos).toHaveLength(3);
    expect(modelo.pedidos[2].sistema).toContain(INSTRUCAO_REFAZER.slice(0, 40));
  });

  it('errou 2 vezes: vai a versão montada pelo código', async () => {
    const { texto } = await rodar(
      chamada('t1', 'buscar_produtos', { busca: 'biscoito gatinho' }),
      textoSimples('Sai por R$ 12,00.'),
      textoSimples('Pelas fotos é de gato, R$ 13,00.'),
    );
    expect(texto).toBe(
      '*Cookie Napolitano 2.0*: de R$ 49,90 por R$ 44,90\nGostaria de levar alguma destas opções?',
    );
  });

  it('errou 2 vezes sem lista de produtos: FRASE_EQUIPE', async () => {
    const { texto } = await rodar(
      textoSimples('O prazo é de 9 dias.'),
      textoSimples('São 9 dias úteis.'),
    );
    expect(texto).toBe(FRASE_EQUIPE);
  });
});
