/** Frases fixas, ditas pelo código (nunca geradas pela IA). Valem para todos os agentes. */
export const FRASE_PASSAGEM_HEX =
  'Isso é com a HEX, nossa orçamentista. Vou te passar pra ela!';
export const FRASE_EQUIPE = 'Vou chamar a equipe da Kubica para te ajudar.';
/** Orçamento personalizado enquanto a HEX não existe (HEX_ATIVA=false). */
export const FRASE_ORCAMENTO =
  'Orçamento personalizado a gente faz direto com a equipe, em outro número ❤️\nSe puder, já manda lá a referência (foto ou desenho), a quantidade e a data do evento. Agiliza muito!';
/** Botão do FRASE_ORCAMENTO (wa.me/WHATSAPP_HUMANO). Até 20 caracteres no WhatsApp. */
export const TITULO_BOTAO_EQUIPE = 'Falar com a equipe';

/**
 * Começo da 1ª mensagem de toda conversa, pelo código (nunca pela IA). Sem
 * "assistente virtual" e sem aviso de dados: a Vic diz que é assistente
 * virtual se perguntarem, e fala de privacidade só se perguntarem.
 */
export const APRESENTACAO = 'Oi! Aqui é a Vic, do atendimento da Kubica.';
export const PERGUNTA_INICIAL = 'O que você tá procurando?';
/** Resposta sobre privacidade (só quando a pessoa pergunta). */
export const FRASE_PRIVACIDADE =
  'Uso seus dados só para o seu pedido, e mais nada.';

/** Mensagens do pagamento, montadas pelo código. */
export const fraseLink = (url: string) =>
  `Pronto! Aqui está o link para pagar: ${url}`;
export const FRASE_PAGO =
  'Pagamento recebido! Seu pedido já está com a equipe da Kubica.';
/** Clique em "Gerar link" num resumo que não vale mais (1 linha, sem equipe). */
export const FRASE_RESUMO_VENCIDO =
  'Esse resumo venceu. Quer que eu monte um novo pra você?';
export const FRASE_PRECO_MUDOU =
  'O preço ou o estoque mudou desde o resumo. Quer que eu monte um novo pra você?';
/** Falha passageira ao gerar o link: a cliente toca de novo. */
export const FRASE_LINK_FALHOU =
  'Não consegui gerar o link agora. Toca no botão de novo daqui a pouco?';
