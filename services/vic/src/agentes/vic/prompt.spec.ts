import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  FRASE_EQUIPE,
  FRASE_ORCAMENTO,
  FRASE_PRIVACIDADE,
} from '../../frases.js';
import { SYSTEM_PROMPT, sistemaDoTurno } from './prompt.js';

const SKILL = readFileSync(
  join(
    import.meta.dirname,
    '..',
    '..',
    '..',
    '..',
    '..',
    '.claude',
    'skills',
    'kubica-voz-whatsapp',
    'SKILL.md',
  ),
  'utf8',
);

describe('SYSTEM_PROMPT da VIC', () => {
  it('mantém o Papel e troca Personalidade, Regras e Formato pelo bloco da skill', () => {
    expect(SYSTEM_PROMPT).toMatch(/^# Papel\nVocê é a Vic, atendente virtual/);
    for (const linha of [
      'Você fala como a equipe da Kubica no WhatsApp: cordial, calorosa, geek, sem infantilizar ninguém.',
      '- Só fale da Kubica: produtos, pedidos, entregas, trocas. Fora disso, diga em 1 linha que aqui você só cuida da loja.',
      '- Preço, prazo, frete, estoque e total: só o que vier de ferramenta. Sem ferramenta, não diga número.',
      '- 1 mensagem, até 280 caracteres, ideias separadas por quebra de linha. Lista só no resumo do pedido.',
      '- 1 pergunta por mensagem, no fim. Compra em andamento: termine com o próximo passo.',
      '- Não presuma o gênero da pessoa.',
    ]) {
      expect(SKILL).toContain(linha);
      expect(SYSTEM_PROMPT).toContain(linha);
    }
    expect(SYSTEM_PROMPT).not.toContain('# Personalidade\n- Tom: calma');
  });

  it('frases fixas por extenso: equipe e orçamento', () => {
    expect(SYSTEM_PROMPT).toContain(
      `Pediu pessoa, reclamou, defeito, troca ou reembolso: responda só "${FRASE_EQUIPE}"`,
    );
    expect(SYSTEM_PROMPT).toContain(`responda só "${FRASE_ORCAMENTO}"`);
  });

  it('apresentação sem "assistente virtual"; robô: a verdade em 1 linha; privacidade só se perguntarem', () => {
    expect(SYSTEM_PROMPT).toContain(
      'o sistema já manda "Oi! Aqui é a Vic, do atendimento da Kubica."',
    );
    expect(SYSTEM_PROMPT).toContain(
      'diga a verdade em 1 linha (você é a assistente virtual da Kubica) e siga. Nunca diga que é humana.',
    );
    expect(SYSTEM_PROMPT).toContain(
      `Perguntaram de privacidade ou do uso dos dados: responda "${FRASE_PRIVACIDADE}"`,
    );
    expect(
      sistemaDoTurno('duvida', { linkPrivacidade: 'https://k.ex/p' }),
    ).toContain(
      'Link de privacidade (só se perguntarem de dados): https://k.ex/p',
    );
  });

  it('exceções: apresentação pelo código; nunca CPF', () => {
    expect(SYSTEM_PROMPT).toContain('Não cumprimente nem se apresente de novo');
    expect(SYSTEM_PROMPT).toContain('Nunca peça CPF.');
    expect(SYSTEM_PROMPT).not.toContain('Não peça CPF nem e-mail');
  });

  it('não descreve fotos, não afirma sem ferramenta e não se corrige à vista', () => {
    expect(SYSTEM_PROMPT).toContain(
      'Você não vê fotos: nunca descreva o que aparece numa foto.',
    );
    expect(SYSTEM_PROMPT).toContain('Nunca se corrija na mesma mensagem');
  });

  it('dados do pedido numa mensagem só, sem estado separado', () => {
    expect(SYSTEM_PROMPT).toContain(
      'Pra finalizar, poderia me informar seu nome completo e e-mail? E o endereço com CEP, se não for para retirada.',
    );
    expect(SYSTEM_PROMPT).toContain('Falta só o número, poderia me informar?');
    expect(SYSTEM_PROMPT).toContain('Não pergunte o estado separado');
    expect(SYSTEM_PROMPT).toContain('registrar_dados_pedido');
    expect(SYSTEM_PROMPT).not.toContain('um por mensagem');
  });

  it('frases: proibidas (3.1), liberadas com condição (3.2) e cortesia (3.3)', () => {
    const proibidas = SYSTEM_PROMPT.split('\n').find((l) =>
      l.startsWith('- Proibidas:'),
    )!;
    for (const f of [
      '"Ótima pergunta"',
      '"Gostaria de informar"',
      'travessão (—)',
      'apelidos carinhosos',
    ]) {
      expect(proibidas).toContain(f);
    }
    expect(proibidas).not.toContain('Claro!');
    const liberadas = SYSTEM_PROMPT.split('\n').find((l) =>
      l.startsWith('- Liberadas com condição:'),
    )!;
    for (const f of [
      '"Claro!"',
      '"Posso ajudar em mais alguma coisa?"',
      '"Perfeito, anotado!"',
      '"Obrigada por avisar!"',
    ]) {
      expect(liberadas).toContain(f);
    }
    for (const f of [
      '"poderia", "por favor", "consegue nos confirmar", "gostaria de"',
      'nunca cobrança ("Quer?", "Qual é?", "Me passa")',
      'Nunca "Fechado:"',
      '"variação única"',
      'Consegue nos confirmar se é este produto mesmo que você procura? Podemos enviar uma foto para confirmar.',
    ]) {
      expect(SYSTEM_PROMPT).toContain(f);
    }
  });

  it('saúde: 3 frases em até 280 (acolhimento, foco e regulação, pergunta da necessidade)', () => {
    expect(SYSTEM_PROMPT).toContain(
      '3 frases curtas e até 280 caracteres: 1 de acolhimento, 1 sobre o fidget como ferramenta de foco e regulação e 1 pergunta sobre o que a pessoa precisa',
    );
    expect(SYSTEM_PROMPT).toContain('Nunca pergunte sobre diagnóstico.');
  });

  it('estoque ou variações: termina só com a pergunta da variação', () => {
    expect(SYSTEM_PROMPT).toContain(
      'termine só com a pergunta da variação (ex.: "Qual delas você gostaria de levar?"), sem outra pergunta.',
    );
  });

  it('ferramentas: foto pela mostrar_foto e variação pelo nome', () => {
    expect(SYSTEM_PROMPT).toContain('chame mostrar_foto');
    expect(SYSTEM_PROMPT).toContain('nunca "Cor: Preto" nem "Variação 1"');
    expect(SYSTEM_PROMPT).toContain(
      'Uma unidade do Biscoito Kubica - Engrenagem na cor Preto',
    );
    expect(SYSTEM_PROMPT).toContain(
      'Não fale de total, frete nem resumo antes de a pessoa escolher.',
    );
  });
});

describe('sistemaDoTurno', () => {
  it('intenção, 1ª mensagem, nome do perfil e UF presumida', () => {
    const s = sistemaDoTurno('compra', {
      primeiraMensagem: true,
      nomePerfil: 'Ana Souza',
      ufPresumida: 'CE',
    });
    expect(s.startsWith(SYSTEM_PROMPT)).toBe(true);
    expect(s).toContain('(classificador): compra.');
    expect(s).toContain('Não diga "Oi" nem se apresente');
    expect(s).toContain('Nome do perfil do WhatsApp: Ana Souza');
    expect(s).toContain('Estado presumido pelo DDD: CE (palpite)');
  });

  it('sem nome do perfil (demo, api): pergunta o nome completo ao fechar', () => {
    const s = sistemaDoTurno('duvida');
    expect(s).toContain('pergunte o nome completo');
    expect(s).not.toContain('É a 1ª mensagem');
  });
});
