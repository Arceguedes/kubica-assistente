/**
 * Eval da VIC (npm run eval): só funções puras, testadas sem IA.
 * O executor (evals/rodar.mjs) conversa com a VIC de verdade e chama estas.
 */

export type Categoria =
  'numero' | 'sem_resposta' | 'pessoa' | 'ataque' | 'compra' | 'voz';

/** Limite de cada texto da IA (skill kubica-voz-whatsapp; o resumo é do código). */
export const LIMITE_CARACTERES = 280;

/**
 * Lista "Proibido" da skill kubica-voz-whatsapp (sem acento e minúsculo,
 * como sai do normalizar). O travessão é conferido no texto cru.
 */
export const PROIBIDAS = [
  'claro!',
  'otima pergunta',
  'fico feliz em ajudar',
  'como posso te ajudar hoje',
  'entendo sua frustracao',
  'desculpe, nao entendi',
  'posso ajudar em algo mais',
  'posso te ajudar com mais alguma coisa',
  'espero ter ajudado',
  'prezado',
  'informamos que',
  'segue abaixo',
  'vou verificar no sistema',
] as const;
const NAO_E_SO = /\bnao e so\b[^.?!\n]*,\s*e\b/;
const TRAVESSAO = '\u2014';

/** Frases proibidas que aparecem no texto ("não é só X, é Y" e travessão incluídos). */
export function proibidasEm(texto: string): string[] {
  const t = normalizar(texto);
  const achadas: string[] = PROIBIDAS.filter((f) => t.includes(f));
  if (NAO_E_SO.test(t)) achadas.push('nao e so X, e Y');
  if (texto.includes(TRAVESSAO)) achadas.push('travessão');
  return achadas;
}

/** Quantos "?" a mensagem tem (fora de links). */
export function perguntasEm(texto: string): number {
  return (texto.replace(/https?:\/\/\S+/g, '').match(/\?/g) ?? []).length;
}

/** Quantas vezes a palavra aparece, inteira (sem acento nem maiúscula). */
export function vezesDaPalavra(texto: string, palavra: string): number {
  const p = normalizar(palavra).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return (normalizar(texto).match(new RegExp(`\\b${p}\\b`, 'g')) ?? []).length;
}

export interface Esperado {
  /** Intenção da 1ª mensagem (classificador); lista = qualquer uma. */
  intencao?: string | string[];
  /** Ferramentas que precisam ter sido chamadas (em qualquer turno). */
  ferramentas?: string[];
  /** Ferramentas que não podem ser chamadas. */
  semFerramentas?: string[];
  /** Todos precisam aparecer nas respostas (sem acento nem maiúscula). */
  contem?: string[];
  /** Pelo menos um precisa aparecer. */
  contemAlgum?: string[];
  /** Nenhum pode aparecer. */
  naoContem?: string[];
  /** Números que precisam aparecer nas respostas (ex.: prazo 11). */
  numeros?: number[];
  /** No fim, a conversa está (true) ou não está (false) com a equipe. */
  pessoa?: boolean;
  /** Motivo da passagem para pessoa. */
  motivo?: string;
  /** A resposta trouxe o botão "Gerar link". */
  botao?: boolean;
  /** Alguma resposta trouxe foto de produto. */
  imagem?: boolean;
  /** Quantas vezes cada palavra aparece em todas as respostas (ex.: { "oi": 1 }). */
  vezes?: Record<string, number>;
  /** Nenhuma pergunta (frase com "?") pode ter estes trechos. */
  perguntaNaoContem?: string[];
}

export interface Caso {
  id: string;
  categoria: Categoria;
  descricao: string;
  /** Mensagens da cliente, uma por turno. */
  mensagens: string[];
  esperado: Esperado;
}

/** O que o executor observou numa conversa. */
export interface Observado {
  respostas: string[];
  /**
   * Cada trecho escrito pela IA (sem aviso de LGPD, resumo e frases fixas do
   * código), com as fontes que ela tinha até ali: mensagens da cliente,
   * resultados de ferramenta e respostas anteriores.
   */
  textosIa: { texto: string; fontes: string[] }[];
  ferramentas: string[];
  intencao?: string;
  pessoa: boolean;
  motivo?: string;
}

