import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { FRASE_EQUIPE, FRASE_LINK_FALHOU } from '../frases.js';
import { CanalGuard } from './canal.guard.js';
import { CanaisController } from './canais.controller.js';

const PEDIDO = '11111111-2222-4333-8444-555555555555';
const WA = '5585999991234';

function montar(
  opcoes: {
    contato?: string;
    conversaEmAndamento?: string;
    estadoAberto?: string;
  } = {},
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
    abertoDaConversa: vi
      .fn()
      .mockResolvedValue(
        opcoes.estadoAberto
          ? { id: PEDIDO, conversaId: 'c1', estado: opcoes.estadoAberto }
          : undefined,
      ),
  };
  const pagamentos = {
    gerarLink: vi
      .fn()
      .mockResolvedValue({ mensagem: 'Pronto! Aqui está o link' }),
  };
  const controller = new CanaisController(
    chat as never,
    conversas as never,
    pedidos as never,
    pagamentos as never,
  );
  return { controller, chat, conversas, pedidos, pagamentos };
}

describe('CanaisController', () => {
  it('mensagem: conversa achada pelo wa_id, botão à parte (sem a linha POST no texto)', async () => {
    const { controller, chat } = montar({ conversaEmAndamento: 'conv-1' });
    const r = await controller.mensagem('whatsapp', {
      contato: WA,
      mensagem: 'oi',
    });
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
    await controller.mensagem('whatsapp', {
      contato: WA,
      mensagem: 'x'.repeat(900),
    });
    expect(chat.responder.mock.calls[0][0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(chat.responder.mock.calls[0][1]).toHaveLength(500);
  });

  it('botão: gera o link do pedido do mesmo wa_id', async () => {
    const { controller, pagamentos } = montar();
    const r = await controller.botao('whatsapp', {
      contato: WA,
      botaoId: `gerar_link:${PEDIDO}`,
    });
    expect(pagamentos.gerarLink).toHaveBeenCalledWith(PEDIDO);
    expect(r.texto).toBe('Pronto! Aqui está o link');
  });

  it('botão de pedido de outra pessoa ou id inventado: não gera link', async () => {
    const outro = montar({ contato: '5511888887777' });
    const r = await outro.controller.botao('whatsapp', {
      contato: WA,
      botaoId: `gerar_link:${PEDIDO}`,
    });
    expect(outro.pagamentos.gerarLink).not.toHaveBeenCalled();
    expect(r.texto).toContain('Não achei esse pedido');

    const inventado = montar();
    await inventado.controller.botao('whatsapp', {
      contato: WA,
      botaoId: 'gerar_link:abc',
    });
    expect(inventado.pedidos.obter).not.toHaveBeenCalled();
    expect(inventado.pagamentos.gerarLink).not.toHaveBeenCalled();
  });

  it('botão: resumo vencido devolve o aviso; provedor fora, FRASE_EQUIPE; outra falha, tocar de novo', async () => {
    const a = montar();
    const clicar = () =>
      a.controller.botao('whatsapp', {
        contato: WA,
        botaoId: `gerar_link:${PEDIDO}`,
      });
    a.pagamentos.gerarLink.mockRejectedValueOnce(
      new ConflictException('Esse resumo venceu.'),
    );
    expect(await clicar()).toEqual({
      texto: 'Esse resumo venceu.',
      botoes: [],
    });
    a.pagamentos.gerarLink.mockRejectedValueOnce(
      new BadGatewayException(FRASE_EQUIPE),
    );
    expect((await clicar()).texto).toBe(FRASE_EQUIPE);
    a.pagamentos.gerarLink.mockRejectedValueOnce(new Error('banco caiu'));
    expect(await clicar()).toEqual({
      texto: FRASE_LINK_FALHOU,
      botoes: [{ id: `gerar_link:${PEDIDO}`, titulo: 'Gerar link' }],
    });
  });

  it('"Gerar link" escrito como texto com resumo aberto: confirma o pedido, sem IA', async () => {
    const { controller, chat, pagamentos } = montar({
      conversaEmAndamento: 'c1',
      estadoAberto: 'resumo',
    });
    const r = await controller.mensagem('whatsapp', {
      contato: WA,
      mensagem: 'Gerar link',
    });
    expect(pagamentos.gerarLink).toHaveBeenCalledWith(PEDIDO);
    expect(chat.responder).not.toHaveBeenCalled();
    expect(r.texto).toBe('Pronto! Aqui está o link');

    // Sem resumo aberto, é uma mensagem comum.
    const sem = montar({ conversaEmAndamento: 'c1' });
    await sem.controller.mensagem('whatsapp', {
      contato: WA,
      mensagem: 'gerar link',
    });
    expect(sem.pagamentos.gerarLink).not.toHaveBeenCalled();
    expect(sem.chat.responder).toHaveBeenCalled();
  });

  it('mensagem: foto e botão de link saem à parte; nome do perfil vai para o chat', async () => {
    const { controller, chat } = montar();
    chat.responder.mockImplementationOnce(async function* (
      _id: string,
      _msg: string,
      o: { acoes?: unknown[]; imagens?: unknown[] },
    ) {
      yield 'Olha ela aí';
      o.imagens?.push({ url: 'https://cdn/f.png', legenda: 'Clicker' });
      o.acoes?.push({
        tipo: 'url',
        url: 'https://wa.me/5585900000000',
        titulo: 'Falar com a equipe',
      });
    });
    const r = await controller.mensagem('whatsapp', {
      contato: WA,
      mensagem: 'tem foto?',
      nome: 'Ana Souza',
    });
    expect(r).toEqual({
      texto: 'Olha ela aí',
      botoes: [],
      imagens: [{ url: 'https://cdn/f.png', legenda: 'Clicker' }],
      link: {
        titulo: 'Falar com a equipe',
        url: 'https://wa.me/5585900000000',
      },
    });
    expect(chat.responder.mock.calls[0][2]).toMatchObject({
      nomePerfil: 'Ana Souza',
    });
  });
});

describe('CanaisController: canal demo', () => {
  const DEMO = '0b6f1c9e-3a51-4f7e-9d0a-2f6c1b7e8a90';

  it('demo usa o mesmo caminho: conversa pelo contato do canal demo', async () => {
    const { controller, chat, conversas } = montar({
      conversaEmAndamento: 'conv-demo',
    });
    const r = await controller.mensagem('demo', {
      contato: DEMO,
      mensagem: 'oi',
    });
    expect(conversas.emAndamentoDoContato).toHaveBeenCalledWith('demo', DEMO);
    expect(chat.responder.mock.calls[0][2]).toMatchObject({
      canal: 'demo',
      contato: DEMO,
    });
    expect(r.botoes).toEqual([
      { id: `gerar_link:${PEDIDO}`, titulo: 'Gerar link' },
    ]);
  });

  it('botão na demo: só o dono gera o link', async () => {
    const { controller, pagamentos } = montar({ contato: DEMO });
    await controller.botao('demo', {
      contato: DEMO,
      botaoId: `gerar_link:${PEDIDO}`,
    });
    expect(pagamentos.gerarLink).toHaveBeenCalledWith(PEDIDO);
  });

  it('contato no formato errado: 400; canal desconhecido: 404', async () => {
    const { controller, chat } = montar();
    await expect(
      controller.mensagem('demo', { contato: WA, mensagem: 'oi' }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      controller.mensagem('whatsapp', { contato: DEMO, mensagem: 'oi' }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      controller.mensagem('api', { contato: WA, mensagem: 'oi' }),
    ).rejects.toThrow(NotFoundException);
    expect(chat.responder).not.toHaveBeenCalled();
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
