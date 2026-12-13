import { variacaoNatural } from '../variacao.js';
import type { Catalogo, ProdutoCatalogo } from '../catalogo.js';
import { BuscaCatalogo } from './busca-catalogo.js';
import { buscarPorFases } from './palavra.js';
import { ARQUIVO_SINONIMOS, Sinonimos } from './sinonimos.js';

/** Produtos com as tags lidas da loja na Nuvemshop em 13/12/2026. */
const v = (id: string, nome = '') => ({
  id,
  nome,
  precoCentavos: 2490,
  estoque: null,
});
const LOJA: ProdutoCatalogo[] = [
  {
    id: '347131933',
    nome: 'Pocket Land',
    tags: ['cubo', 'fidget toy', 'games', 'geek', 'minecraft', 'presente'],
    categorias: ['Fidgets'],
    variacoes: [v('pl')],
  },
  {
    id: '353249019',
    nome: 'Cookie Napolitano 2.0',
    tags: [
      'biscoito',
      'biscoito gatinho',
      'clicker',
      'cookie',
      'doce',
      'steven universe',
      'steven universo',
    ],
    categorias: ['Clickers'],
    variacoes: [v('cn')],
  },
  {
    id: '353319517',
    nome: 'Biscoito Kubica - Engrenagem',
    tags: ['biscoito', 'biscoito oreo', 'engrenagem', 'morango', 'oreo'],
    categorias: ['Fidgets'],
    variacoes: [v('bege', 'Cor: Bege'), v('preto', 'Cor: Preto')],
  },
  {
    id: '361101582',
    nome: 'Clicker Minerador - Concha Brilhosa',
    tags: ['clicker', 'games', 'minecraft', 'shulker'],
    categorias: ['Clickers'],
    variacoes: [v('cm')],
  },
  {
    id: '377264255',
    nome: 'Sheikah Slider - Fidget Slider Geek',
    tags: ['slider', 'the legend of zelda', 'zelda'],
    categorias: ['Clickers'],
    variacoes: [v('ss')],
  },
];
const SIN = Sinonimos.doArquivo(ARQUIVO_SINONIMOS);
const nomes = (texto: string, produtos = LOJA) =>
  buscarPorFases(produtos, texto, SIN).produtos.map((p) => p.nome);

describe('busca por fases (frase inteira, todas as palavras, parte)', () => {
  it('"biscoito gatinho" → só o Cookie Napolitano 2.0', () => {
    expect(buscarPorFases(LOJA, 'biscoito gatinho', SIN)).toMatchObject({
      fase: 'frase',
    });
    expect(nomes('biscoito gatinho')).toEqual(['Cookie Napolitano 2.0']);
    expect(nomes('Biscoito Gatinho!')).toEqual(['Cookie Napolitano 2.0']);
  });

  it('"oreo" → só o Biscoito Kubica - Engrenagem', () => {
    expect(nomes('oreo')).toEqual(['Biscoito Kubica - Engrenagem']);
  });

  it('"biscoito" → os dois biscoitos', () => {
    expect(nomes('biscoito')).toEqual([
      'Cookie Napolitano 2.0',
      'Biscoito Kubica - Engrenagem',
    ]);
  });

  it('todas as palavras antes de parte: "clicker minecraft" → só o Minerador', () => {
    expect(buscarPorFases(LOJA, 'clicker minecraft', SIN)).toMatchObject({
      fase: 'todas',
    });
    expect(nomes('clicker minecraft')).toEqual([
      'Clicker Minerador - Concha Brilhosa',
    ]);
    expect(nomes('minecraft')).toEqual([
      'Pocket Land',
      'Clicker Minerador - Concha Brilhosa',
    ]);
  });

  it('parte das palavras só sem frase e sem todas', () => {
    expect(buscarPorFases(LOJA, 'zelda dourado', SIN)).toMatchObject({
      fase: 'parte',
    });
    expect(nomes('zelda dourado')).toEqual([
      'Sheikah Slider - Fidget Slider Geek',
    ]);
  });

  it('apelido de variação: "morango" escolhe a Cor: Bege do Engrenagem', () => {
    for (const busca of ['morango', 'biscoito engrenagem morango']) {
      const [p] = buscarPorFases(LOJA, busca, SIN).produtos;
      expect(p.nome).toBe('Biscoito Kubica - Engrenagem');
      expect(p.variacoes.map((x) => x.nome)).toEqual(['Cor: Bege']);
    }
    // Sem o apelido, as duas cores.
    expect(
      buscarPorFases(LOJA, 'oreo', SIN).produtos[0].variacoes,
    ).toHaveLength(2);
  });

  it('apelido do sinonimos.json vale mesmo sem a tag (ex.: "cookie gatinho", "sheikah")', () => {
    const semTags = LOJA.map((p) => ({ ...p, tags: [] }));
    expect(nomes('cookie gatinho', semTags)).toEqual(['Cookie Napolitano 2.0']);
    expect(nomes('sheikah', semTags)).toEqual([
      'Sheikah Slider - Fidget Slider Geek',
    ]);
  });

  it('sinonimos.json cobre os 7 produtos pedidos', () => {
    const nomesLoja = [
      'Cookie Napolitano 2.0',
      'Biscoito Kubica - Engrenagem',
      'Pocket Land',
      'Clicker Minerador - Concha Brilhosa',
      'Multi Clicker - Bola Tricolor',
      'Clicker Cachorro no tijolinho',
      'Sheikah Slider - Fidget Slider Geek',
    ];
    for (const nome of nomesLoja) {
      expect(SIN.doProduto({ nome }).length).toBeGreaterThan(0);
    }
    expect(SIN.doProduto({ nome: 'Clicker Cachorro no tijolinho' })).toEqual(
      expect.arrayContaining([
        'jake',
        'brick jake',
        'hora de aventura',
        'adventure time',
      ]),
    );
  });

  it('frase inteira ou todas as palavras: a camada de significado nem é chamada', async () => {
    const semantica = { buscar: vi.fn().mockResolvedValue([]) };
    const busca = new BuscaCatalogo(
      {
        fonte: 't',
        listar: () => Promise.resolve(LOJA),
        obter: vi.fn(),
      } as unknown as Catalogo,
      semantica as never,
      SIN,
    );
    const r = await busca.buscar('biscoito gatinho', 9);
    expect(r.produtos.map((p) => p.nome)).toEqual(['Cookie Napolitano 2.0']);
    expect(semantica.buscar).not.toHaveBeenCalled();
    await busca.buscar('zelda dourado', 9);
    expect(semantica.buscar).toHaveBeenCalledTimes(1);
  });
});

describe('variacaoNatural', () => {
  it.each([
    ['Cor: Preto', 'cor Preto'],
    ['Cor: Azul / Tamanho: P', 'cor Azul, tamanho P'],
    ['Quantidade de botões: 2', 'quantidade de botões 2'],
    ['Azul', 'Azul'],
  ])('%s → %s', (entrada, saida) => {
    expect(variacaoNatural(entrada)).toBe(saida);
  });
});
