/** wa_id/telefone no log: "5585*******34". Curto demais: "***". */
export function mascararWaId(valor: string | undefined): string {
  const d = (valor ?? '').replace(/\D/g, '');
  if (d.length < 8) return '***';
  return `${d.slice(0, 4)}${'*'.repeat(d.length - 6)}${d.slice(-2)}`;
}
