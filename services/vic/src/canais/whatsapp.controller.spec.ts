import { ConflictException, UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { FRASE_EQUIPE } from '../frases.js';
import { CanalGuard } from './canal.guard.js';
import { WhatsappController } from './whatsapp.controller.js';

const PEDIDO = '11111111-2222-4333-8444-555555555555';
const WA = '5585999991234';

function montar(
  opcoes: { contato?: string; conversaEmAndamento?: string } = {},
) {
  const chat = {
    responder: vi.fn(async function* (
      _id: string,
      _msg: string,
      o: { acoes?: unknown[] },
    ) {
      yield 'Resumo do pedido';
      o.acoes?.push({
        tipo: 'gerar_link',
        pedidoId: PEDIDO,
        titulo: 'Gerar link',
      });
    }),
  };
  const conversas = {
    emAndamentoDoContato: vi.fn().mockResolvedValue(opcoes.conversaEmAndamento),
    contatoDe: vi.fn().mockResolvedValue(opcoes.contato ?? WA),
  };
  const pedidos = {
    obter: vi.fn().mockResolvedValue({ id: PEDIDO, conversaId: 'c1' }),
  };
  const pagamentos = {
    gerarLink: vi
      .fn()
      .mockResolvedValue({ mensagem: 'Pronto! Aqui está o link' }),
  };
  const controller = new WhatsappController(
    chat as never,
    conversas as never,
    pedidos as never,
    pagamentos as never,
  );
  return { controller, chat, conversas, pedidos, pagamentos };
}

describe('WhatsappController', () => {
  it('mensagem: conversa achada pelo wa_id, botão à parte (sem a linha POST no texto)', async () => {
    const { controller, chat } = montar({ conversaEmAndamento: 'conv-1' });
    const r = await controller.mensagem({ waId: WA, mensagem: 'oi' });
    expect(r).toEqual({
      texto: 'Resumo do pedido',
      botoes: [{ id: `gerar_link:${PEDIDO}`, titulo: 'Gerar link' }],
    });
    expect(chat.responder.mock.calls[0][0]).toBe('conv-1');
    expect(chat.responder.mock.calls[0][2]).toMatchObject({
      canal: 'whatsapp',
      contato: WA,
    });
  });

  it('mensagem: sem conversa em andamento, cria uma nova; texto longo é cortado em 500', async () => {
    const { controller, chat } = montar();
    await controller.mensagem({ waId: WA, mensagem: 'x'.repeat(900) });
    expect(chat.responder.mock.calls[0][0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(chat.responder.mock.calls[0][1]).toHaveLength(500);
  });

  it('botão: gera o link do pedido do mesmo wa_id', async () => {
    const { controller, pagamentos } = montar();
    const r = await controller.botao({
      waId: WA,
      botaoId: `gerar_link:${PEDIDO}`,
    });
    expect(pagamentos.gerarLink).toHaveBeenCalledWith(PEDIDO);
    expect(r.texto).toBe('Pronto! Aqui está o link');
  });

  it('botão de pedido de outra pessoa ou id inventado: não gera link', async () => {
    const outro = montar({ contato: '5511888887777' });
    const r = await outro.controller.botao({
      waId: WA,
      botaoId: `gerar_link:${PEDIDO}`,
    });
    expect(outro.pagamentos.gerarLink).not.toHaveBeenCalled();
    expect(r.texto).toContain('Não achei esse pedido');

    const inventado = montar();
    await inventado.controller.botao({ waId: WA, botaoId: 'gerar_link:abc' });
    expect(inventado.pedidos.obter).not.toHaveBeenCalled();
    expect(inventado.pagamentos.gerarLink).not.toHaveBeenCalled();
  });

  it('botão: resumo vencido devolve o aviso; falha do provedor, FRASE_EQUIPE', async () => {
    const a = montar();
    a.pagamentos.gerarLink.mockRejectedValueOnce(
      new ConflictException('Este resumo não vale mais.'),
    );
    expect(
      (await a.controller.botao({ waId: WA, botaoId: `gerar_link:${PEDIDO}` }))
        .texto,
    ).toBe('Este resumo não vale mais.');
    a.pagamentos.gerarLink.mockRejectedValueOnce(new Error('caiu'));
    expect(
      (await a.controller.botao({ waId: WA, botaoId: `gerar_link:${PEDIDO}` }))
        .texto,
    ).toBe(FRASE_EQUIPE);
  });
});

describe('CanalGuard', () => {
  const ctx = (ip: string, token?: string) =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({
          socket: { remoteAddress: ip },
          headers: token ? { 'x-canal-token': token } : {},
        }),
      }),
    }) as unknown as ExecutionContext;
  const guard = (token?: string) =>
    new CanalGuard({ get: () => token } as unknown as ConfigService);

  it('com CANAL_TOKEN: exige o cabeçalho igual, de qualquer IP', () => {
    expect(guard('segredo').canActivate(ctx('10.0.0.5', 'segredo'))).toBe(true);
    expect(() =>
      guard('segredo').canActivate(ctx('127.0.0.1', 'errado')),
    ).toThrow(UnauthorizedException);
    expect(() => guard('segredo').canActivate(ctx('127.0.0.1'))).toThrow(
      UnauthorizedException,
    );
  });

  it('sem CANAL_TOKEN: só a própria máquina', () => {
    expect(guard().canActivate(ctx('::1'))).toBe(true);
    expect(guard().canActivate(ctx('::ffff:127.0.0.1'))).toBe(true);
    expect(() => guard().canActivate(ctx('192.168.0.10'))).toThrow(
      UnauthorizedException,
    );
  });
});
