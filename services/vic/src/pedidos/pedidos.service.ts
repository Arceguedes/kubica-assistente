import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { Catalogo, disponivel } from '../catalogo/catalogo.js';
import { ConsultaCep } from '../cep/consulta-cep.js';
import {
  completos,
  juntarDados,
  ROTULOS,
  validarCep,
  type DadosPedido,
  type Juncao,
} from './dados-pedido.js';
import { DadosPedidoRepository } from './dados-pedido.repository.js';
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
/** Retirada é na loja, em Fortaleza: o pedido fica com CE e sem frete. */
export const UF_RETIRADA = 'CE';

/** Resultado da conferência do resumo na hora do clique. */
export type ConferenciaResumo = 'ok' | 'vencido' | 'mudou';

export interface ItemPedidoNovo {
  produtoId: unknown;
  variacaoId: unknown;
  quantidade: unknown;
}

/** Os dados da cliente vêm do registrar_dados_pedido (guardados por conversa). */
export interface PedidoNovo {
  conversaId: string;
  agente: string;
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
    @Inject(DadosPedidoRepository)
    private readonly dadosRepo: Pick<DadosPedidoRepository, 'obter' | 'salvar'>,
    @Optional()
    @Inject(ConsultaCep)
    private readonly cep?: ConsultaCep,
  ) {}

  /**
   * Junta os dados que a cliente mandou (já separados pela IA) com os que
   * estavam guardados; o código confere e-mail, CEP e UF. CEP novo: rua,
   * bairro, cidade e UF vêm da consulta de CEP (o que a cliente escreveu
   * vale mais); se a consulta falhar, a Vic pede o que falta.
   */
  async registrarDados(
    conversaId: string,
    novos: Record<string, unknown>,
  ): Promise<Juncao> {
    const antes = await this.dadosRepo.obter(conversaId);
    const cep = validarCep(novos.cep);
    if (cep && cep !== antes.cep && this.cep) {
      const achado = await this.cep.buscar(cep);
      if (achado) {
        const escrito = (c: string) =>
          novos[c] !== undefined && novos[c] !== null && novos[c] !== '';
        const doCep: Record<string, unknown> = {};
        for (const c of ['rua', 'bairro', 'cidade', 'uf'] as const) {
          // CEP novo troca o endereço antigo pelo da consulta.
          if (!escrito(c)) doCep[c] = achado[c] ?? null;
        }
        novos = { ...novos, ...doCep };
        // Endereço guardado de outro CEP não vale mais.
        for (const c of ['rua', 'bairro', 'cidade', 'uf'] as const) {
          if (doCep[c] === null) delete antes[c];
        }
      }
    }
    const juncao = juntarDados(antes, novos);
    await this.dadosRepo.salvar(conversaId, juncao.dados);
    return juncao;
  }

  dadosDaConversa(conversaId: string): Promise<DadosPedido> {
    return this.dadosRepo.obter(conversaId);
  }

  async preparar(novo: PedidoNovo): Promise<Pedido> {
    const problemas: string[] = [];
    const guardados = await this.dadosRepo.obter(novo.conversaId);
    const dados = completos(guardados);
    if (!dados) {
      const { faltando } = juntarDados(guardados, {});
      problemas.push(
        `Faltam dados da cliente: ${faltando.map((c) => ROTULOS[c as keyof typeof ROTULOS]).join(', ')}. ` +
          'Peça só isso, numa mensagem, e chame registrar_dados_pedido.',
      );
    }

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
    if (problemas.length > 0 || !dados) {
      throw new ErroPedido(problemas);
    }

    const subtotal = itens.reduce(
      (soma, i) => soma + i.precoUnitCentavos * i.quantidade,
      0,
    );
    // A UF do frete sai do endereço; retirada não tem frete.
    const uf = dados.entrega?.uf ?? UF_RETIRADA;
    const frete = dados.retirada ? 0 : await this.frete.centavos(uf);
    const pedido: Pedido = {
      id: randomUUID(),
      conversaId: novo.conversaId,
      agente: novo.agente,
      estado: 'resumo',
      uf,
      contato: {
        nome: dados.nome,
        sobrenome: dados.sobrenome,
        email: dados.email,
      },
      entrega: dados.entrega,
      retirada: dados.retirada,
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
