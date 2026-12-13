import { ConflictException, NotFoundException } from '@nestjs/common';
import { FRASE_PRECO_MUDOU, FRASE_RESUMO_VENCIDO } from '../frases.js';
import type {
  Pedido,
  PedidosRepository,
} from '../pedidos/pedidos.repository.js';
import { FalsoPagamento } from './adaptadores/falso.pagamento.js';
import type {
  Pagamento,
  PagamentosRepository,
} from './pagamentos.repository.js';
import { PagamentosService } from './pagamentos.service.js';

const PEDIDO: Pedido = {
  id: '11111111-2222-3333-4444-555555555555',
  conversaId: 'c1',
  agente: 'vic',
  estado: 'resumo',
  uf: 'CE',
  contato: { nome: 'Ana', sobrenome: 'Souza', email: 'ana@exemplo.com' },
  entrega: null,
  retirada: false,
  subtotalCentavos: 3990,
  freteCentavos: 0,
  freteACombinar: true,
  totalCentavos: 3990,
  itens: [],
};

function montar(pedido: Pedido = PEDIDO, provedor = new FalsoPagamento()) {
  const pagamentos = new Map<string, Pagamento>();
  const repo = {
    doPedido: vi.fn((id: string) =>
      Promise.resolve([...pagamentos.values()].find((p) => p.pedidoId === id)),
    ),
    obter: vi.fn((id: string) =>
      Promise.resolve(pagamentos.get(id) && { ...pagamentos.get(id)! }),
    ),
    criar: vi.fn((p: Pagamento) => {
      pagamentos.set(p.id, { ...p });
      return Promise.resolve(p);
    }),
    marcarPago: vi.fn((id: string) => {
      const p = pagamentos.get(id)!;
      if (p.estado !== 'aguardando') return Promise.resolve(false);
      p.estado = 'pago';
      return Promise.resolve(true);
    }),
    marcarConfirmacao: vi.fn((id: string, ok: boolean) => {
      pagamentos.get(id)!.estado = ok ? 'confirmado' : 'falha_confirmacao';
      return Promise.resolve();
    }),
  };
  const pedidos = {
    obter: vi.fn().mockResolvedValue(pedido),
    mudarEstado: vi.fn().mockResolvedValue(undefined),
  };
  const eventos = { registrar: vi.fn().mockResolvedValue(undefined) };
  const pessoa = { passar: vi.fn().mockResolvedValue(undefined) };
  const chat = { gravarDoBot: vi.fn().mockResolvedValue(undefined) };
  const aviso = { avisar: vi.fn().mockResolvedValue(true) };
  const conferencia = {
    conferirResumo: vi.fn().mockResolvedValue('ok' as const),
  };
  const service = new PagamentosService(
    repo as unknown as PagamentosRepository,
    pedidos as unknown as PedidosRepository,
    provedor,
    eventos,
    pessoa,
    chat,
    aviso,
    conferencia,
  );
  return {
    service,
    repo,
    pedidos,
    eventos,
    pessoa,
    chat,
    aviso,
    provedor,
    conferencia,
  };
}

