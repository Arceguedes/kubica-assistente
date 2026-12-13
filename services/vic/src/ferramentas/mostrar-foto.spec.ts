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
  it('põe a 1ª foto na saída com a legenda da Julia, sem link; o modelo não escreve nada', async () => {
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
        legenda:
          'Aqui está a foto do Clicker Biscoito. Gostaria de levar uma unidade?',
      },
    ]);
    expect(r).not.toContain(PRODUTO.foto);
    expect(JSON.parse(r)).toMatchObject({ ok: true });
    expect(JSON.parse(r).instrucao).toContain('Não escreva nada');
  });

  it('produto sem foto: não manda imagem e não passa link', async () => {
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
    expect(r.instrucao).not.toContain(PRODUTO.link);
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
