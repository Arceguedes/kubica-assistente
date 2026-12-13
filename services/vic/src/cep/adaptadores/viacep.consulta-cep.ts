import { Logger } from '@nestjs/common';
import { ConsultaCep, type EnderecoCep } from '../consulta-cep.js';

export const VIACEP_URL = 'https://viacep.com.br/ws';
/** Espera máxima pela resposta do ViaCEP. */
export const TIMEOUT_CEP_MS = 3000;

interface RespostaViaCep {
  logradouro?: string;
  bairro?: string;
  localidade?: string;
  uf?: string;
  erro?: boolean | string;
}

/**
 * ViaCEP (https://viacep.com.br): GET /ws/{8 dígitos}/json/. Conferido na
 * página do serviço: sucesso traz logradouro, bairro, localidade e uf (todos
 * texto); CEP de formato válido que não existe volta com "erro": "true"
 * (o tipo não está documentado, aceitamos boolean ou texto); formato
 * inválido é HTTP 400. Sem chave nem User-Agent exigido; uso massivo pode
 * ser bloqueado, então só consulta CEP que a cliente mandou.
 */
export class ViaCepConsulta extends ConsultaCep {
  readonly nome = 'viacep';
  private readonly logger = new Logger('ViaCEP');

  constructor(
    private readonly fetchFn: typeof fetch = fetch,
    private readonly timeoutMs = TIMEOUT_CEP_MS,
  ) {
    super();
  }

  async buscar(cep: string): Promise<EnderecoCep | undefined> {
    if (!/^\d{8}$/.test(cep)) return undefined;
    try {
      const r = await this.fetchFn(`${VIACEP_URL}/${cep}/json/`, {
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!r.ok) {
        this.logger.warn(`ViaCEP HTTP ${r.status}`);
        return undefined;
      }
      const d = (await r.json()) as RespostaViaCep;
      if (d.erro === true || d.erro === 'true') return undefined;
      const cidade = d.localidade?.trim();
      const uf = d.uf?.trim().toUpperCase();
      if (!cidade || !uf) return undefined;
      return {
        ...(d.logradouro?.trim() ? { rua: d.logradouro.trim() } : {}),
        ...(d.bairro?.trim() ? { bairro: d.bairro.trim() } : {}),
        cidade,
        uf,
      };
    } catch (err) {
      this.logger.warn(
        `ViaCEP falhou: ${err instanceof Error ? err.message : 'erro'}`,
      );
      return undefined;
    }
  }
}
