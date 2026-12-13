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

/** Nome de cada estado (o rascunho da Nuvemshop usa o nome em province). */
export const NOMES_UF: Record<string, string> = {
  AC: 'Acre',
  AL: 'Alagoas',
  AP: 'Amapá',
  AM: 'Amazonas',
  BA: 'Bahia',
  CE: 'Ceará',
  DF: 'Distrito Federal',
  ES: 'Espírito Santo',
  GO: 'Goiás',
  MA: 'Maranhão',
  MT: 'Mato Grosso',
  MS: 'Mato Grosso do Sul',
  MG: 'Minas Gerais',
  PA: 'Pará',
  PB: 'Paraíba',
  PR: 'Paraná',
  PE: 'Pernambuco',
  PI: 'Piauí',
  RJ: 'Rio de Janeiro',
  RN: 'Rio Grande do Norte',
  RS: 'Rio Grande do Sul',
  RO: 'Rondônia',
  RR: 'Roraima',
  SC: 'Santa Catarina',
  SP: 'São Paulo',
  SE: 'Sergipe',
  TO: 'Tocantins',
};

const sem = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** Sigla do estado ("ce", "CE" ou "Ceará" → "CE"), ou undefined. */
export function validarUf(valor: unknown): string | undefined {
  if (typeof valor !== 'string') return undefined;
  const uf = valor.trim().toUpperCase();
  if ((UFS as readonly string[]).includes(uf)) return uf;
  const nome = sem(valor.trim());
  return Object.keys(NOMES_UF).find((s) => sem(NOMES_UF[s]) === nome);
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
