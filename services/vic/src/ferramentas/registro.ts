import type { Ferramenta } from '../ia/modelo-linguagem.js';
import type { FerramentaExecutavel } from './ferramenta.js';

/** As ferramentas de um agente. Cada agente monta o seu com o que precisa. */
export class RegistroFerramentas {
  private readonly porNome: Map<string, FerramentaExecutavel>;

  constructor(ferramentas: readonly FerramentaExecutavel[]) {
    this.porNome = new Map(ferramentas.map((f) => [f.definicao.nome, f]));
  }

  definicoes(): Ferramenta[] {
    return [...this.porNome.values()].map((f) => f.definicao);
  }

  buscar(nome: string): FerramentaExecutavel | undefined {
    return this.porNome.get(nome);
  }
}
