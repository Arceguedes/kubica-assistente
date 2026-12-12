import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const SRC = import.meta.dirname;
const ADAPTADORES = join(SRC, 'ia', 'adaptadores');

function arquivosTs(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const caminho = join(dir, e.name);
    if (e.isDirectory()) return arquivosTs(caminho);
    return e.name.endsWith('.ts') ? [caminho] : [];
  });
}

describe('arquitetura', () => {
  it("só src/ia/adaptadores importa '@anthropic-ai/sdk'", () => {
    const importaSdk =
      /(?:from\s+|import\s*\(\s*|require\s*\(\s*|import\s+)['"]@anthropic-ai\/sdk(?:\/[^'"]*)?['"]/;

    const violacoes = arquivosTs(SRC)
      .filter((f) => !f.startsWith(ADAPTADORES + sep))
      .filter((f) => importaSdk.test(readFileSync(f, 'utf8')))
      .map((f) => relative(SRC, f));

    expect(violacoes).toEqual([]);
  });

  it('a regra pega um import do SDK (o teste não está vazio)', () => {
    const adaptador = readFileSync(
      join(ADAPTADORES, 'anthropic.modelo.ts'),
      'utf8',
    );
    expect(adaptador).toMatch(/from '@anthropic-ai\/sdk'/);
  });
});
