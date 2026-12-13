import type { PagamentoTeste } from '../whatsapp/vic.cliente.js';

function escapar(t: string): string {
  return t
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const ESTILO = `
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center;
    font-family: "Segoe UI", Helvetica, Arial, sans-serif; background: #f0f2f5; color: #111b21; }
  .cartao { width: 100%; max-width: 420px; background: #fff; border-radius: 12px;
    box-shadow: 0 2px 12px rgba(0,0,0,.12); overflow: hidden; }
  .faixa { background: #fff3c4; color: #5c4400; padding: 10px 16px; font-size: 13px;
    border-bottom: 1px solid #f0dc8a; }
  .conteudo { padding: 20px 20px 24px; }
  h1 { margin: 0 0 4px; font-size: 20px; }
  .loja { margin: 0 0 16px; color: #667781; font-size: 14px; }
  table { width: 100%; border-collapse: collapse; font-size: 14px; }
  td { padding: 6px 0; vertical-align: top; }
  td.valor { text-align: right; white-space: nowrap; padding-left: 12px; }
  tr.total td { border-top: 1px solid #e9edef; padding-top: 10px; font-weight: 700; font-size: 16px; }
  .rodape { color: #667781; font-size: 13px; }
  button { width: 100%; margin-top: 18px; padding: 13px; border: 0; border-radius: 24px;
    background: #008069; color: #fff; font: inherit; font-size: 16px; font-weight: 600; cursor: pointer; }
  button:disabled { background: #8696a0; cursor: default; }
  .resultado { margin: 14px 0 0; font-size: 14px; text-align: center; min-height: 1.4em; }
  .ok { color: #008069; font-weight: 600; }
  .erro { color: #b3261e; }
`;

/** Página "Pagar (teste)": deixa claro que é simulado e chama simular-pago. */
export function paginaPagar(p: PagamentoTeste): string {
  const pago = p.estado !== 'aguardando';
  const linhas = p.itens
    .map(
      (i) =>
        `<tr><td>${escapar(i.descricao)}</td><td class="valor">${escapar(i.valor)}</td></tr>`,
    )
    .join('');
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Pagar (teste) · Kubica</title>
<style>${ESTILO}</style>
</head>
<body>
<main class="cartao">
  <div class="faixa"><strong>Pagamento simulado.</strong> Nenhum dinheiro é cobrado: esta página só existe no modo de pagamento falso, para a demonstração.</div>
  <div class="conteudo">
    <h1>Pagar (teste)</h1>
    <p class="loja">Kubica · pedido pela VIC</p>
    <table>
      ${linhas}
      <tr><td class="rodape">Subtotal</td><td class="valor rodape">${escapar(p.subtotal)}</td></tr>
      <tr><td class="rodape">Frete</td><td class="valor rodape">${escapar(p.frete)}</td></tr>
      <tr class="total"><td>Total</td><td class="valor">${escapar(p.total)}</td></tr>
    </table>
    <button id="pagar" type="button"${pago ? ' disabled' : ''}>${pago ? 'Pago' : 'Pagar'}</button>
    <p class="resultado${pago ? ' ok' : ''}" id="resultado" aria-live="polite">${pago ? 'Este pedido já foi pago. Volte para a conversa.' : ''}</p>
  </div>
</main>
<script>
(function () {
  var botao = document.getElementById('pagar');
  var resultado = document.getElementById('resultado');
  botao.addEventListener('click', function () {
    botao.disabled = true;
    botao.textContent = 'Pagando…';
    fetch(location.pathname, { method: 'POST' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function () {
        botao.textContent = 'Pago';
        resultado.className = 'resultado ok';
        resultado.textContent = 'Pagamento simulado recebido! Volte para a conversa.';
      })
      .catch(function () {
        botao.disabled = false;
        botao.textContent = 'Pagar';
        resultado.className = 'resultado erro';
        resultado.textContent = 'Não deu certo. Confira se a VIC está no ar e tente de novo.';
      });
  });
})();
</script>
</body>
</html>`;
}

export function paginaNaoEncontrada(): string {
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>Pagar (teste) · Kubica</title>
<style>${ESTILO}</style></head>
<body><main class="cartao"><div class="conteudo"><h1>Link não encontrado</h1>
<p class="loja">Este link de pagamento de teste não existe ou ainda não foi gerado.</p></div></main></body></html>`;
}
