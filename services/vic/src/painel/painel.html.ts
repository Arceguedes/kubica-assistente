import type { Painel } from './painel.service.js';

/** Escapa texto para HTML (resumo e fatos vêm do banco). */
export function esc(valor: string | number | null | undefined): string {
  return String(valor ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function lista(registro: Record<string, number>): string {
  const itens = Object.entries(registro).sort((a, b) => b[1] - a[1]);
  if (!itens.length) return '<p class="vazio">Nada no período.</p>';
  return `<ul>${itens.map(([k, v]) => `<li>${esc(k)}: <b>${v}</b></li>`).join('')}</ul>`;
}

function fatos(f: Record<string, unknown>): string {
  const pedido = f.pedido as
    { itens?: string[]; total?: string; estado?: string } | undefined;
  const partes = [`intenção: ${esc(typeof f.intencao === 'string' ? f.intencao : '-')}`];
  if (pedido) {
    partes.push(
      `pedido ${esc(pedido.estado)}: ${esc((pedido.itens ?? []).join(', '))} (${esc(pedido.total)})`,
    );
  }
  return partes.join('<br>');
}

/** Página do painel: HTML simples, sem script nem recurso externo. */
export function paginaPainel(p: Painel): string {
  const funil = p.funil
    .map(
      (e) =>
        `<tr><td>${esc(e.rotulo)}</td><td class="n">${e.conversas}</td><td class="n">${esc(e.taxa)}</td></tr>`,
    )
    .join('');
  const fila = p.fila.length
    ? `<table><tr><th>Esperando</th><th>Motivo</th><th>Resumo da IA</th><th>Fatos</th><th>Conversa</th></tr>${p.fila
        .map(
          (f) =>
            `<tr><td class="n">${f.esperandoMin} min</td><td>${esc(f.motivo)}</td><td>${
              f.resumo
                ? esc(f.resumo).replace(/\n/g, '<br>')
                : '<span class="vazio">sem resumo</span>'
            }</td><td>${fatos(f.fatos)}</td><td><code>${esc(f.conversaId)}</code></td></tr>`,
        )
        .join('')}</table>`
    : '<p class="vazio">Ninguém esperando.</p>';
  const tempo = p.respostas.total
    ? `${p.respostas.mediaMs} ms em média, p90 ${p.respostas.p90Ms} ms (${p.respostas.total} respostas)`
    : 'sem respostas no período';
  return `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Painel da VIC</title>
<style>
body{font-family:system-ui,sans-serif;margin:24px;color:#1d1d1f;background:#fafafa}
h1{margin:0 0 4px}h2{margin-top:28px}.sub{color:#666;margin:0 0 16px}
.cards{display:flex;gap:12px;flex-wrap:wrap}.card{background:#fff;border:1px solid #ddd;border-radius:8px;padding:12px 16px;min-width:140px}
.card b{display:block;font-size:24px}table{border-collapse:collapse;background:#fff}
td,th{border:1px solid #ddd;padding:6px 10px;text-align:left;vertical-align:top}.n{text-align:right;white-space:nowrap}
.vazio{color:#888}code{font-size:12px}
</style></head><body>
<h1>Painel da VIC</h1>
<p class="sub">Últimos ${p.periodoDias} dias · gerado em ${esc(p.geradoEm)} · sem dados pessoais</p>
<div class="cards">
<div class="card">Conversas<b>${p.conversas}</b></div>
<div class="card">Pedidos pagos<b>${p.pedidos.pagos}</b></div>
<div class="card">Receita<b>${esc(p.pedidos.receita)}</b></div>
<div class="card">Ticket médio<b>${esc(p.pedidos.ticketMedio ?? '-')}</b></div>
<div class="card">Plano B<b>${p.planoB}</b></div>
<div class="card">Esperando pessoa<b>${p.fila.length}</b></div>
</div>
<h2>Fila da equipe</h2>${fila}
<h2>Funil</h2><table><tr><th>Etapa</th><th>Conversas</th><th>Do topo</th></tr>${funil}</table>
<h2>Intenções</h2>${lista(p.intencoes)}
<h2>Passagens para pessoa</h2>${lista(p.passagens)}
<h2>Tempo de resposta</h2><p>${esc(tempo)}</p>
</body></html>`;
}
