import { formatarReais, paraCentavos } from './dinheiro.js';

describe('dinheiro', () => {
  it.each([
    [3990, 'R$ 39,90'],
    [5, 'R$ 0,05'],
    [100, 'R$ 1,00'],
    [123450, 'R$ 1.234,50'],
    [100000000, 'R$ 1.000.000,00'],
  ])('%i centavos → %s', (centavos, texto) => {
    expect(formatarReais(centavos)).toBe(texto);
  });

  it('recusa centavos quebrados', () => {
    expect(() => formatarReais(39.9)).toThrow();
  });

  it.each([
    ['25.00', 2500],
    ['25.5', 2550],
    ['25', 2500],
    ['0.10', 10],
    ['19.99', 1999],
  ])('"%s" → %i centavos, sem float', (texto, centavos) => {
    expect(paraCentavos(texto)).toBe(centavos);
  });

  it('formato inesperado é erro', () => {
    expect(() => paraCentavos('25,00')).toThrow();
    expect(() => paraCentavos('abc')).toThrow();
    expect(() => paraCentavos('1.234')).toThrow();
  });
});
