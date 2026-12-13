import { nomeDoPerfil, ufPeloDdd } from './contexto-contato.js';

describe('ufPeloDdd', () => {
  it('DDD do wa_id brasileiro → UF (85 e 88 = CE; 11 = SP; 61 = DF)', () => {
    expect(ufPeloDdd('5585999991234')).toBe('CE');
    expect(ufPeloDdd('5588999991234')).toBe('CE');
    expect(ufPeloDdd('5511988887777')).toBe('SP');
    expect(ufPeloDdd('556133334444')).toBe('DF');
    expect(ufPeloDdd('5581988887777')).toBe('PE');
  });

  it('fora do Brasil ou DDD inexistente: sem palpite', () => {
    expect(ufPeloDdd('14155550123')).toBeUndefined();
    expect(ufPeloDdd('5520999991234')).toBeUndefined();
  });
});

describe('nomeDoPerfil', () => {
  it('nome de pessoa passa (com acento e espaço extra)', () => {
    expect(nomeDoPerfil('  Júlia   Guedes ')).toBe('Júlia Guedes');
    expect(nomeDoPerfil("D'Ávila")).toBe("D'Ávila");
  });

  it('emoji, número, loja com símbolo ou vazio: não usa nenhum', () => {
    for (const n of ['🌸 Ana', 'Ana 85', 'Kubica@3D', '', 'A', undefined, 42]) {
      expect(nomeDoPerfil(n)).toBeUndefined();
    }
  });
});
