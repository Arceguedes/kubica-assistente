/** "5585999991234" → "5585*******34". Nunca devolve o valor inteiro. */
export function mascarar(valor: string | null | undefined): string {
  if (!valor) return '';
  const digitos = valor.replace(/\D/g, '');
  if (digitos.length < 6) return '***';
  return (
    digitos.slice(0, 4) + '*'.repeat(digitos.length - 6) + digitos.slice(-2)
  );
}

/** Mascara qualquer sequência com cara de telefone ou wa_id dentro de um texto. */
export function mascararTelefones(texto: string): string {
  return texto.replace(/\+?\d[\d\s().-]{7,}\d/g, (trecho) => mascarar(trecho));
}
