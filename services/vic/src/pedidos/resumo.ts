import { formatarReais } from '../catalogo/dinheiro.js';
import { variacaoNatural } from '../catalogo/variacao.js';
import { enderecoEmLinha } from './dados-pedido.js';
import type { Pedido } from './pedidos.repository.js';

/** Resumo do pedido montado pelo código (o modelo nunca escreve valores). */
export function resumoDoPedido(p: Pedido): string {
  const linhas = ['*Resumo do pedido*'];
  p.itens.forEach((i, n) => {
    const variacao = i.variacao ? ` (${variacaoNatural(i.variacao)})` : '';
    const total = formatarReais(i.precoUnitCentavos * i.quantidade);
    const cada =
      i.quantidade > 1 ? ` (${formatarReais(i.precoUnitCentavos)} cada)` : '';
    linhas.push(
      `${n + 1}. ${i.quantidade}x ${i.nome}${variacao}: ${total}${cada}`,
    );
  });
  linhas.push(`Subtotal: ${formatarReais(p.subtotalCentavos)}`);
  if (p.retirada) {
    linhas.push('Retirada na loja: sem frete');
    linhas.push(`*Total: ${formatarReais(p.totalCentavos)}*`);
  } else if (p.freteACombinar) {
    linhas.push(`Frete para ${p.uf}: a combinar`);
    linhas.push(
      `*Total: ${formatarReais(p.totalCentavos)} + frete a combinar*`,
    );
  } else {
    linhas.push(`Frete para ${p.uf}: ${formatarReais(p.freteCentavos)}`);
    linhas.push(`*Total: ${formatarReais(p.totalCentavos)}*`);
  }
  if (p.contato) {
    linhas.push(
      `Em nome de: ${p.contato.nome} ${p.contato.sobrenome} (${p.contato.email})`,
    );
  }
  if (p.entrega) linhas.push(`Entrega: ${enderecoEmLinha(p.entrega)}`);
  return linhas.join('\n');
}
