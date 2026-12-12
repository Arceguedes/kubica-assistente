import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const ARQUIVO = join(import.meta.dirname, '..', '..', 'data', 'fretes.json');

/** Frete por UF em centavos; undefined = sem valor ("frete a combinar"). */
export class TabelaFrete {
  private tabela?: Promise<Record<string, number | null>>;

  constructor(private readonly arquivo = ARQUIVO) {}

  async centavos(uf: string): Promise<number | undefined> {
    this.tabela ??= readFile(this.arquivo, 'utf8').then(
      (t) =>
        (JSON.parse(t) as { freteCentavosPorUf: Record<string, number | null> })
          .freteCentavosPorUf,
    );
    const valor = (await this.tabela)[uf.toUpperCase()];
    return typeof valor === 'number' && Number.isInteger(valor) && valor >= 0
      ? valor
      : undefined;
  }
}
