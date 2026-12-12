/** Frases fixas, ditas pelo código (nunca geradas pela IA). Valem para todos os agentes. */
export const FRASE_PASSAGEM_HEX =
  'Isso é com a HEX, nossa orçamentista. Vou te passar pra ela!';
export const FRASE_EQUIPE = 'Vou chamar a equipe da Kubica para te ajudar.';
/** Vai pelo código na 1ª resposta de toda conversa (LGPD), nunca pela IA. */
export const AVISO_LGPD =
  'Oi! Eu sou a VIC, assistente virtual da Kubica. Uso seus dados só para este atendimento.';

/** Mensagens do pagamento, montadas pelo código. */
export const fraseLink = (url: string) =>
  `Pronto! Aqui está o link para pagar: ${url}`;
export const FRASE_PAGO =
  'Pagamento recebido! Seu pedido já está com a equipe da Kubica.';

/** Única pergunta depois de uma recusa (nunca puxa assunto de compra). */
export const FRASE_MAIS_AJUDA = 'Posso te ajudar com mais alguma coisa?';
