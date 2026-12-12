import { ArquivoCatalogo } from './arquivo.catalogo.js';

describe('ArquivoCatalogo (data/catalogo.json)', () => {
  const catalogo = new ArquivoCatalogo();

  it('lista todos com tags e categorias (vazias se o arquivo não tiver)', async () => {
    const todos = await catalogo.listar();
    expect(todos.length).toBeGreaterThanOrEqual(6);
    for (const p of todos) {
      expect(Array.isArray(p.tags)).toBe(true);
      expect(Array.isArray(p.categorias)).toBe(true);
    }
  });

  it('obter por id, sem tags', async () => {
    const p = await catalogo.obter('fidget-cubo');
    expect(p?.nome).toBe('Fidget Cubo Infinito');
    expect(p).not.toHaveProperty('tags');
    expect(await catalogo.obter('nao-existe')).toBeUndefined();
  });

  it('todo preço do arquivo é centavo inteiro', async () => {
    for (const v of (await catalogo.listar()).flatMap((p) => p.variacoes)) {
      expect(Number.isInteger(v.precoCentavos)).toBe(true);
    }
  });

  it('preço cheio do arquivo só vale quando é maior que o de venda', async () => {
    const p = await catalogo.obter('fidget-cubo');
    expect(p?.variacoes.find((v) => v.id === 'fidget-cubo-azul')).toMatchObject(
      {
        precoCentavos: 3990,
        precoOriginalCentavos: 4990,
      },
    );
  });
});
