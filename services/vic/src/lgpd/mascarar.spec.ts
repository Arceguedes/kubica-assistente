import { mascararArgumentos, mascarar, mascararTelefones } from './mascarar.js';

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

describe('mascararArgumentos (log de ferramenta)', () => {
  it('mascara só contato; ids de produto e variação ficam inteiros', () => {
    const log = mascararArgumentos(
      {
        itens: [
          { produto_id: '343370778', variacao_id: '1522123413', quantidade: 1 },
        ],
        nome_completo: 'Ana Souza',
        email: 'ana@gmail.com',
        telefone: '85999991234',
        wa_id: '5585999991234',
        uf: 'PE',
        pedidoId: '11111111-2222-3333-4444-555555555555',
      },
      [],
    );
    expect(JSON.parse(log)).toEqual({
      itens: [
        { produto_id: '343370778', variacao_id: '1522123413', quantidade: 1 },
      ],
      nome_completo: '***',
      email: 'a***@g***.com',
      telefone: '***',
      wa_id: '***',
      uf: 'PE',
      pedidoId: '11111111-2222-3333-4444-555555555555',
    });
  });

  it('texto livre ainda mascara telefone e e-mail digitados', () => {
    expect(mascararArgumentos({ busca: 'clicker, zap 85999991234' }, [])).toBe(
      '{"busca":"clicker, zap 8599*****34"}',
    );
  });

  it('campos pessoais extras da ferramenta também saem mascarados', () => {
    expect(mascararArgumentos({ apelido: 'Aninha' }, ['apelido'])).toBe(
      '{"apelido":"***"}',
    );
  });
});
