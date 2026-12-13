import { Module, type Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FalsoConsultaCep } from './adaptadores/falso.consulta-cep.js';
import { ViaCepConsulta } from './adaptadores/viacep.consulta-cep.js';
import { ConsultaCep } from './consulta-cep.js';

export const PROVEDORES_CEP = ['viacep', 'falso'] as const;

/** Escolhe o adaptador pelo CEP_PROVEDOR (padrão viacep; testes usam falso). */
export function escolherCep(config: ConfigService): ConsultaCep {
  const provedor = (config.get<string>('CEP_PROVEDOR') || 'viacep')
    .trim()
    .toLowerCase();
  switch (provedor) {
    case 'viacep':
      return new ViaCepConsulta();
    case 'falso':
      return new FalsoConsultaCep();
    default:
      throw new Error(
        `CEP_PROVEDOR inválido: "${provedor}". Use um destes: ${PROVEDORES_CEP.join(', ')}.`,
      );
  }
}

const cepProvider: Provider = {
  provide: ConsultaCep,
  inject: [ConfigService],
  useFactory: escolherCep,
};

@Module({ providers: [cepProvider], exports: [ConsultaCep] })
export class CepModule {}
