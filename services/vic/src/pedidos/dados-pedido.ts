import {
  separarNome,
  validarEmail,
  validarNome,
  validarUf,
} from './contato.js';

/** Endereço de entrega, já separado e conferido pelo código. */
export interface Endereco {
  cep: string;
  rua: string;
  numero: string;
  complemento?: string;
  bairro: string;
  cidade: string;
  uf: string;
}

/** O que a cliente já mandou (cada campo conferido; o que falta fica vazio). */
export interface DadosPedido {
  nome?: string;
  sobrenome?: string;
  email?: string;
  cep?: string;
  rua?: string;
  numero?: string;
  complemento?: string;
  bairro?: string;
  cidade?: string;
  uf?: string;
  retirada?: boolean;
}

/** Dados completos: contato e, se não for retirada, o endereço. */
export interface DadosCompletos {
  nome: string;
  sobrenome: string;
  email: string;
  retirada: boolean;
  entrega: Endereco | null;
}

/** Nome dos campos como a Vic pede para a cliente. */
export const ROTULOS: Record<keyof Omit<DadosPedido, 'retirada'>, string> = {
  nome: 'nome',
  sobrenome: 'sobrenome',
  email: 'e-mail',
  cep: 'CEP',
  rua: 'rua',
  numero: 'número',
  complemento: 'complemento',
  bairro: 'bairro',
  cidade: 'cidade',
  uf: 'estado',
};

const ENDERECO = ['cep', 'rua', 'numero', 'bairro', 'cidade', 'uf'] as const;

/** "60.160-230" ou "60160230" → "60160230"; outra coisa → undefined. */
export function validarCep(valor: unknown): string | undefined {
  if (typeof valor !== 'string' && typeof valor !== 'number') return undefined;
  const digitos = String(valor).replace(/\D/g, '');
  return /^\d{8}$/.test(digitos) ? digitos : undefined;
}

/** Texto de endereço: sem espaço sobrando, até 120 caracteres. */
function texto(valor: unknown, max = 120): string | undefined {
  if (typeof valor !== 'string' && typeof valor !== 'number') return undefined;
  const t = String(valor).trim().replace(/\s+/g, ' ');
  return t && t.length <= max ? t : undefined;
}

export interface Juncao {
  dados: DadosPedido;
  /** Campos mandados, mas inválidos (a Vic pede de novo). */
  invalidos: string[];
  /** Campos que ainda faltam. */
  faltando: string[];
}

/**
 * Junta o que já estava guardado com o que a IA separou agora. Cada campo é
 * conferido pelo código: e-mail, CEP (8 dígitos) e UF (sigla ou nome do
 * estado). Campo inválido não apaga o que já estava certo.
 */
export function juntarDados(
  antes: DadosPedido,
  novos: Record<string, unknown>,
): Juncao {
  const dados: DadosPedido = { ...antes };
  const invalidos: string[] = [];
  const aplicar = <K extends keyof DadosPedido>(
    campo: K,
    validar: (v: unknown) => DadosPedido[K] | undefined,
  ) => {
    const bruto = novos[campo];
    if (bruto === undefined || bruto === null || bruto === '') return;
    const valor = validar(bruto);
    if (valor === undefined) invalidos.push(campo);
    else dados[campo] = valor;
  };

  // "Ana Maria Souza" num campo só: separa nome e sobrenome.
  const nomeBruto = novos.nome;
  if (
    typeof nomeBruto === 'string' &&
    nomeBruto.trim().includes(' ') &&
    !novos.sobrenome
  ) {
    const partes = separarNome(nomeBruto);
    novos = { ...novos, nome: partes.nome, sobrenome: partes.sobrenome };
  }
  aplicar('nome', validarNome);
  aplicar('sobrenome', validarNome);
  aplicar('email', validarEmail);
  aplicar('cep', validarCep);
  aplicar('rua', (v) => texto(v));
  aplicar('numero', (v) => texto(v, 20));
  aplicar('complemento', (v) => texto(v, 60));
  aplicar('bairro', (v) => texto(v, 80));
  aplicar('cidade', (v) => texto(v, 80));
  aplicar('uf', validarUf);
  if (typeof novos.retirada === 'boolean') dados.retirada = novos.retirada;

  return { dados, invalidos, faltando: faltandoEm(dados) };
}

/** O que ainda falta para preparar o pedido. */
export function faltandoEm(d: DadosPedido): string[] {
  const falta: string[] = [];
  for (const campo of ['nome', 'sobrenome', 'email'] as const) {
    if (!d[campo]) falta.push(campo);
  }
  if (!d.retirada) {
    for (const campo of ENDERECO) if (!d[campo]) falta.push(campo);
  }
  return falta;
}

/** Dados completos, ou undefined se faltar algo. */
export function completos(d: DadosPedido): DadosCompletos | undefined {
  if (faltandoEm(d).length || !d.nome || !d.sobrenome || !d.email) {
    return undefined;
  }
  const entrega: Endereco | null = d.retirada
    ? null
    : {
        cep: d.cep!,
        rua: d.rua!,
        numero: d.numero!,
        ...(d.complemento ? { complemento: d.complemento } : {}),
        bairro: d.bairro!,
        cidade: d.cidade!,
        uf: d.uf!,
      };
  return {
    nome: d.nome,
    sobrenome: d.sobrenome,
    email: d.email,
    retirada: Boolean(d.retirada),
    entrega,
  };
}

const ARTIGO: Record<string, string> = {
  nome: 'o nome',
  sobrenome: 'o sobrenome',
  email: 'o e-mail',
  cep: 'o CEP',
  rua: 'a rua',
  numero: 'o número',
  bairro: 'o bairro',
  cidade: 'a cidade',
  uf: 'o estado',
};

/**
 * O que falta, do jeito que a Vic pede: "o nome completo", "o número",
 * "o endereço com CEP" (sem CEP, o endereço todo), "o e-mail completo"
 * (inválido).
 */
export function faltaParaCliente(
  faltando: string[],
  invalidos: string[] = [],
): string[] {
  const falta = new Set(faltando);
  const ruim = new Set(invalidos);
  const itens: string[] = [];
  if (falta.has('nome') && falta.has('sobrenome')) {
    itens.push('o nome completo');
  } else {
    for (const c of ['nome', 'sobrenome'] as const) {
      if (ruim.has(c)) itens.push(`${ARTIGO[c]} correto`);
      else if (falta.has(c)) itens.push(ARTIGO[c]);
    }
  }
  if (ruim.has('email')) itens.push('o e-mail completo');
  else if (falta.has('email')) itens.push('o e-mail');
  const endereco = ['cep', 'rua', 'numero', 'bairro', 'cidade', 'uf'];
  if (falta.has('cep') && !ruim.has('cep')) {
    if (endereco.some((c) => c !== 'cep' && falta.has(c))) {
      itens.push('o endereço com CEP');
      return itens;
    }
  }
  for (const c of endereco) {
    if (ruim.has(c)) itens.push(`${ARTIGO[c]} correto`);
    else if (falta.has(c)) itens.push(ARTIGO[c]);
  }
  return itens;
}

/** "60160230" → "60160-230". */
export function formatarCep(cep: string): string {
  return `${cep.slice(0, 5)}-${cep.slice(5)}`;
}

/** Endereço numa linha, para o resumo. */
export function enderecoEmLinha(e: Endereco): string {
  const complemento = e.complemento ? `, ${e.complemento}` : '';
  return `${e.rua}, ${e.numero}${complemento}, ${e.bairro}, ${e.cidade}/${e.uf}, CEP ${formatarCep(e.cep)}`;
}
