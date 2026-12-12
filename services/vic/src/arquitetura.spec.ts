import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const SRC = import.meta.dirname;
const ADAPTADORES = join(SRC, 'ia', 'adaptadores');
const AGENTES = join(SRC, 'agentes');

function arquivosTs(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const caminho = join(dir, e.name);
    if (e.isDirectory()) return arquivosTs(caminho);
    return e.name.endsWith('.ts') ? [caminho] : [];
  });
}

/** Caminhos importados por um arquivo (from '...' e import('...')). */
function importacoes(arquivo: string): string[] {
  const texto = readFileSync(arquivo, 'utf8');
  return [
    ...texto.matchAll(/(?:from\s+|import\s*\(\s*|import\s+)['"]([^'"]+)['"]/g),
  ].map((m) => m[1]);
}

function resolver(arquivo: string, caminho: string): string {
  return caminho.startsWith('.') ? join(arquivo, '..', caminho) : caminho;
}

describe('arquitetura', () => {
  it("só src/ia/adaptadores importa '@anthropic-ai/sdk'", () => {
    const violacoes = arquivosTs(SRC)
      .filter((f) => !f.startsWith(ADAPTADORES + sep))
      .filter((f) =>
        importacoes(f).some((i) => /^@anthropic-ai\/sdk(\/|$)/.test(i)),
      )
      .map((f) => relative(SRC, f));

    expect(violacoes).toEqual([]);
  });

  it('o código comum não depende de agente (só os *.module.ts registram agentes)', () => {
    const violacoes = arquivosTs(SRC)
      .filter((f) => !f.startsWith(AGENTES + sep))
      .filter((f) => !f.endsWith('.module.ts') && !f.endsWith('.spec.ts'))
      .filter((f) =>
        importacoes(f).some((i) => resolver(f, i).startsWith(AGENTES + sep)),
      )
      .map((f) => relative(SRC, f));

    expect(violacoes).toEqual([]);
  });

  it('um agente não importa outro agente', () => {
    const violacoes = arquivosTs(AGENTES).flatMap((f) => {
      const rel = relative(AGENTES, f).split(sep);
      if (rel.length < 2) return [];
      const dono = rel[0];
      return importacoes(f)
        .map((i) => resolver(f, i))
        .filter((alvo) => alvo.startsWith(AGENTES + sep))
        .map((alvo) => relative(AGENTES, alvo).split(sep))
        .filter((partes) => partes.length > 1 && partes[0] !== dono)
        .map((partes) => `${relative(SRC, f)} → agentes/${partes.join('/')}`);
    });

    expect(violacoes).toEqual([]);
  });

  it('as regras enxergam os imports (o teste não está vazio)', () => {
    const adaptador = join(ADAPTADORES, 'anthropic.modelo.ts');
    expect(importacoes(adaptador)).toContain('@anthropic-ai/sdk');
    const modulo = join(AGENTES, 'agentes.module.ts');
    expect(importacoes(modulo).map((i) => resolver(modulo, i))).toContain(
      join(AGENTES, 'vic', 'vic.agente.js'),
    );
  });
});
