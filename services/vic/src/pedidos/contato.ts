import { UFS } from '../ferramentas/consultar-prazo.js';

const EMAIL = /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/;
const NOME = /^[\p{L}][\p{L}' .-]{0,59}$/u;

/** E-mail válido em minúsculas, ou undefined. */
export function validarEmail(valor: unknown): string | undefined {
  if (typeof valor !== 'string') return undefined;
  const email = valor.trim().toLowerCase();
  return email.length <= 254 && EMAIL.test(email) ? email : undefined;
}

/** Nome ou sobrenome: só letras, espaço, apóstrofo, ponto e hífen; até 60. */
export function validarNome(valor: unknown): string | undefined {
  if (typeof valor !== 'string') return undefined;
  const nome = valor.trim().replace(/\s+/g, ' ');
  return NOME.test(nome) ? nome : undefined;
}

export function validarUf(valor: unknown): string | undefined {
  if (typeof valor !== 'string') return undefined;
  const uf = valor.trim().toUpperCase();
  return (UFS as readonly string[]).includes(uf) ? uf : undefined;
}

/**
 * "Ana Maria Souza" → nome "Ana", sobrenome "Maria Souza".
 * Uma palavra só: sem sobrenome (a VIC pergunta).
 */
export function separarNome(completo: unknown): {
  nome?: string;
  sobrenome?: string;
} {
  if (typeof completo !== 'string') return {};
  const [nome, ...resto] = completo.trim().split(/\s+/).filter(Boolean);
  return { nome, sobrenome: resto.length ? resto.join(' ') : undefined };
}
