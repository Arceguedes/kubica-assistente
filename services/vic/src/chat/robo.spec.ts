import { classificarPorRegra } from '../roteador/classificador.js';
import { soPerguntaSeERobo } from './chat.service.js';

describe('soPerguntaSeERobo (frase fixa, sem IA)', () => {
  it.each([
    'robo',
    'robô?',
    'Robô??',
    'você é um robô?',
    'vc é robo',
    'é um bot?',
    'bot?',
    'é IA?',
    'você é uma IA?',
    'é inteligência artificial?',
    'você é assistente virtual?',
    'é gente?',
    'é gente de verdade?',
    'você é uma pessoa de verdade?',
    'é humana?',
    'você é humano ou robô?',
    'oi, você é robô?',
    'Vic, você é uma máquina?',
  ])('"%s" → frase fixa', (m) => {
    expect(soPerguntaSeERobo(m)).toBe(true);
  });

  it.each([
    'você é robô? tem chaveiro?',
    'é bot? quanto custa o pikachu?',
    'quero falar com uma pessoa',
    'quero falar com uma pessoa de verdade',
    'atendente humano',
    'me passa pra um humano',
    'tem chaveiro de robô?',
    'quero um bot de pokemon',
    'oi',
    'botão',
  ])('"%s" → fluxo normal', (m) => {
    expect(soPerguntaSeERobo(m)).toBe(false);
  });

  it('pedido de pessoa explícito continua sendo "pessoa" para o roteador', () => {
    for (const m of [
      'quero falar com uma pessoa',
      'atendente humano',
      'quero falar com uma pessoa de verdade',
    ]) {
      expect(classificarPorRegra(m)).toBe('pessoa');
    }
  });
});
