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

/** JSON dos argumentos para log: campos pessoais viram "***" (e-mail mascarado). */
export function mascararArgumentos(
  argumentos: Record<string, unknown>,
  camposPessoais: readonly string[],
): string {
  const copia: Record<string, unknown> = { ...argumentos };
  for (const campo of camposPessoais) {
    if (copia[campo] === undefined) continue;
    copia[campo] =
      typeof copia[campo] === 'string' && copia[campo].includes('@')
        ? mascararEmail(copia[campo])
        : '***';
  }
  return mascararTelefones(JSON.stringify(copia));
}
