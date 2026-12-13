import { validarUf } from './contato.js';
import { completos, juntarDados, validarCep } from './dados-pedido.js';

describe('juntarDados (registrar_dados_pedido)', () => {
  it('tudo numa mensagem: completo, com e-mail, CEP e UF conferidos', () => {
    const r = juntarDados(
      {},
      {
        nome: 'Ana',
        sobrenome: 'Souza',
        email: ' ANA@Gmail.com ',
        cep: '60.160-230',
        rua: 'Rua das Flores',
        numero: '120',
        bairro: 'Aldeota',
        cidade: 'Fortaleza',
        uf: 'Ceará',
      },
    );
    expect(r).toEqual({
      dados: {
        nome: 'Ana',
        sobrenome: 'Souza',
        email: 'ana@gmail.com',
        cep: '60160230',
        rua: 'Rua das Flores',
        numero: '120',
        bairro: 'Aldeota',
        cidade: 'Fortaleza',
        uf: 'CE',
      },
      invalidos: [],
      faltando: [],
    });
    expect(completos(r.dados)?.entrega?.uf).toBe('CE');
  });

  it('faltou algo: diz só o que falta; a próxima mensagem completa sem perder o resto', () => {
    const primeira = juntarDados(
      {},
      { nome: 'Ana Maria Souza', email: 'ana@gmail.com', cep: '60160230' },
    );
    expect(primeira.dados).toMatchObject({
      nome: 'Ana',
      sobrenome: 'Maria Souza',
    });
    expect(primeira.faltando).toEqual([
      'rua',
      'numero',
      'bairro',
      'cidade',
      'uf',
    ]);

    const segunda = juntarDados(primeira.dados, {
      rua: 'Rua das Flores',
      numero: 's/n',
      bairro: 'Aldeota',
      cidade: 'Fortaleza',
      uf: 'CE',
    });
    expect(segunda.faltando).toEqual([]);
  });

  it('inválido não apaga o que estava certo: e-mail, CEP de 7 dígitos, UF inexistente', () => {
    const r = juntarDados(
      { email: 'ana@gmail.com' },
      { email: 'ana@', cep: '6016023', uf: 'XX' },
    );
    expect(r.invalidos).toEqual(['email', 'cep', 'uf']);
    expect(r.dados.email).toBe('ana@gmail.com');
    expect(r.faltando).toContain('cep');
  });

  it('retirada: só nome, sobrenome e e-mail', () => {
    const r = juntarDados(
      {},
      { nome: 'Ana Souza', email: 'ana@gmail.com', retirada: true },
    );
    expect(r.faltando).toEqual([]);
    expect(completos(r.dados)).toEqual({
      nome: 'Ana',
      sobrenome: 'Souza',
      email: 'ana@gmail.com',
      retirada: true,
      entrega: null,
    });
  });

  it.each([
    ['60160-230', '60160230'],
    ['60.160-230', '60160230'],
    ['6016023', undefined],
    ['601602301', undefined],
    ['abc', undefined],
  ])('CEP %s → %s', (entrada, saida) => {
    expect(validarCep(entrada)).toBe(saida);
  });

  it.each([
    ['ce', 'CE'],
    ['São Paulo', 'SP'],
    ['sao paulo', 'SP'],
    ['XX', undefined],
  ])('UF %s → %s', (entrada, saida) => {
    expect(validarUf(entrada)).toBe(saida);
  });
});
