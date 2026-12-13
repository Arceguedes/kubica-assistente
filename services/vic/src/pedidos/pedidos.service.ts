import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { Catalogo, disponivel } from '../catalogo/catalogo.js';
import { validarEmail, validarNome, validarUf } from './contato.js';
import { TabelaFrete } from './frete.js';
import {
  PedidosRepository,
  type ItemPedido,
  type Pedido,
} from './pedidos.repository.js';

export const MAX_ITENS = 10;
export const MAX_QUANTIDADE = 99;
/** Depois disso o resumo vence: o clique em "Gerar link" pede um resumo novo. */
export const VALIDADE_RESUMO_MS = 24 * 60 * 60_000;

/** Resultado da conferência do resumo na hora do clique. */
export type ConferenciaResumo = 'ok' | 'vencido' | 'mudou';

export interface ItemPedidoNovo {
  produtoId: unknown;
  variacaoId: unknown;
  quantidade: unknown;
}

export interface PedidoNovo {
  conversaId: string;
  agente: string;
  nome?: unknown;
  sobrenome?: unknown;
  email: unknown;
  uf: unknown;
  itens: unknown;
}

/** Problemas que a cliente pode resolver (o agente pergunta de novo). */
export class ErroPedido extends Error {
  constructor(readonly problemas: string[]) {
    super(problemas.join(' '));
    this.name = 'ErroPedido';
  }
}

/**
 * Monta o pedido só com dados do código: preço e estoque vêm do catálogo,
 * frete do data/fretes.json, dinheiro em centavos. O modelo só diz o que a
 * cliente escolheu.
 */
@Injectable()
export class PedidosService {
  constructor(
    private readonly repo: PedidosRepository,
    @Inject(Catalogo) private readonly catalogo: Catalogo,
    @Inject(TabelaFrete) private readonly frete: TabelaFrete,
  ) {}

  async preparar(novo: PedidoNovo): Promise<Pedido> {
    const problemas: string[] = [];
    const nome = validarNome(novo.nome);
    const sobrenome = validarNome(novo.sobrenome);
    const email = validarEmail(novo.email);
    const uf = validarUf(novo.uf);
    if (!nome) problemas.push('Falta o nome da cliente.');
    if (!sobrenome) {
      problemas.push(
        'Falta o sobrenome da cliente: pergunte só o sobrenome e chame de novo com o nome completo.',
      );
    }
    if (!email) problemas.push('O e-mail está faltando ou é inválido.');
    if (!uf) problemas.push('Falta o estado (UF) de entrega.');

    const itens: ItemPedido[] = [];
    const lista = Array.isArray(novo.itens)
      ? (novo.itens as ItemPedidoNovo[])
      : [];
    if (lista.length === 0) problemas.push('Nenhum item escolhido.');
    if (lista.length > MAX_ITENS) {
      problemas.push(`No máximo ${MAX_ITENS} itens por pedido.`);
    }
    for (const item of lista.slice(0, MAX_ITENS)) {
      const r = await this.item(item);
      if (typeof r === 'string') problemas.push(r);
      else itens.push(r);
    }
    if (problemas.length > 0 || !nome || !sobrenome || !email || !uf) {
      throw new ErroPedido(problemas);
    }

    const subtotal = itens.reduce(
      (soma, i) => soma + i.precoUnitCentavos * i.quantidade,
      0,
    );
    const frete = await this.frete.centavos(uf);
    const pedido: Pedido = {
      id: randomUUID(),
      conversaId: novo.conversaId,
      agente: novo.agente,
      estado: 'resumo',
      uf,
      contato: { nome, sobrenome, email },
      subtotalCentavos: subtotal,
      freteCentavos: frete ?? 0,
      freteACombinar: frete === undefined,
      totalCentavos: subtotal + (frete ?? 0),
      itens,
    };
    await this.repo.criar(pedido);
    return pedido;
  }

  /**
   * Na hora do "Gerar link": o resumo ainda vale? Vence depois de 24 h; e
   * preço, estoque ou variação que mudou no catálogo também invalidam.
   */
  async conferirResumo(
    pedido: Pedido,
    agora = Date.now(),
  ): Promise<ConferenciaResumo> {
    if (
      pedido.criadoEm &&
      agora - pedido.criadoEm.getTime() > VALIDADE_RESUMO_MS
    ) {
      return 'vencido';
    }
    for (const item of pedido.itens) {
      const produto = await this.catalogo.obter(item.refProduto);
      const variacao = produto?.variacoes.find(
        (v) => v.id === item.refVariacao,
      );
      if (
        !variacao ||
        !disponivel(variacao) ||
        variacao.precoCentavos !== item.precoUnitCentavos ||
        (variacao.estoque !== null && item.quantidade > variacao.estoque)
      ) {
        return 'mudou';
      }
    }
    return 'ok';
  }

  private async item(item: ItemPedidoNovo): Promise<ItemPedido | string> {
    const produtoId = typeof item?.produtoId === 'string' ? item.produtoId : '';
    const variacaoId =
      typeof item?.variacaoId === 'string' ? item.variacaoId : '';
    const quantidade = item?.quantidade;
    if (
      typeof quantidade !== 'number' ||
      !Number.isInteger(quantidade) ||
      quantidade < 1 ||
      quantidade > MAX_QUANTIDADE
    ) {
      return `Quantidade inválida (de 1 a ${MAX_QUANTIDADE}).`;
    }
    const produto = produtoId
      ? await this.catalogo.obter(produtoId)
      : undefined;
    const variacao = produto?.variacoes.find((v) => v.id === variacaoId);
    if (!produto || !variacao) {
      return `Produto ou variação não encontrado (${produtoId || '?'} / ${variacaoId || '?'}). Busque de novo com buscar_produtos.`;
    }
    if (!disponivel(variacao)) {
      return `${produto.nome} ${variacao.nome} está esgotado. Ofereça outra variação.`;
    }
    if (variacao.estoque !== null && quantidade > variacao.estoque) {
      return `Só há ${variacao.estoque} unidade(s) de ${produto.nome} ${variacao.nome}.`;
    }
    return {
      refProduto: produto.id,
      refVariacao: variacao.id,
      nome: produto.nome,
      variacao: variacao.nome,
      quantidade,
      precoUnitCentavos: variacao.precoCentavos,
    };
  }
}
