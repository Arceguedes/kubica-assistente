/** Endereço de um CEP (o que a base trouxer; rua e bairro podem faltar). */
export interface EnderecoCep {
  rua?: string;
  bairro?: string;
  cidade: string;
  uf: string;
}

/**
 * Porta da consulta de CEP. Falha, CEP inexistente ou demora viram
 * undefined: a Vic pede o que falta, como sem a consulta.
 */
export abstract class ConsultaCep {
  abstract readonly nome: string;
  /** cep com 8 dígitos. */
  abstract buscar(cep: string): Promise<EnderecoCep | undefined>;
}
