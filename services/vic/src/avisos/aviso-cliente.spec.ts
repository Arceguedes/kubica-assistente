import type { ConfigService } from '@nestjs/config';
import { AvisoCliente } from './aviso-cliente.js';

function montar(
  conversa:
    { canal: 'api' | 'whatsapp' | 'demo'; contato: string | null } | undefined,
  valores: Record<string, string> = { CANAL_TOKEN: 'canal-teste' },
) {
  const config = {
    get: (k: string) => valores[k],
  } as unknown as ConfigService;
  const conversas = { canalEContato: vi.fn().mockResolvedValue(conversa) };
  const fetcher = vi
    .fn()
    .mockResolvedValue(
      new Response(JSON.stringify({ enviado: true }), { status: 200 }),
    );
  return {
    aviso: new AvisoCliente(config, conversas, fetcher),
    fetcher,
  };
}

describe('AvisoCliente', () => {
  it('WhatsApp: manda ao gateway o wa_id e o texto, com o x-canal-token', async () => {
    const { aviso, fetcher } = montar({
      canal: 'whatsapp',
      contato: '5585999991234',
    });

    expect(await aviso.avisar('c1', 'Pagamento recebido!')).toBe(true);

    const [url, init] = fetcher.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://127.0.0.1:3000/canais/whatsapp/enviar');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({
      'Content-Type': 'application/json',
      'x-canal-token': 'canal-teste',
    });
    expect(JSON.parse(init.body as string)).toEqual({
      contato: '5585999991234',
      texto: 'Pagamento recebido!',
    });
  });

  it('demo: mesmo caminho, na rota do canal demo', async () => {
    const id = '0b6f1c9e-3a51-4f7e-9d0a-2f6c1b7e8a90';
    const { aviso, fetcher } = montar({ canal: 'demo', contato: id });
    expect(await aviso.avisar('c1', 'Pagamento recebido!')).toBe(true);
    const [url, init] = fetcher.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://127.0.0.1:3000/canais/demo/enviar');
    expect(JSON.parse(init.body as string)).toEqual({
      contato: id,
      texto: 'Pagamento recebido!',
    });
  });

  it('demo sem CANAL_TOKEN: manda sem o cabeçalho (o gateway aceita só local)', async () => {
    const id = '0b6f1c9e-3a51-4f7e-9d0a-2f6c1b7e8a90';
    const { aviso, fetcher } = montar({ canal: 'demo', contato: id }, {});
    expect(await aviso.avisar('c1', 'Pagamento recebido!')).toBe(true);
    const [, init] = fetcher.mock.calls[0] as [string, RequestInit];
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
  });

  it('GATEWAY_URL troca o endereço', async () => {
    const { aviso, fetcher } = montar(
      { canal: 'whatsapp', contato: '5585999991234' },
      { CANAL_TOKEN: 't', GATEWAY_URL: 'http://gateway:3000/' },
    );
    await aviso.avisar('c1', 'oi');
    expect(fetcher.mock.calls[0][0]).toBe(
      'http://gateway:3000/canais/whatsapp/enviar',
    );
  });

  it('canal api (curl): não manda nada', async () => {
    const { aviso, fetcher } = montar({ canal: 'api', contato: null });
    expect(await aviso.avisar('c1', 'oi')).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('sem CANAL_TOKEN: não manda (o gateway recusaria)', async () => {
    const { aviso, fetcher } = montar(
      { canal: 'whatsapp', contato: '5585999991234' },
      {},
    );
    expect(await aviso.avisar('c1', 'oi')).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('gateway fora do ar ou Graph API recusou: false, sem erro', async () => {
    const { aviso, fetcher } = montar({
      canal: 'whatsapp',
      contato: '5585999991234',
    });
    fetcher.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    expect(await aviso.avisar('c1', 'oi')).toBe(false);

    fetcher.mockResolvedValueOnce(
      new Response(JSON.stringify({ enviado: false }), { status: 200 }),
    );
    expect(await aviso.avisar('c1', 'oi')).toBe(false);
  });
});
