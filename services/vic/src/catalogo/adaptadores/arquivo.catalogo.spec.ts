import { ArquivoCatalogo } from './arquivo.catalogo.js';

describe('ArquivoCatalogo (data/catalogo.json)', () => {
  const catalogo = new ArquivoCatalogo();

  it('busca por nome e tag, sem acento e sem maiúscula', async () => {
    const r = await catalogo.buscar('POKÉMON', 5);
    expect(r.map((p) => p.id).sort()).toEqual([
      'chaveiro-pikachu',
      'chaveiro-pokebola',
    ]);
  });

  it('respeita o limite e ordena pelo número de termos que batem', async () => {
    const r = await catalogo.buscar('fidget ansiedade escritorio', 1);
    expect(r.map((p) => p.id)).toEqual(['fidget-cubo']);
  });

  it('nada encontrado → lista vazia; não devolve as tags', async () => {
    expect(await catalogo.buscar('geladeira', 3)).toEqual([]);
    const [p] = await catalogo.buscar('dragao', 1);
    expect(p).not.toHaveProperty('tags');
  });

  it('obter por id', async () => {
    expect((await catalogo.obter('fidget-cubo'))?.nome).toBe(
      'Fidget Cubo Infinito',
    );
    expect(await catalogo.obter('nao-existe')).toBeUndefined();
  });

  it('todo preço do arquivo é centavo inteiro', async () => {
    const todos = await catalogo.buscar('chaveiro fidget dragao suporte', 50);
    for (const v of todos.flatMap((p) => p.variacoes)) {
      expect(Number.isInteger(v.precoCentavos)).toBe(true);
    }
  });
});
