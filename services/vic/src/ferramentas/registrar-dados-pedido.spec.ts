import { paraLog } from '../ia/laco-ferramentas.js';
import { juntarDados, type DadosPedido } from '../pedidos/dados-pedido.js';
import { criarRegistrarDadosPedido } from './registrar-dados-pedido.js';

function montar() {
  let guardado: DadosPedido = {};
  const pedidos = {
    registrarDados: vi.fn((_: string, novos: Record<string, unknown>) => {
      const r = juntarDados(guardado, novos);
      guardado = r.dados;
      return Promise.resolve(r);
    }),
  };
  return { f: criarRegistrarDadosPedido(pedidos), pedidos };
}

describe('registrar_dados_pedido', () => {
  it('campos separados (sem o estado sozinho: ele vem do endereço)', () => {
    const { f } = montar();
    expect(Object.keys(f.definicao.parametros.properties ?? {})).toEqual([
      'nome',
      'sobrenome',
      'email',
      'cep',
      'rua',
      'numero',
      'complemento',
      'bairro',
      'cidade',
      'uf',
      'retirada',
    ]);
  });

  it('completo: manda chamar preparar_pedido', async () => {
    const { f } = montar();
    const r = JSON.parse(
      await f.executar(
        {
          nome: 'Ana',
          sobrenome: 'Souza',
          email: 'ana@gmail.com',
          retirada: true,
        },
        { conversaId: 'c1' },
      ),
    ) as { ok: boolean; instrucao: string };
    expect(r.ok).toBe(true);
    expect(r.instrucao).toContain('preparar_pedido');
  });

  it('faltou algo: devolve só o que falta, com o nome que a Vic pede', async () => {
    const { f } = montar();
    const r = JSON.parse(
      await f.executar(
        { nome: 'Ana Souza', email: 'ana@', cep: '60160230' },
        { conversaId: 'c1' },
      ),
    ) as { ok: boolean; frase: string };
    expect(r).toMatchObject({
      ok: false,
      frase:
        'Falta só o e-mail completo, a rua, o número, o bairro, a cidade e o estado, poderia me informar?',
    });
  });

  it('no log, todos os dados pessoais saem mascarados', () => {
    const { f } = montar();
    const log = paraLog(
      {
        nome: 'Ana',
        sobrenome: 'Souza',
        email: 'ana@gmail.com',
        rua: 'Rua das Flores',
        numero: '120',
        cep: '60160230',
      },
      f,
    );
    expect(log).not.toMatch(/Ana|Souza|ana@gmail\.com|Flores|60160230/);
  });
});