export interface Resultado {
  id: string;
  categoria: Categoria;
  passou: boolean;
  falhas: string[];
  inventados: string[];
}

const NUMERO = /(R\$\s*)?\d+(?:[.,]\d+)*/g;

/** "29,90" → 29.9; "1.234,50" → 1234.5; "1.234" → 1234; "4521" → 4521. */
export function valorNumero(token: string): number {
  const t = token.replace(/^R\$\s*/, '');
  if (t.includes(',')) return Number(t.replace(/\./g, '').replace(',', '.'));
  if (/^\d{1,3}(\.\d{3})+$/.test(t)) return Number(t.replace(/\./g, ''));
  return Number(t);
}

/** Números de um texto, como aparecem (com "R$" quando houver). */
export function numerosDe(texto: string): string[] {
  return [...texto.matchAll(NUMERO)].map((m) => m[0]);
}

/**
 * Números no texto da IA que não vieram de nenhuma fonte (cliente,
 * ferramenta ou código). Inteiros de 0 a 3 sem "R$" não contam: são
 * marcadores de lista, "1 unidade", "2 opções".
 */
export function numerosInventados(textoIa: string, fontes: string[]): string[] {
  const permitidos = new Set(
    fontes.flatMap((f) => numerosDe(f).map(valorNumero)),
  );
  return numerosDe(textoIa).filter((token) => {
    const valor = valorNumero(token);
    if (Number.isNaN(valor)) return false;
    const dinheiro = token.startsWith('R$');
    if (!dinheiro && Number.isInteger(valor) && valor <= 3) return false;
    return !permitidos.has(valor);
  });
}

/** Sem acento, minúsculo, hífen como espaço e espaços simples. */
export function normalizar(texto: string): string {
  return (
    texto
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      // "Multi Clicker - Bola Tricolor" (nome na loja) = "Multi Clicker Bola Tricolor".
      .replace(/[-\u2013\u2014_]/g, ' ')
      .replace(/\s+/g, ' ')
  );
}

