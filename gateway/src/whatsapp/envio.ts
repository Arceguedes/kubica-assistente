/**
 * Porta de envio: a única coisa que muda entre os canais do gateway.
 * whatsapp → Graph API (GraphApi); demo → caixa de saída que a página /demo
 * lê (DemoEnvio). Atendimento, VIC, roteador e eventos são os mesmos.
 */
export type CanalGateway = 'whatsapp' | 'demo';

export const CANAIS_GATEWAY: readonly CanalGateway[] = ['whatsapp', 'demo'];

/** Formato do contato em cada canal (igual ao da VIC). */
export const CONTATO_POR_CANAL: Record<CanalGateway, RegExp> = {
  whatsapp: /^\d{8,20}$/,
  demo: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
};

export interface Botao {
  id: string;
  titulo: string;
}

/** Foto de produto (URL https pública) com legenda. */
export interface Imagem {
  url: string;
  legenda: string;
}

/** Botão que abre um endereço (ex.: wa.me do WhatsApp humano). */
export interface Link {
  titulo: string;
  url: string;
}

export interface Envio {
  enviarTexto(para: string, texto: string): Promise<boolean>;
  enviarBotoes(para: string, corpo: string, botoes: Botao[]): Promise<boolean>;
  enviarImagem(para: string, imagem: Imagem): Promise<boolean>;
  enviarLink(para: string, corpo: string, link: Link): Promise<boolean>;
  marcarLida(mensagemId: string): Promise<boolean>;
}

export function canalValido(canal: string): canal is CanalGateway {
  return (CANAIS_GATEWAY as readonly string[]).includes(canal);
}
