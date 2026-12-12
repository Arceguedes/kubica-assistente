import { AtendimentoService } from '../whatsapp/atendimento.service.js';
import { mascararWaId } from '../whatsapp/mascarar.js';
import { paraRecebida, WebhookService } from './webhook.service.js';

function montar() {
  const graph = {
    marcarLida: vi.fn().mockResolvedValue(true),
    enviarTexto: vi.fn().mockResolvedValue(true),
    enviarBotoes: vi.fn().mockResolvedValue(true),
  };
  const vic = {
    mensagem: vi.fn().mockResolvedValue({
      texto: 'Resumo',
      botoes: [{ id: 'gerar_link:p1', titulo: 'Gerar link' }],
    }),
    botao: vi.fn().mockResolvedValue({ texto: 'Pronto! link', botoes: [] }),
  };
  const atendimento = new AtendimentoService(graph as never, vic as never);
  return { graph, vic, servico: new WebhookService(atendimento) };
}

const evento = (m: object) => ({
  entry: [{ changes: [{ value: { messages: [m] } }] }],
});

describe('WebhookService + Atendimento', () => {
  it('texto → VIC → botão interativo; id repetido é ignorado', async () => {
    const { graph, vic, servico } = montar();
    const m = {
      from: '5585999991234',
      id: 'wamid.A',
      type: 'text',
      text: { body: 'oi' },
    };
    await servico.registrar(evento(m));
    await servico.registrar(evento(m));
    expect(vic.mensagem).toHaveBeenCalledTimes(1);
    expect(graph.marcarLida).toHaveBeenCalledWith('wamid.A');
    expect(graph.enviarBotoes).toHaveBeenCalledWith('5585999991234', 'Resumo', [
      { id: 'gerar_link:p1', titulo: 'Gerar link' },
    ]);
  });

  it('clique no botão → VIC gera o link → texto', async () => {
    const { graph, vic, servico } = montar();
    await servico.registrar(
      evento({
        from: '5585999991234',
        id: 'wamid.B',
        type: 'interactive',
        interactive: {
          type: 'button_reply',
          button_reply: { id: 'gerar_link:p1', title: 'Gerar link' },
        },
      }),
    );
    expect(vic.botao).toHaveBeenCalledWith('5585999991234', 'gerar_link:p1');
    expect(graph.enviarTexto).toHaveBeenCalledWith(
      '5585999991234',
      'Pronto! link',
    );
  });

  it('VIC fora do ar: a cliente recebe a frase da equipe', async () => {
    const { graph, vic, servico } = montar();
    vic.mensagem.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    await servico.registrar(
      evento({
        from: '5585999991234',
        id: 'wamid.C',
        type: 'text',
        text: { body: 'oi' },
      }),
    );
    expect(graph.enviarTexto).toHaveBeenCalledWith(
      '5585999991234',
      'Vou chamar a equipe da Kubica para te ajudar.',
    );
  });

  it('paraRecebida ignora sem from/id; wa_id mascarado no log', () => {
    expect(paraRecebida({ id: 'x' })).toBeUndefined();
    expect(mascararWaId('5585999991234')).toBe('5585*******34');
  });
});