describe('PagamentosService', () => {
  it('gera o link uma vez só, com o valor do pedido gravado', async () => {
    const { service, repo, pedidos, eventos, chat } = montar();

    const a = await service.gerarLink(PEDIDO.id);
    const b = await service.gerarLink(PEDIDO.id);

    expect(a).toEqual(b);
    expect(a.url).toBe(`http://localhost:3000/pagar/${PEDIDO.id}`);
    expect(a.mensagem).toBe(`Pronto! Aqui está o link para pagar: ${a.url}`);
    expect(repo.criar).toHaveBeenCalledTimes(1);
    expect(repo.criar).toHaveBeenCalledWith(
      expect.objectContaining({ valorCentavos: 3990, provedor: 'falso' }),
    );
    expect(pedidos.mudarEstado).toHaveBeenCalledWith(PEDIDO.id, 'link_gerado');
    expect(chat.gravarDoBot).toHaveBeenCalledWith('c1', a.mensagem, 'vic');
    expect(eventos.registrar).toHaveBeenCalledWith(
      expect.objectContaining({ tipo: 'link_gerado', conversaId: 'c1' }),
    );
  });

  it('resumo substituído (cancelado) não gera link: 1 linha oferecendo resumo novo', async () => {
    const { service, pessoa, chat } = montar({
      ...PEDIDO,
      estado: 'cancelado',
    });
    await expect(service.gerarLink(PEDIDO.id)).rejects.toThrow(
      FRASE_RESUMO_VENCIDO,
    );
    expect(chat.gravarDoBot).toHaveBeenCalledWith(
      'c1',
      FRASE_RESUMO_VENCIDO,
      'vic',
    );
    expect(pessoa.passar).not.toHaveBeenCalled();
  });

  it('resumo vencido ou com preço mudado: expira o pedido e não chama a equipe', async () => {
    for (const [situacao, frase] of [
      ['vencido', FRASE_RESUMO_VENCIDO],
      ['mudou', FRASE_PRECO_MUDOU],
    ] as const) {
      const { service, conferencia, pedidos, repo, pessoa } = montar();
      conferencia.conferirResumo.mockResolvedValue(situacao);
      const erro = await service.gerarLink(PEDIDO.id).catch((e: unknown) => e);
      expect(erro).toBeInstanceOf(ConflictException);
      expect((erro as Error).message).toBe(frase);
      expect(pedidos.mudarEstado).toHaveBeenCalledWith(PEDIDO.id, 'expirado');
      expect(repo.criar).not.toHaveBeenCalled();
      expect(pessoa.passar).not.toHaveBeenCalled();
    }
  });

  it('pedido inexistente: 404', async () => {
    const { service, pedidos } = montar();
    pedidos.obter.mockResolvedValue(undefined);
    await expect(service.gerarLink(PEDIDO.id)).rejects.toThrow(
      'não encontrado',
    );
  });

  it('provedor falhou: chama a equipe e responde com a frase da equipe', async () => {
    const provedor = new FalsoPagamento();
    vi.spyOn(provedor, 'gerarLink').mockRejectedValue(new Error('fora do ar'));
    const { service, pessoa } = montar(PEDIDO, provedor);

    await expect(service.gerarLink(PEDIDO.id)).rejects.toThrow(
      'Vou chamar a equipe da Kubica',
    );
    expect(pessoa.passar).toHaveBeenCalledWith('c1', 'falha_pagamento', 'vic', {
      pedidoId: PEDIDO.id,
    });
  });

  it('pago → pedido pago, evento, mensagem e só então confirmar no provedor', async () => {
    const { service, pedidos, eventos, chat, aviso, provedor } = montar();
    const { pagamentoId } = await service.gerarLink(PEDIDO.id);

    const p = await service.registrarPago(pagamentoId);
    await service.registrarPago(pagamentoId); // aviso repetido

    // A cliente recebe o aviso de pago uma vez só (no WhatsApp, pelo gateway).
    expect(aviso.avisar).toHaveBeenCalledTimes(1);
    expect(aviso.avisar).toHaveBeenCalledWith(
      'c1',
      'Pagamento recebido! Seu pedido já está com a equipe da Kubica.',
    );

    expect(p.estado).toBe('confirmado');
    expect(pedidos.mudarEstado).toHaveBeenCalledWith(PEDIDO.id, 'pago');
    expect(eventos.registrar).toHaveBeenCalledWith(
      expect.objectContaining({
        tipo: 'pago',
        dados: { pedidoId: PEDIDO.id, valorCentavos: 3990 },
      }),
    );
    expect(chat.gravarDoBot).toHaveBeenLastCalledWith(
      'c1',
      'Pagamento recebido! Seu pedido já está com a equipe da Kubica.',
      'vic',
    );
    expect(provedor.confirmados).toEqual([`falso-${PEDIDO.id}`]);
  });

  it('pago mas a confirmação falhou: fica marcado e vai para a equipe', async () => {
    const provedor = new FalsoPagamento();
    vi.spyOn(provedor, 'confirmar').mockRejectedValue(new Error('500'));
    const { service, pessoa } = montar(PEDIDO, provedor);
    const { pagamentoId } = await service.gerarLink(PEDIDO.id);

    const p = await service.registrarPago(pagamentoId);

    expect(p.estado).toBe('falha_confirmacao');
    expect(pessoa.passar).toHaveBeenCalledWith(
      'c1',
      'falha_confirmacao',
      'vic',
      {
        pedidoId: PEDIDO.id,
      },
    );
  });

  it('página "Pagar (teste)": itens, total e estado, sem dados pessoais', async () => {
    const pedido: Pedido = {
      ...PEDIDO,
      itens: [
        {
          refProduto: 'p',
          refVariacao: 'v',
          nome: 'Clicker Barra de Chocolate',
          variacao: 'Quantidade de botões: 2',
          quantidade: 1,
          precoUnitCentavos: 3990,
        },
      ],
    };
    const { service } = montar(pedido);
    const { pagamentoId } = await service.gerarLink(PEDIDO.id);

    const t = await service.pagamentoTeste(PEDIDO.id);

    expect(t).toEqual({
      pagamentoId,
      estado: 'aguardando',
      itens: [
        {
          descricao: '1x Clicker Barra de Chocolate (Quantidade de botões: 2)',
          valor: 'R$ 39,90',
        },
      ],
      subtotal: 'R$ 39,90',
      frete: 'a combinar',
      total: 'R$ 39,90',
    });
    expect(JSON.stringify(t)).not.toContain('ana@exemplo.com');
    await service.registrarPago(pagamentoId);
    expect((await service.pagamentoTeste(PEDIDO.id)).estado).toBe('confirmado');
  });

  it('página "Pagar (teste)": sem link gerado ou com outro provedor, 404', async () => {
    const { service } = montar();
    await expect(service.pagamentoTeste(PEDIDO.id)).rejects.toThrow(
      NotFoundException,
    );
    const outro = new FalsoPagamento();
    Object.defineProperty(outro, 'nome', { value: 'nuvemshop-rascunho' });
    const comOutro = montar(PEDIDO, outro);
    await comOutro.service.gerarLink(PEDIDO.id);
    await expect(comOutro.service.pagamentoTeste(PEDIDO.id)).rejects.toThrow(
      NotFoundException,
    );
  });
});
