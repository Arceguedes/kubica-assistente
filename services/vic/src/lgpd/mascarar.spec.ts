import { mascarar, mascararTelefones } from './mascarar.js';

describe('mascarar', () => {
  it('mostra só o começo e o fim do telefone ou wa_id', () => {
    expect(mascarar('5585999991234')).toBe('5585*******34');
    expect(mascarar('+55 (85) 99999-1234')).toBe('5585*******34');
  });

  it('valor curto ou vazio não vaza', () => {
    expect(mascarar('1234')).toBe('***');
    expect(mascarar(undefined)).toBe('');
  });

  it('mascara telefones dentro de um texto e deixa o resto', () => {
    expect(mascararTelefones('{"uf":"CE","tel":"85 99999-1234"}')).toBe(
      '{"uf":"CE","tel":"8599*****34"}',
    );
    expect(mascararTelefones('{"uf":"CE","qtd":2}')).toBe(
      '{"uf":"CE","qtd":2}',
    );
  });
});
