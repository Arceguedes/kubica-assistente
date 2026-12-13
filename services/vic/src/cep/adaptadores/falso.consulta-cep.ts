import { ConsultaCep, type EnderecoCep } from '../consulta-cep.js';

/** CEPs de mentira para testes (sem rede). CEP fora da tabela = falha. */
export const CEPS_FALSOS: Record<string, EnderecoCep> = {
  '60450350': {
    rua: 'Rua Exemplo do Teste',
    bairro: 'Bairro Teste',
    cidade: 'Fortaleza',
    uf: 'CE',
  },
};

export class FalsoConsultaCep extends ConsultaCep {
  readonly nome = 'falso';
  constructor(
    private readonly tabela: Record<string, EnderecoCep> = CEPS_FALSOS,
  ) {
    super();
  }
  buscar(cep: string): Promise<EnderecoCep | undefined> {
    return Promise.resolve(this.tabela[cep]);
  }
}
