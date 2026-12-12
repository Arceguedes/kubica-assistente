import { disponivel } from './catalogo.js';

describe('disponivel (regra de estoque)', () => {
  it.each([
    [null, true],
    [1, true],
    [0, false],
    [-2, false],
  ])('estoque %s → %s', (estoque, esperado) => {
    expect(disponivel({ id: 'v', nome: '', precoCentavos: 100, estoque })).toBe(
      esperado,
    );
  });
});
