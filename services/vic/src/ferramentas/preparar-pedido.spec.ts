import { SaidaConversa } from './ferramenta.js';
import { criarPrepararPedido } from './preparar-pedido.js';
import { ErroPedido } from '../pedidos/pedidos.service.js';
import type { Pedido } from '../pedidos/pedidos.repository.js';
import { paraLog } from '../ia/laco-ferramentas.js';

const PEDIDO: Pedido = {
  id: '11111111-2222-3333-4444-555555555555',
  conversaId: 'c1',
  agente: 'vic',
  estado: 'resumo',
  uf: 'CE',
  contato: { nome: 'Ana', sobrenome: 'Souza', email: 'ana@gmail.com' },
  subtotalCentavos: 3990,
  freteCentavos: 1590,
  freteACombinar: false,
  totalCentavos: 5580,
  itens: [
    {
      refProduto: 'fidget-cubo',
      refVariacao: 'fidget-cubo-azul',
      nome: 'Fidget Cubo Infinito',
      variacao: 'Azul',
      quantidade: 1,
      precoUnitCentavos: 3990,
    },
  ],
};

const ARGS = {
  itens: [
    {
      produto_id: 'fidget-cubo',
      variacao_id: 'fidget-cubo-azul',
      quantidade: 1,
    },
  ],
  nome_completo: 'Ana Souza',
  email: 'ana@gmail.com',
  uf: 'CE',
};

describe('preparar_pedido', () => {
  it('resumo e botão vão pela saída do código; o modelo não recebe valores', async () => {
    const pedidos = { preparar: vi.fn().mockResolvedValue(PEDIDO) };
    const eventos = { registrar: vi.fn().mockResolvedValue(undefined) };
    const saida = new SaidaConversa();
    const f = criarPrepararPedido(pedidos, eventos);

    const resultado = await f.executar(ARGS, { conversaId: 'c1', saida });

    expect(pedidos.preparar).toHaveBeenCalledWith(
      expect.objectContaining({
        conversaId: 'c1',
        itens: [
          {
            produtoId: 'fidget-cubo',
            variacaoId: 'fidget-cubo-azul',
            quantidade: 1,
          },
        ],
      }),
    );
    expect(saida.anexos[0]).toContain('*Total: R$ 55,80*');
    expect(saida.acoes).toEqual([
      { tipo: 'gerar_link', pedidoId: PEDIDO.id, titulo: 'Gerar link' },
    ]);
    expect(resultado).not.toMatch(/\d/);
    expect(eventos.registrar).toHaveBeenCalledWith(
      expect.objectContaining({
        tipo: 'resumo_pedido',
        dados: { pedidoId: PEDIDO.id, totalCentavos: 5580 },
      }),
    );
  });

  it('problema do pedido volta ao modelo como erro de ferramenta', async () => {
    const pedidos = {
      preparar: vi
        .fn()
        .mockRejectedValue(
          new ErroPedido(['O e-mail está faltando ou é inválido.']),
        ),
    };
    const f = criarPrepararPedido(pedidos, { registrar: vi.fn() });

    await expect(f.executar(ARGS, { conversaId: 'c1' })).rejects.toThrow(
      'e-mail',
    );
  });

  it('no log, nome completo e e-mail saem mascarados', () => {
    const f = criarPrepararPedido(
      { preparar: vi.fn() },
      { registrar: vi.fn() },
    );
    const log = paraLog(ARGS, f);
    expect(log).not.toMatch(/Ana|Souza|ana@gmail\.com/);
    expect(log).toContain('a***@g***.com');
    expect(log).toContain('"uf":"CE"');
    expect(log).toContain('fidget-cubo-azul');
  });

  it('o código separa o nome completo; uma palavra só fica sem sobrenome', async () => {
    const pedidos = { preparar: vi.fn().mockResolvedValue(PEDIDO) };
    const f = criarPrepararPedido(pedidos, { registrar: vi.fn() });

    await f.executar(
      { ...ARGS, nome_completo: '  Ana  Maria Souza ' },
      { conversaId: 'c1' },
    );
    await f.executar({ ...ARGS, nome_completo: 'Ana' }, { conversaId: 'c1' });

    expect(pedidos.preparar.mock.calls[0][0]).toMatchObject({
      nome: 'Ana',
      sobrenome: 'Maria Souza',
    });
    expect(pedidos.preparar.mock.calls[1][0]).toMatchObject({
      nome: 'Ana',
      sobrenome: undefined,
    });
  });
});
