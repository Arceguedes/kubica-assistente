import { Inject, Injectable, Logger } from '@nestjs/common';
import { consultarPolitica } from '../../ferramentas/consultar-politica.js';
import { consultarPrazo } from '../../ferramentas/consultar-prazo.js';
import type { FerramentaExecutavel } from '../../ferramentas/ferramenta.js';
import { RegistroFerramentas } from '../../ferramentas/registro.js';
import { rodarLaco, type FimLaco } from '../../ia/laco-ferramentas.js';
import { ModeloLinguagem } from '../../ia/modelo-linguagem.js';
import { Agente, type EntradaAgente } from '../../roteador/agente.js';
import { SYSTEM_PROMPT } from './prompt.js';

export const MAX_TOKENS = 600;

/** Ferramentas da VIC. */
export function ferramentasDaVic(): FerramentaExecutavel[] {
  return [consultarPrazo, consultarPolitica];
}

/** VIC: atendente e vendedora. Só prompt e ferramentas; o resto é comum. */
@Injectable()
export class VicAgente extends Agente {
  readonly nome = 'vic' as const;
  private readonly logger = new Logger('VIC');
  private readonly ferramentas: RegistroFerramentas;

  constructor(
    @Inject(ModeloLinguagem) private readonly modelo: ModeloLinguagem,
  ) {
    super();
    this.ferramentas = new RegistroFerramentas(ferramentasDaVic());
  }

  responder(entrada: EntradaAgente): AsyncGenerator<string, FimLaco> {
    return rodarLaco({
      modelo: this.modelo,
      sistema: SYSTEM_PROMPT,
      mensagens: entrada.mensagens,
      ferramentas: this.ferramentas,
      maxTokens: MAX_TOKENS,
      logger: this.logger,
    });
  }
}
