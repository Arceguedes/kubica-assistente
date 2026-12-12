import { Module, type Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { criarModeloAnthropic } from './adaptadores/anthropic.modelo.js';
import { FalsoModelo } from './adaptadores/falso.modelo.js';
import { ModeloLinguagem } from './modelo-linguagem.js';

export const PROVEDORES = ['anthropic', 'falso'] as const;

/** Escolhe o adaptador pelo IA_PROVEDOR. Valor desconhecido para a partida. */
export function escolherModelo(config: ConfigService): ModeloLinguagem {
  const provedor = (config.get<string>('IA_PROVEDOR') || 'anthropic')
    .trim()
    .toLowerCase();
  switch (provedor) {
    case 'anthropic':
      return criarModeloAnthropic(
        config.get<string>('VIC_ANTHROPIC_API_KEY'),
        config.get<string>('IA_MODELO'),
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
  useFactory: escolherModelo,
};

@Module({
  providers: [modeloProvider],
  exports: [ModeloLinguagem],
})
export class IaModule {}
