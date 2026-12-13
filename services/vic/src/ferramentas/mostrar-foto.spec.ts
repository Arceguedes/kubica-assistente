import { SaidaConversa } from './ferramenta.js';
import { criarMostrarFoto } from './mostrar-foto.js';

const PRODUTO = {
  id: 'p1',
  nome: 'Clicker Biscoito',
  foto: 'https://cdn.exemplo/biscoito.png',
  link: 'https://loja.exemplo/produtos/biscoito/',
  variacoes: [],
};

describe('mostrar_foto', () => {
  it('põe a 1ª foto com nome e link na saída; o modelo não recebe a URL', async () => {
    const ferramenta = criarMostrarFoto({
      obter: vi.fn().mockResolvedValue(PRODUTO),
    });
    const saida = new SaidaConversa();
    const r = await ferramenta.executar(
      { produto_id: 'p1' },
      { conversaId: 'c1', saida },
    );
    expect(saida.imagens).toEqual([
      {
        url: PRODUTO.foto,
        legenda: 'Clicker Biscoito\nhttps://loja.exemplo/produtos/biscoito/',
      },
    ]);
    expect(r).not.toContain(PRODUTO.foto);
    expect(JSON.parse(r)).toMatchObject({ ok: true });
  });

  it('produto sem foto: não manda imagem e passa o link da página', async () => {
    const ferramenta = criarMostrarFoto({
      obter: vi.fn().mockResolvedValue({ ...PRODUTO, foto: undefined }),
    });
    const saida = new SaidaConversa();
    const r = JSON.parse(
      await ferramenta.executar(
        { produto_id: 'p1' },
        { conversaId: 'c1', saida },
      ),
    ) as { ok: boolean; instrucao: string };
    expect(saida.imagens).toEqual([]);
    expect(r.ok).toBe(false);
    expect(r.instrucao).toContain(PRODUTO.link);
  });

  it('produto que não existe: erro para o modelo buscar de novo', async () => {
    const ferramenta = criarMostrarFoto({
      obter: vi.fn().mockResolvedValue(undefined),
    });
    await expect(
      ferramenta.executar({ produto_id: 'x' }, { conversaId: 'c1' }),
    ).rejects.toThrow('buscar_produtos');
  });
});
