/**
 * Frases fixas, ditas pelo código (nunca geradas pela IA). Valem para todos
 * os agentes. Tom cordial (skill kubica-voz-whatsapp, 3.3): ao pedir algo,
 * "poderia" e "por favor"; fala como equipe ("podemos", "nos", "lhe"); a
 * pergunta do fim é convite, nunca cobrança; sem bastidores.
 */
export const FRASE_PASSAGEM_HEX =
  'Isso é com a HEX, nossa orçamentista. Já vou lhe passar pra ela!';
export const FRASE_EQUIPE =
  'Vou chamar a equipe da Kubica para lhe ajudar, só um instante, por favor.';
/** Orçamento personalizado enquanto a HEX não existe (HEX_ATIVA=false). */
export const FRASE_ORCAMENTO =
  'Orçamento personalizado a gente faz direto com a equipe, em outro número ❤️\nSe puder, por favor, envie por lá a referência (foto ou desenho), a quantidade e a data do evento. Agiliza muito!';
/** Botão do FRASE_ORCAMENTO (wa.me/WHATSAPP_HUMANO). Até 20 caracteres no WhatsApp. */
export const TITULO_BOTAO_EQUIPE = 'Falar com a equipe';

/**
 * Começo da 1ª mensagem de toda conversa, pelo código (nunca pela IA). Sem
 * "assistente virtual" e sem aviso de dados: a Vic diz que é assistente
 * virtual se perguntarem, e fala de privacidade só se perguntarem.
 */
export const APRESENTACAO = 'Oi! Aqui é a Vic, do atendimento da Kubica.';
export const PERGUNTA_INICIAL = 'Como podemos lhe ajudar hoje?';
/** Perguntou se a Vic é robô, IA ou pessoa (só isso): resposta fixa, sem IA. */
export const FRASE_ROBO =
  'Sou a assistente virtual da Kubica ❤️ Posso te ajudar com produtos, pedidos e entregas. Como podemos lhe ajudar?';
/** Resposta sobre privacidade (só quando a pessoa pergunta). */
export const FRASE_PRIVACIDADE =
  'Usamos seus dados só para o seu pedido, e mais nada.';

/** Pedido dos dados, numa mensagem só, depois que a cliente escolhe. */
export const PEDIDO_DE_DADOS =
  'Pra finalizar, poderia me informar seu nome completo e e-mail? E o endereço com CEP, se não for para retirada.';
/** Faltou algum dado: "Falta só o número, poderia me informar?". */
export const fraseFaltaDado = (dados: string[]) =>
  `Falta só ${juntarComE(dados)}, poderia me informar?`;
/** Dúvida se é o produto que a cliente procura. */
export const FRASE_CONFIRMAR_PRODUTO =
  'Consegue nos confirmar se é este produto mesmo que você procura? Podemos enviar uma foto para confirmar.';
/** Legenda da foto do produto (a própria imagem fala com a cliente). */
export const legendaDaFoto = (produto: string) =>
  `Aqui está a foto do ${produto}. Gostaria de levar uma unidade?`;

/** Mensagens do pagamento, montadas pelo código. */
export const fraseLink = (url: string) =>
  `Prontinho! Aqui está o link para pagamento: ${url}`;
export const FRASE_PAGO =
  'Pagamento recebido! Obrigada pela compra! Seu pedido já está com a equipe da Kubica.';
/** Clique em "Gerar link" num resumo que não vale mais (1 linha, sem equipe). */
export const FRASE_RESUMO_VENCIDO =
  'Esse resumo expirou. Gostaria que a gente montasse um novo?';
export const FRASE_PRECO_MUDOU =
  'O preço ou o estoque mudou desde o resumo. Gostaria que a gente montasse um novo?';
/** Falha passageira ao gerar o link: a cliente toca de novo. */
export const FRASE_LINK_FALHOU =
  'Tivemos um probleminha agora. Poderia tocar no botão de novo daqui a pouco, por favor?';

/** "a", "a e b", "a, b e c". */
export function juntarComE(itens: string[]): string {
  if (itens.length <= 1) return itens.join('');
  return `${itens.slice(0, -1).join(', ')} e ${itens.at(-1)}`;
}
