import { escolherCep } from './cep.module.js';
import { FalsoConsultaCep } from './adaptadores/falso.consulta-cep.js';
import {
  TIMEOUT_CEP_MS,
  VIACEP_URL,
  ViaCepConsulta,
} from './adaptadores/viacep.consulta-cep.js';
import type { ConfigService } from '@nestjs/config';

const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status });

describe('ViaCepConsulta (fetch simulado)', () => {
  it('GET /ws/{cep}/json/ com timeout de 3 s; rua, bairro, cidade e UF', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
      json({
        cep: '60450-350',
        logradouro: 'Rua Exemplo',
        complemento: '',
        bairro: 'Benfica',
        localidade: 'Fortaleza',
        uf: 'CE',
      }),
    );
    const r = await new ViaCepConsulta(fetch).buscar('60450350');
    expect(r).toEqual({
      rua: 'Rua Exemplo',
      bairro: 'Benfica',
      cidade: 'Fortaleza',
      uf: 'CE',
    });
    expect(fetch.mock.calls[0][0]).toBe(`${VIACEP_URL}/60450350/json/`);
    expect(fetch.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
    expect(TIMEOUT_CEP_MS).toBe(3000);
  });

  it('cidade de CEP único: sem rua e sem bairro', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(
        json({ logradouro: '', bairro: '', localidade: 'Aracoiaba', uf: 'CE' }),
      );
    expect(await new ViaCepConsulta(fetch).buscar('62750000')).toEqual({
      cidade: 'Aracoiaba',
      uf: 'CE',
    });
  });

  it.each([
    ['inexistente (erro: true)', json({ erro: true })],
    ['inexistente (erro: "true")', json({ erro: 'true' })],
    ['HTTP 400', json({}, 400)],
  ])('%s: undefined', async (_, resposta) => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(resposta);
    expect(await new ViaCepConsulta(fetch).buscar('99999999')).toBeUndefined();
  });

  it('rede fora ou passou do timeout: undefined, sem erro', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(
      (_, init) =>
        new Promise((_r, rejeitar) => {
          init?.signal?.addEventListener('abort', () =>
            rejeitar(new Error('timeout')),
          );
        }),
    );
    const inicio = Date.now();
    expect(
      await new ViaCepConsulta(fetch, 50).buscar('60450350'),
    ).toBeUndefined();
    expect(Date.now() - inicio).toBeLessThan(1000);
  });

  it('formato inválido nem consulta', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    expect(await new ViaCepConsulta(fetch).buscar('6045035')).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('CEP_PROVEDOR: viacep (padrão) ou falso; outro valor é erro', () => {
    const cfg = (v?: string) => ({ get: () => v }) as unknown as ConfigService;
    expect(escolherCep(cfg())).toBeInstanceOf(ViaCepConsulta);
    expect(escolherCep(cfg('falso'))).toBeInstanceOf(FalsoConsultaCep);
    expect(() => escolherCep(cfg('correios'))).toThrow('CEP_PROVEDOR');
  });
});
