import { Module, type Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { criarModeloAnthropic } from './adaptadores/anthropic.modelo.js';
import { FalsoModelo } from './adaptadores/falso.modelo.js';
import { ModeloLinguagem } from './modelo-linguagem.js';

export const PROVEDORES = ['anthropic', 'falso'] as const;

/** Modelo barato e rápido (classificador de intenção), pela mesma porta. */
export const MODELO_RAPIDO = Symbol('MODELO_RAPIDO');
export const MODELO_RAPIDO_PADRAO = 'claude-haiku-5-5';

/**
 * Escolhe o adaptador pelo IA_PROVEDOR. Valor desconhecido para a partida.
 * `variavelModelo` diz de qual variável vem o nome do modelo.
 */
export function escolherModelo(
  config: ConfigService,
  variavelModelo: 'IA_MODELO' | 'IA_MODELO_RAPIDO' = 'IA_MODELO',
  modeloPadrao?: string,
): ModeloLinguagem {
  const provedor = (config.get<string>('IA_PROVEDOR') || 'anthropic')
    .trim()
    .toLowerCase();
  switch (provedor) {
    case 'anthropic':
      return criarModeloAnthropic(
        config.get<string>('VIC_ANTHROPIC_API_KEY'),
        config.get<string>(variavelModelo) || modeloPadrao,
      );
    case 'falso':
      return new FalsoModelo();
    default:
      throw new Error(
        `IA_PROVEDOR inválido: "${provedor}". Use um destes: ${PROVEDORES.join(', ')}.`,
      );
  }
}

const modeloProvider: Provider = {
  provide: ModeloLinguagem,
  inject: [ConfigService],
  useFactory: (config: ConfigService) => escolherModelo(config),
};

const modeloRapidoProvider: Provider = {
  provide: MODELO_RAPIDO,
  inject: [ConfigService],
  useFactory: (config: ConfigService) =>
    escolherModelo(config, 'IA_MODELO_RAPIDO', MODELO_RAPIDO_PADRAO),
};

@Module({
  providers: [modeloProvider, modeloRapidoProvider],
  exports: [ModeloLinguagem, MODELO_RAPIDO],
})
export class IaModule {}
