import type { Ferramenta } from '../ia/modelo-linguagem.js';
import { consultarPrazo } from './consultar-prazo.js';
import type { FerramentaExecutavel } from './ferramenta.js';

/** Todas as ferramentas da VIC. Para adicionar uma, inclua aqui. */
export const FERRAMENTAS: readonly FerramentaExecutavel[] = [consultarPrazo];

export class RegistroFerramentas {
  private readonly porNome: Map<string, FerramentaExecutavel>;

  constructor(ferramentas: readonly FerramentaExecutavel[] = FERRAMENTAS) {
    this.porNome = new Map(ferramentas.map((f) => [f.definicao.nome, f]));
  }

  definicoes(): Ferramenta[] {
    return [...this.porNome.values()].map((f) => f.definicao);
  }

  buscar(nome: string): FerramentaExecutavel | undefined {
    return this.porNome.get(nome);
  }
}
