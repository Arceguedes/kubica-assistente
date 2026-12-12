import { FRASE_EQUIPE, FRASE_PASSAGEM_HEX } from '../../frases.js';
import { FRASE_MAIS_AJUDA } from '../../frases.js';
import { SYSTEM_PROMPT, sistemaDoTurno } from './prompt.js';

describe('SYSTEM_PROMPT', () => {
  it('tem as quatro seções, nesta ordem', () => {
    const posicoes = [
      '# Papel',
      '# Personalidade',
      '# Regras',
      '# Formato',
    ].map((titulo) => SYSTEM_PROMPT.indexOf(titulo));

    expect(posicoes.every((p) => p >= 0)).toBe(true);
    expect(posicoes).toEqual([...posicoes].sort((a, b) => a - b));
  });

  it('contém exatamente as frases de passagem', () => {
    expect(SYSTEM_PROMPT).toContain(FRASE_PASSAGEM_HEX);
    expect(SYSTEM_PROMPT).toContain(FRASE_EQUIPE);
  });

  it('não contém número de telefone brasileiro', () => {
    const telefone = /(?:\+?55\s?)?\(?\d{2}\)?\s?9?\d{4}[-\s]?\d{4}/;

    expect(SYSTEM_PROMPT).not.toMatch(telefone);
  });

  it('qualificação só em compra; recusa termina só com a frase de mais ajuda', () => {
    expect(SYSTEM_PROMPT).toContain(
      'Perguntas de qualificação só quando a intenção for compra',
    );
    expect(SYSTEM_PROMPT).toContain(`pergunte só: "${FRASE_MAIS_AJUDA}"`);
    expect(SYSTEM_PROMPT).toContain('nem pergunte para quem é o presente');
  });

  it('o prompt do turno leva a intenção do classificador no fim', () => {
    const s = sistemaDoTurno('duvida');
    expect(s.startsWith(SYSTEM_PROMPT)).toBe(true);
    expect(s).toContain('Intenção da mensagem atual (classificador): duvida.');
  });

  it('variação sempre com o nome do atributo, nunca "Variação 2"', () => {
    expect(SYSTEM_PROMPT).toContain('"Quantidade de botões: 2"');
    expect(SYSTEM_PROMPT).toContain('Nunca escreva "Variação 1", "Variação 2"');
  });
});
