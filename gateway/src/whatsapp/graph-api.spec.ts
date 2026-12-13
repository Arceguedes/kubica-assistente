import type { ConfigService } from '@nestjs/config';
import { GraphApi, partir } from './graph-api.js';

const WA_ID = '5585999991234';

function montar(valores: Record<string, string> = {}) {
  const config = {
    get: (k: string) =>
      ({
        WHATSAPP_TOKEN: 'tok-teste',
        WHATSAPP_PHONE_NUMBER_ID: '123456789',
        WHATSAPP_API_VERSION: 'v23.0',
        ...valores,
      })[k],
  } as unknown as ConfigService;
  const fetcher = vi.fn().mockResolvedValue(
    new Response(JSON.stringify({ messages: [{ id: 'wamid.X' }] }), {
      status: 200,
    }),
  );
  return { graph: new GraphApi(config, fetcher), fetcher };
}

/** URL, método, cabeçalhos e corpo (já como objeto) da chamada n. */
function chamada(fetcher: ReturnType<typeof vi.fn>, n = 0) {
  const [url, init] = fetcher.mock.calls[n] as [string, RequestInit];
  return {
    url,
    method: init.method,
    headers: init.headers,
    corpo: JSON.parse(init.body as string) as unknown,
  };
}

describe('GraphApi: JSON exato enviado à Cloud API', () => {
  it('imagem por link com legenda (image.link + image.caption, até 1024)', async () => {
    const { graph, fetcher } = montar();
    await graph.enviarImagem(WA_ID, {
      url: 'https://cdn.exemplo/f.png',
      legenda: 'x'.repeat(1100),
    });
    expect(chamada(fetcher).corpo).toEqual({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: WA_ID,
      type: 'image',
      image: { link: 'https://cdn.exemplo/f.png', caption: 'x'.repeat(1024) },
    });
  });

  it('botão de link (interactive cta_url; título até 20)', async () => {
    const { graph, fetcher } = montar();
    await graph.enviarLink(WA_ID, 'Orçamento é com a equipe', {
      titulo: 'Falar com a equipe agora mesmo',
      url: 'https://wa.me/5585900000000',
    });
    expect(chamada(fetcher).corpo).toEqual({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: WA_ID,
      type: 'interactive',
      interactive: {
        type: 'cta_url',
        body: { text: 'Orçamento é com a equipe' },
        action: {
          name: 'cta_url',
          parameters: {
            display_text: 'Falar com a equipe a',
            url: 'https://wa.me/5585900000000',
          },
        },
      },
    });
  });

  it('texto', async () => {
    const { graph, fetcher } = montar();
    expect(await graph.enviarTexto(WA_ID, 'Oi! Eu sou a VIC.')).toBe(true);

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(chamada(fetcher)).toEqual({
      url: 'https://graph.facebook.com/v23.0/123456789/messages',
      method: 'POST',
      headers: {
        Authorization: 'Bearer tok-teste',
        'Content-Type': 'application/json',
      },
      corpo: {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: WA_ID,
        type: 'text',
        text: { preview_url: true, body: 'Oi! Eu sou a VIC.' },
      },
    });
  });

  it('botão "Gerar link" (interactive button)', async () => {
    const { graph, fetcher } = montar();
    const resumo = 'Resumo do pedido\nTotal: R$ 29,90 + frete a combinar';
    await graph.enviarBotoes(WA_ID, resumo, [
      {
        id: 'gerar_link:11111111-2222-3333-4444-555555555555',
        titulo: 'Gerar link',
      },
    ]);

    expect(chamada(fetcher).corpo).toEqual({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: WA_ID,
      type: 'interactive',
      interactive: {
        type: 'button',
        body: { text: resumo },
        action: {
          buttons: [
            {
              type: 'reply',
              reply: {
                id: 'gerar_link:11111111-2222-3333-4444-555555555555',
                title: 'Gerar link',
              },
            },
          ],
        },
      },
    });
  });

  it('botões: no máximo 3, título até 20 e id até 256 caracteres', async () => {
    const { graph, fetcher } = montar();
    const botoes = [1, 2, 3, 4].map((i) => ({
      id: `${i}`.repeat(300),
      titulo: `Título comprido demais ${i}`,
    }));
    await graph.enviarBotoes(WA_ID, 'Escolha', botoes);

    const corpo = chamada(fetcher).corpo as {
      interactive: {
        action: { buttons: { reply: { id: string; title: string } }[] };
      };
    };
    const enviados = corpo.interactive.action.buttons;
    expect(enviados).toHaveLength(3);
    expect(enviados[0].reply.title).toBe('Título comprido dema');
    expect(enviados[0].reply.id).toHaveLength(256);
  });

  it('corpo do botão acima de 1024: texto antes, botão com corpo curto', async () => {
    const { graph, fetcher } = montar();
    const longo = 'x'.repeat(1100);
    await graph.enviarBotoes(WA_ID, longo, [{ id: 'b', titulo: 'Gerar link' }]);

    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(chamada(fetcher, 0).corpo).toMatchObject({
      type: 'text',
      text: { body: longo },
    });
    expect(chamada(fetcher, 1).corpo).toMatchObject({
      type: 'interactive',
      interactive: { body: { text: 'Toque no botão abaixo.' } },
    });
  });

  it('marcar como lida', async () => {
    const { graph, fetcher } = montar();
    await graph.marcarLida('wamid.ABC');
    expect(chamada(fetcher).corpo).toEqual({
      messaging_product: 'whatsapp',
      status: 'read',
      message_id: 'wamid.ABC',
    });
  });

  it('nomes antigos META_TOKEN e META_PHONE_NUMBER_ID também valem', async () => {
    const { graph, fetcher } = montar({
      WHATSAPP_TOKEN: '',
      WHATSAPP_PHONE_NUMBER_ID: '',
      META_TOKEN: 'tok-meta',
      META_PHONE_NUMBER_ID: '999',
    });
    await graph.enviarTexto(WA_ID, 'oi');
    const c = chamada(fetcher);
    expect(c.url).toBe('https://graph.facebook.com/v23.0/999/messages');
    expect(c.headers).toMatchObject({ Authorization: 'Bearer tok-meta' });
  });

  it('sem token: não chama a API e devolve false', async () => {
    const { graph, fetcher } = montar({ WHATSAPP_TOKEN: '' });
    expect(await graph.enviarTexto(WA_ID, 'oi')).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('erro da Graph API (ex.: fora da janela de 24 h) vira false', async () => {
    const { graph, fetcher } = montar();
    fetcher.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ error: { code: 131047, message: 'Re-engagement' } }),
        { status: 400 },
      ),
    );
    expect(await graph.enviarTexto(WA_ID, 'oi')).toBe(false);
  });

  it('texto acima de 4096 vai em partes', () => {
    const partes = partir('a'.repeat(5000), 4096);
    expect(partes.map((p) => p.length)).toEqual([4096, 904]);
  });
});
