import type { Mensagem } from './modelo-linguagem.js';

/**
 * Checagem do texto da IA antes de ir para a cliente (laço de ferramentas)
 * e no eval: número que não veio de nenhuma fonte, preço "de X por X",
 * correção à vista ("Corrigindo: ...") e descrição de foto (a IA não vê fotos).
 */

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

const DE_POR =
  /\bde\s+(R\$\s*\d+(?:[.,]\d+)*)\s+por\s+(R\$\s*\d+(?:[.,]\d+)*)/gi;
const CORRECAO =
  /\b(corrigindo|correção|corrijo|me enganei|errei|na verdade o preço)\b/i;
const FOTO =
  /\b(pela|pelas|na|nas|da|das)\s+(foto|fotos|imagem|imagens)\b|\bvi na foto\b|\bpela foto\b/i;

/** Problemas do texto; vazio = pode ir para a cliente. */
export function problemasDoTexto(texto: string, fontes: string[]): string[] {
  const problemas: string[] = [];
  const inventados = numerosInventados(texto, fontes);
  if (inventados.length) {
    problemas.push(`número sem fonte: ${inventados.join(', ')}`);
  }
  // Promoção de verdade tem o preço cheio maior: "de X por X" (ou menor) é erro.
  for (const m of texto.matchAll(DE_POR)) {
    if (valorNumero(m[1]) <= valorNumero(m[2])) {
      problemas.push(`preço "de ${m[1]} por ${m[2]}"`);
    }
  }
  if (CORRECAO.test(texto)) problemas.push('correção no texto');
  if (FOTO.test(texto)) problemas.push('descreve foto');
  return problemas;
}

/** Tudo o que a IA tinha como fonte: mensagens, respostas e ferramentas. */
export function fontesDasMensagens(mensagens: Mensagem[]): string[] {
  return mensagens.flatMap((m) =>
    m.partes.flatMap((p) =>
      p.tipo === 'texto'
        ? [p.texto]
        : p.tipo === 'resultado_ferramenta'
          ? [p.conteudo]
          : [],
    ),
  );
}

interface OpcaoBusca {
  nome: string;
  preco?: string;
  variacoes?: { nome: string; preco: string }[];
}

/**
 * Versão montada pelo código quando a IA erra duas vezes: a última lista do
 * buscar_produtos (nome e preço como vieram); sem lista, undefined.
 */
export function versaoDoCodigo(mensagens: Mensagem[]): string | undefined {
  for (const m of [...mensagens].reverse()) {
    for (const p of [...m.partes].reverse()) {
      if (p.tipo !== 'resultado_ferramenta' || p.erro) continue;
      let dados: { produtos?: OpcaoBusca[]; alternativas?: OpcaoBusca[] };
      try {
        dados = JSON.parse(p.conteudo) as typeof dados;
      } catch {
        continue;
      }
      const lista = dados.produtos?.length
        ? dados.produtos
        : dados.alternativas;
      if (!lista?.length) continue;
      const linhas = lista.map((o) => {
        if (o.preco) return `*${o.nome}*: ${o.preco}`;
        const vs = o.variacoes ?? [];
        return vs.length === 1
          ? `*${o.nome}*: ${vs[0].preco}`
          : `*${o.nome}*: ${vs.map((v) => `${v.nome} ${v.preco}`).join('; ')}`;
      });
      return [...linhas, 'Gostaria de levar alguma destas opções?'].join('\n');
    }
  }
  return undefined;
}
