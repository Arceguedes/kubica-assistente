import type { ConfigService } from '@nestjs/config';
import { AnthropicModelo } from './adaptadores/anthropic.modelo.js';
import { FalsoModelo } from './adaptadores/falso.modelo.js';
import { escolherModelo } from './ia.module.js';

function config(valores: Record<string, string>): ConfigService {
  return { get: (chave: string) => valores[chave] } as unknown as ConfigService;
}

describe('escolherModelo (IA_PROVEDOR)', () => {
  it('falso devolve o FalsoModelo, sem precisar de chave', () => {
    expect(escolherModelo(config({ IA_PROVEDOR: 'falso' }))).toBeInstanceOf(
      FalsoModelo,
    );
  });

  it('padrão é anthropic', () => {
    const modelo = escolherModelo(
      config({ VIC_ANTHROPIC_API_KEY: 'chave-de-teste' }),
    );
    expect(modelo).toBeInstanceOf(AnthropicModelo);
  });

  it('valor desconhecido falha na partida com mensagem clara', () => {
    expect(() => escolherModelo(config({ IA_PROVEDOR: 'gpt' }))).toThrow(
      'IA_PROVEDOR inválido: "gpt". Use um destes: anthropic, falso.',
    );
  });
});
