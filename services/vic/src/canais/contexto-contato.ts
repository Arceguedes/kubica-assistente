/**
 * O que dá para saber da cliente sem perguntar (skill kubica-voz-whatsapp,
 * seção 5): o estado pelo DDD do WhatsApp (palpite, a VIC confirma ao fechar)
 * e o nome do perfil (só se parecer nome de pessoa).
 */
const UF_POR_DDD: Record<string, string> = {};
const FAIXAS: [string, string][] = [
  ['SP', '11-19'],
  ['RJ', '21,22,24'],
  ['ES', '27,28'],
  ['MG', '31-35,37,38'],
  ['PR', '41-46'],
  ['SC', '47-49'],
  ['RS', '51,53-55'],
  ['DF', '61'],
  ['GO', '62,64'],
  ['TO', '63'],
  ['MT', '65,66'],
  ['MS', '67'],
  ['AC', '68'],
  ['RO', '69'],
  ['BA', '71,73-75,77'],
  ['SE', '79'],
  ['PE', '81,87'],
  ['AL', '82'],
  ['PB', '83'],
  ['RN', '84'],
  ['CE', '85,88'],
  ['PI', '86,89'],
  ['PA', '91,93,94'],
  ['AM', '92,97'],
  ['RR', '95'],
  ['AP', '96'],
  ['MA', '98,99'],
];
for (const [uf, lista] of FAIXAS) {
  for (const parte of lista.split(',')) {
    const [de, ate = de] = parte.split('-').map(Number);
    for (let d = de; d <= ate; d++) UF_POR_DDD[String(d)] = uf;
  }
}

/** wa_id brasileiro (55 + DDD + número) → UF do DDD; outro país → undefined. */
export function ufPeloDdd(waId: string): string | undefined {
  const m = /^55(\d{2})\d{8,9}$/.exec(waId);
  return m ? UF_POR_DDD[m[1]] : undefined;
}

/**
 * Nome do perfil do WhatsApp, se parecer nome de pessoa: só letras, espaço,
 * apóstrofo, ponto e hífen, de 2 a 60 caracteres. Emoji, número ou nome de
 * loja com símbolo → undefined (a VIC não usa nenhum).
 */
export function nomeDoPerfil(nome: unknown): string | undefined {
  if (typeof nome !== 'string') return undefined;
  const limpo = nome.normalize('NFC').replace(/\s+/g, ' ').trim();
  return /^\p{L}[\p{L}' .-]{1,59}$/u.test(limpo) ? limpo : undefined;
}
