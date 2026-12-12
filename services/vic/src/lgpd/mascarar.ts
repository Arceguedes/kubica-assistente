/** "5585999991234" → "5585*******34". Nunca devolve o valor inteiro. */
export function mascarar(valor: string | null | undefined): string {
  if (!valor) return '';
  const digitos = valor.replace(/\D/g, '');
  if (digitos.length < 6) return '***';
  return (
    digitos.slice(0, 4) + '*'.repeat(digitos.length - 6) + digitos.slice(-2)
  );
}

/** "ana.silva@gmail.com" → "a***@g***.com". */
export function mascararEmail(email: string | null | undefined): string {
  if (!email) return '';
  const [local, dominio = ''] = email.split('@');
  const ponto = dominio.lastIndexOf('.');
  const fim = ponto > 0 ? dominio.slice(ponto) : '';
  return `${local.slice(0, 1)}***@${dominio.slice(0, 1)}***${fim}`;
}

const EMAIL = /[^\s"'<>@,;:]+@[^\s"'<>@,;:]+\.[a-z]{2,}/gi;
const TELEFONE = /\+?\d[\d\s().-]{7,}\d/g;

/** Mascara qualquer telefone, wa_id ou e-mail dentro de um texto. */
export function mascararTelefones(texto: string): string {
  return texto
    .replace(EMAIL, (e) => mascararEmail(e))
    .replace(TELEFONE, (trecho) => mascarar(trecho));
}

/** Campos de contato: sempre mascarados, venha o nome que vier no argumento. */
const CAMPO_CONTATO =
  /^(?:.*_)?(?:telefone|phone|celular|whatsapp|wa_?id|e_?mail|nome|nome_completo|sobrenome|contato)$/i;
/** Ids (produto, variação, pedido): nunca mascarados. */
const CAMPO_ID = /^(?:id|.*_id|.*Id)$/;

function mascararValor(
  chave: string,
  valor: unknown,
  pessoais: readonly string[],
): unknown {
  if (typeof valor === 'string') {
    if (pessoais.includes(chave) || CAMPO_CONTATO.test(chave)) {
      return valor.includes('@') ? mascararEmail(valor) : '***';
    }
    if (CAMPO_ID.test(chave)) return valor;
    // Texto livre: telefone ou e-mail digitado no meio sai mascarado.
    return mascararTelefones(valor);
  }
  if (Array.isArray(valor))
    return valor.map((v) => mascararValor(chave, v, pessoais));
  if (valor && typeof valor === 'object') {
    return Object.fromEntries(
      Object.entries(valor).map(([k, v]) => [k, mascararValor(k, v, pessoais)]),
    );
  }
  return valor;
}

/**
 * JSON dos argumentos para log: só campos de contato (telefone, wa_id,
 * e-mail, nome) são mascarados; ids de produto e variação ficam inteiros.
 */
export function mascararArgumentos(
  argumentos: Record<string, unknown>,
  camposPessoais: readonly string[],
): string {
  return JSON.stringify(mascararValor('', argumentos, camposPessoais));
}