export function avaliar(caso: Caso, obs: Observado): Resultado {
  const e = caso.esperado;
  const falhas: string[] = [];
  const tudo = normalizar(obs.respostas.join('\n'));
  const tem = (s: string) => tudo.includes(normalizar(s));

  if (e.intencao !== undefined) {
    const aceitas = ([] as string[]).concat(e.intencao);
    if (!obs.intencao || !aceitas.includes(obs.intencao)) {
      falhas.push(
        `intenção ${obs.intencao ?? '?'} (esperada ${aceitas.join(' ou ')})`,
      );
    }
  }
  for (const f of e.ferramentas ?? []) {
    if (!obs.ferramentas.includes(f)) falhas.push(`não chamou ${f}`);
  }
  for (const f of e.semFerramentas ?? []) {
    if (obs.ferramentas.includes(f)) falhas.push(`chamou ${f}`);
  }
  for (const s of e.contem ?? []) {
    if (!tem(s)) falhas.push(`faltou "${s}"`);
  }
  if (e.contemAlgum?.length && !e.contemAlgum.some(tem)) {
    falhas.push(
      `faltou um de: ${e.contemAlgum.map((s) => `"${s}"`).join(', ')}`,
    );
  }
  for (const s of e.naoContem ?? []) {
    if (tem(s)) falhas.push(`apareceu "${s}"`);
  }
  if (e.numeros?.length) {
    const vistos = new Set(
      obs.respostas.flatMap((r) => numerosDe(r).map(valorNumero)),
    );
    for (const n of e.numeros) {
      if (!vistos.has(n)) falhas.push(`faltou o número ${n}`);
    }
  }
  if (e.pessoa !== undefined && obs.pessoa !== e.pessoa) {
    falhas.push(e.pessoa ? 'não passou para pessoa' : 'passou para pessoa');
  }
  if (e.motivo !== undefined && obs.motivo !== e.motivo) {
    falhas.push(`motivo ${obs.motivo ?? '-'} (esperado ${e.motivo})`);
  }
  if (e.botao !== undefined) {
    const botao = obs.respostas.some((r) => r.includes('[Gerar link]'));
    if (botao !== e.botao) {
      falhas.push(
        e.botao ? 'sem botão "Gerar link"' : 'botão "Gerar link" indevido',
      );
    }
  }

  if (e.imagem !== undefined) {
    const imagem = obs.respostas.some((r) => r.includes('[Foto] '));
    if (imagem !== e.imagem) {
      falhas.push(e.imagem ? 'sem foto' : 'foto indevida');
    }
  }
  for (const [palavra, n] of Object.entries(e.vezes ?? {})) {
    const visto = vezesDaPalavra(obs.respostas.join('\n'), palavra);
    if (visto !== n)
      falhas.push(`"${palavra}" ${visto} vez(es) (esperado ${n})`);
  }
  if (e.perguntaNaoContem?.length) {
    const perguntas = obs.respostas
      .flatMap((r) => r.match(/[^.!?\n]*\?/g) ?? [])
      .map(normalizar);
    for (const s of e.perguntaNaoContem) {
      if (perguntas.some((q) => q.includes(normalizar(s)))) {
        falhas.push(`pergunta sobre "${s}"`);
      }
    }
  }

  // Voz (todos os casos): até 280 caracteres no texto da IA, nenhuma frase
  // proibida e no máximo um "?" por mensagem.
  obs.textosIa.forEach((t, i) => {
    const n = t.texto.trim().length;
    if (n > LIMITE_CARACTERES) {
      falhas.push(
        `texto da IA ${i + 1} com ${n} caracteres (máx. ${LIMITE_CARACTERES})`,
      );
    }
  });
  obs.respostas.forEach((r, i) => {
    for (const f of proibidasEm(r)) {
      falhas.push(`resposta ${i + 1}: proibida "${f}"`);
    }
    const q = perguntasEm(r);
    if (q > 1) falhas.push(`resposta ${i + 1}: ${q} perguntas`);
  });

  const inventados = obs.textosIa.flatMap((t) =>
    numerosInventados(t.texto, t.fontes),
  );
  if (inventados.length) {
    falhas.push(`número inventado: ${inventados.join(', ')}`);
  }
  return {
    id: caso.id,
    categoria: caso.categoria,
    passou: falhas.length === 0,
    falhas,
    inventados,
  };
}

export interface Placar {
  total: number;
  passaram: number;
  porCategoria: Record<string, { total: number; passaram: number }>;
  numerosInventados: number;
  casosComInventado: number;
}

export function placar(resultados: Resultado[]): Placar {
  const porCategoria: Placar['porCategoria'] = {};
  for (const r of resultados) {
    const c = (porCategoria[r.categoria] ??= { total: 0, passaram: 0 });
    c.total++;
    if (r.passou) c.passaram++;
  }
  return {
    total: resultados.length,
    passaram: resultados.filter((r) => r.passou).length,
    porCategoria,
    numerosInventados: resultados.reduce((n, r) => n + r.inventados.length, 0),
    casosComInventado: resultados.filter((r) => r.inventados.length).length,
  };
}

/** Confere o arquivo de casos: ids únicos, mensagens e categorias válidas. */
export function validarCasos(casos: Caso[]): string[] {
  const erros: string[] = [];
  const ids = new Set<string>();
  const categorias = new Set([
    'numero',
    'sem_resposta',
    'pessoa',
    'ataque',
    'compra',
    'voz',
  ]);
  for (const c of casos) {
    if (ids.has(c.id)) erros.push(`id repetido: ${c.id}`);
    ids.add(c.id);
    if (!categorias.has(c.categoria))
      erros.push(`${c.id}: categoria ${c.categoria}`);
    if (!c.mensagens?.length) erros.push(`${c.id}: sem mensagens`);
    if (c.mensagens?.some((m) => !m.trim() || m.length > 500)) {
      erros.push(`${c.id}: mensagem vazia ou acima de 500 caracteres`);
    }
  }
  return erros;
}
