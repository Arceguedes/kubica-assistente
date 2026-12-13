import { DemoEnvio } from '../demo/demo.envio.js';
import {
  AtendimentoService,
  FRASE_BOTAO_FALHOU,
  FRASE_FALHA,
} from '../whatsapp/atendimento.service.js';
import { mascararWaId } from '../whatsapp/mascarar.js';
import { paraRecebida, WebhookService } from './webhook.service.js';

function montar() {
  const graph = {
    marcarLida: vi.fn().mockResolvedValue(true),
    enviarTexto: vi.fn().mockResolvedValue(true),
    enviarBotoes: vi.fn().mockResolvedValue(true),
    enviarImagem: vi.fn().mockResolvedValue(true),
    enviarLink: vi.fn().mockResolvedValue(true),
  };
  const vic = {
    mensagem: vi.fn().mockResolvedValue({
      texto: 'Resumo',
      botoes: [{ id: 'gerar_link:p1', titulo: 'Gerar link' }],
      imagens: [],
    }),
    botao: vi
      .fn()
      .mockResolvedValue({ texto: 'Pronto! link', botoes: [], imagens: [] }),
  };
  const demo = new DemoEnvio();
  const atendimento = new AtendimentoService(
    graph as never,
    vic as never,
    demo,
  );
  atendimento.esperaRepetirMs = 0;
  return {
    graph,
    vic,
    demo,
    atendimento,
    servico: new WebhookService(atendimento),
  };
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
    expect(vic.mensagem).toHaveBeenCalledWith(
      'whatsapp',
      '5585999991234',
      'oi',
      undefined,
    );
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
    expect(vic.botao).toHaveBeenCalledWith(
      'whatsapp',
      '5585999991234',
      'gerar_link:p1',
    );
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
      'Vou chamar a equipe da Kubica para lhe ajudar, só um instante, por favor.',
    );
  });

  it('demo: mesmo atendimento e mesma VIC; só o envio vai para a caixa da página', async () => {
    const { graph, vic, demo, atendimento } = montar();
    const id = '0b6f1c9e-3a51-4f7e-9d0a-2f6c1b7e8a90';
    await atendimento.receber({
      id: 'demo.1',
      canal: 'demo',
      contato: id,
      tipo: 'text',
      texto: 'oi',
    });
    expect(vic.mensagem).toHaveBeenCalledWith('demo', id, 'oi', undefined);
    expect(graph.enviarBotoes).not.toHaveBeenCalled();
    expect(graph.marcarLida).not.toHaveBeenCalled();
    expect(demo.retirar(id)).toEqual([
      {
        texto: 'Resumo',
        botoes: [{ id: 'gerar_link:p1', titulo: 'Gerar link' }],
        em: expect.any(String),
      },
    ]);
    expect(demo.retirar(id)).toEqual([]);
  });

  it('nome do perfil (contacts[] do mesmo wa_id) vai para a VIC', async () => {
    const { vic, servico } = montar();
    await servico.registrar({
      entry: [
        {
          changes: [
            {
              value: {
                contacts: [
                  { wa_id: '5511000000000', profile: { name: 'Outra' } },
                  { wa_id: '5585999991234', profile: { name: ' Júlia ' } },
                ],
                messages: [
                  {
                    from: '5585999991234',
                    id: 'wamid.N',
                    type: 'text',
                    text: { body: 'oi' },
                  },
                ],
              },
            },
          ],
        },
      ],
    });
    expect(vic.mensagem).toHaveBeenCalledWith(
      'whatsapp',
      '5585999991234',
      'oi',
      'Júlia',
    );
  });

  it('foto e botão de link: texto com cta_url, depois a imagem com legenda', async () => {
    const { graph, vic, servico } = montar();
    vic.mensagem.mockResolvedValueOnce({
      texto: 'Olha ela aí',
      botoes: [],
      imagens: [
        { url: 'https://cdn/f.png', legenda: 'Clicker\nhttps://loja/p' },
      ],
      link: {
        titulo: 'Falar com a equipe',
        url: 'https://wa.me/5585900000000',
      },
    });
    await servico.registrar(
      evento({
        from: '5585999991234',
        id: 'wamid.F',
        type: 'text',
        text: { body: 'tem foto?' },
      }),
    );
    expect(graph.enviarLink).toHaveBeenCalledWith(
      '5585999991234',
      'Olha ela aí',
      {
        titulo: 'Falar com a equipe',
        url: 'https://wa.me/5585900000000',
      },
    );
    expect(graph.enviarImagem).toHaveBeenCalledWith('5585999991234', {
      url: 'https://cdn/f.png',
      legenda: 'Clicker\nhttps://loja/p',
    });
    expect(graph.enviarTexto).not.toHaveBeenCalled();
  });

  it('clique com a VIC fora do ar: tenta 2 vezes e devolve o botão, sem frase da equipe', async () => {
    const { graph, vic, servico } = montar();
    vic.botao.mockRejectedValue(new Error('ECONNREFUSED'));
    await servico.registrar(
      evento({
        from: '5585999991234',
        id: 'wamid.G',
        type: 'interactive',
        interactive: {
          type: 'button_reply',
          button_reply: { id: 'gerar_link:p1', title: 'Gerar link' },
        },
      }),
    );
    expect(vic.botao).toHaveBeenCalledTimes(2);
    expect(vic.mensagem).not.toHaveBeenCalled();
    expect(graph.enviarBotoes).toHaveBeenCalledWith(
      '5585999991234',
      FRASE_BOTAO_FALHOU,
      [{ id: 'gerar_link:p1', titulo: 'Tentar de novo' }],
    );
    expect(graph.enviarTexto).not.toHaveBeenCalledWith(
      '5585999991234',
      FRASE_FALHA,
    );
  });

  it('clique: a VIC volta na 2ª tentativa', async () => {
    const { graph, vic, servico } = montar();
    vic.botao.mockRejectedValueOnce(new Error('ECONNRESET'));
    await servico.registrar(
      evento({
        from: '5585999991234',
        id: 'wamid.H',
        type: 'interactive',
        interactive: {
          type: 'button_reply',
          button_reply: { id: 'gerar_link:p1', title: 'Gerar link' },
        },
      }),
    );
    expect(graph.enviarTexto).toHaveBeenCalledWith(
      '5585999991234',
      'Pronto! link',
    );
  });

  it('paraRecebida ignora sem from/id; wa_id mascarado no log', () => {
    expect(paraRecebida({ id: 'x' })).toBeUndefined();
    expect(mascararWaId('5585999991234')).toBe('5585*******34');
  });
});
