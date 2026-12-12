import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  criarConsultarPolitica,
  consultarPolitica,
} from './consultar-politica.js';
import { ErroFerramenta } from './ferramenta.js';

function comArquivo(conteudo: object) {
  const pasta = mkdtempSync(join(tmpdir(), 'politicas-'));
  const arquivo = join(pasta, 'politicas.json');
  writeFileSync(arquivo, JSON.stringify(conteudo));
  return criarConsultarPolitica(arquivo);
}

describe('consultar_politica', () => {
  it('devolve o texto do tema (aceita maiúscula)', async () => {
    const f = comArquivo({ trocas: 'Troca em até 7 dias.' });
    expect(JSON.parse(await f.executar({ tema: 'TROCAS' }))).toEqual({
      tema: 'trocas',
      texto: 'Troca em até 7 dias.',
    });
  });

  it('tema vazio (não cadastrado) é erro: a VIC chama a equipe', async () => {
    const f = comArquivo({ trocas: '', cuidados: '  ' });
    await expect(f.executar({ tema: 'cuidados' })).rejects.toThrow(
      'ainda não foi cadastrada',
    );
  });

  it('tema fora da lista é erro', async () => {
    await expect(
      consultarPolitica.executar({ tema: 'garantia' }),
    ).rejects.toBeInstanceOf(ErroFerramenta);
  });

  it('o data/politicas.json do projeto tem os três temas', async () => {
    const props = consultarPolitica.definicao.parametros.properties as {
      tema: { enum: string[] };
    };
    expect(props.tema.enum).toEqual(['trocas', 'cuidados', 'envio']);
  });
});
