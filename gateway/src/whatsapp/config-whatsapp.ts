import type { ConfigService } from '@nestjs/config';

/** Versão usada quando WHATSAPP_API_VERSION está vazio (igual ao .env.example). */
export const VERSAO_PADRAO = 'v23.0';

export interface ConfigWhatsapp {
  token?: string;
  phoneNumberId?: string;
  versao: string;
  vicUrl: string;
  canalToken?: string;
}

/**
 * Variáveis que o gateway lê para responder. META_TOKEN e
 * META_PHONE_NUMBER_ID (nomes antigos do .env.example) também valem.
 */
export function lerConfigWhatsapp(config: ConfigService): ConfigWhatsapp {
  const get = (k: string) => config.get<string>(k)?.trim() || undefined;
  return {
    token: get('WHATSAPP_TOKEN') ?? get('META_TOKEN'),
    phoneNumberId:
      get('WHATSAPP_PHONE_NUMBER_ID') ?? get('META_PHONE_NUMBER_ID'),
    versao: get('WHATSAPP_API_VERSION') ?? VERSAO_PADRAO,
    vicUrl: (get('VIC_URL') ?? 'http://127.0.0.1:3001').replace(/\/+$/, ''),
    canalToken: get('CANAL_TOKEN'),
  };
}
