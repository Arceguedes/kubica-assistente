import { consultarPrazo, UFS } from './consultar-prazo.js';
import { ErroFerramenta } from './ferramenta.js';

describe('consultar_prazo', () => {
  it('PE = 3 de produção + 4 de envio = 7 dias úteis', async () => {
    const resultado = JSON.parse(await consultarPrazo.executar({ uf: 'PE' }));

    expect(resultado).toMatchObject({ producao: 3, envio: 4, total: 7 });
  });

  it('aceita UF minúscula', async () => {
    const resultado = JSON.parse(await consultarPrazo.executar({ uf: 'ce' }));

    expect(resultado).toMatchObject({ uf: 'CE', envio: 2, total: 5 });
  });

  it('"XX" é erro', async () => {
    await expect(consultarPrazo.executar({ uf: 'XX' })).rejects.toBeInstanceOf(
      ErroFerramenta,
    );
  });

  it('tem prazo para as 27 UFs e o enum do parâmetro lista todas', async () => {
    expect(UFS).toHaveLength(27);
    for (const uf of UFS) {
      const { total } = JSON.parse(await consultarPrazo.executar({ uf }));
      expect(total).toBeGreaterThan(3);
    }
    const props = consultarPrazo.definicao.parametros.properties as {
      uf: { enum: string[] };
    };
    expect(props.uf.enum).toEqual([...UFS]);
  });
});
