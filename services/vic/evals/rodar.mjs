// Eval da VIC: conversa de verdade com cada caso de evals/casos.json, dentro
// do processo (sem subir o servidor), e mostra o placar e o contador de
// "número inventado" (número no texto da IA que não veio da cliente, de
// ferramenta nem do código).
//
// Uso (dentro de services/vic): npm run eval [-- --caso <id> ...] [-- --manter]
// Gasta crédito: usa a IA e o catálogo do arquivo de variáveis da raiz.
// O pagamento fica sempre no modo falso, e as conversas do eval são
// apagadas no fim (--manter deixa no banco para olhar no painel).
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';

// Nunca gera cobrança de verdade durante o eval.
process.env.PAGAMENTO_PROVEDOR = 'falso';

const DIST = join(import.meta.dirname, '..', 'dist');
const importar = (m) => import(pathToFileURL(join(DIST, m)).href);
const { AppModule } = await importar('app.module.js');
const { ChatService } = await importar('chat/chat.service.js');
const { ModeloLinguagem } = await importar('ia/modelo-linguagem.js');
const { PG_POOL } = await importar('database/database.module.js');
const { avaliar, placar, validarCasos } = await importar('evals/avaliacao.js');
const { semCumprimento } = await importar('chat/chat.service.js');

const args = process.argv.slice(2);
const filtro = args.flatMap((a, i) => (args[i - 1] === '--caso' ? [a] : []));
const manter = args.includes('--manter');

const todos = JSON.parse(
  readFileSync(join(import.meta.dirname, 'casos.json'), 'utf8'),
);
const erros = validarCasos(todos);
if (erros.length) {
  console.error(`casos.json inválido:\n- ${erros.join('\n- ')}`);
  process.exit(1);
}
const casos = filtro.length
  ? todos.filter((c) => filtro.includes(c.id))
  : todos;

const app = await NestFactory.createApplicationContext(AppModule, {
  logger: ['error', 'warn'],
});
const config = app.get(ConfigService);
const chat = app.get(ChatService);
const pool = app.get(PG_POOL);
const modelo = app.get(ModeloLinguagem);

const ia = config.get('IA_PROVEDOR') || 'anthropic';
console.log(
  `Eval da VIC: ${casos.length} casos | IA ${ia} (${config.get('IA_MODELO') || 'padrão'}) | ` +
    `catálogo ${config.get('CATALOGO_PROVEDOR') || 'arquivo'} | pagamento falso\n`,
);
if (ia === 'falso') {
  console.warn(
    'Atenção: IA_PROVEDOR=falso, o placar não diz nada sobre a VIC.\n',
  );
}

// Embrulha o modelo dos agentes: separa o texto escrito pela IA e guarda as
// fontes que ela tinha (cliente, ferramentas, respostas anteriores).
let atual;
const conversarOriginal = modelo.conversar.bind(modelo);
modelo.conversar = (pedido) =>
  (async function* () {
    for (const m of pedido.mensagens) {
      for (const p of m.partes) {
        if (
          p.tipo === 'resultado_ferramenta' &&
          !atual.resultados.includes(p.conteudo)
        ) {
          atual.resultados.push(p.conteudo);
        }
      }
    }
    const fontes = [...atual.fontes, ...atual.resultados];
    let texto = '';
    for await (const ev of conversarOriginal(pedido)) {
      if (ev.tipo === 'texto') texto += ev.texto;
      if (ev.tipo === 'chamada_ferramenta') atual.ferramentas.push(ev.nome);
      yield ev;
    }
    if (texto.trim()) atual.textosIa.push({ texto, fontes });
  })();

const ids = [];
const resultados = [];
const relatorio = [];
const inicio = Date.now();
try {
  for (const caso of casos) {
    const conversaId = randomUUID();
    ids.push(conversaId);
    atual = { fontes: [], resultados: [], ferramentas: [], textosIa: [] };
    const respostas = [];
    let erro;
    try {
      for (const mensagem of caso.mensagens) {
        atual.fontes.push(mensagem);
        const antes = atual.textosIa.length;
        let resposta = '';
        for await (const pedaco of chat.responder(conversaId, mensagem)) {
          resposta += pedaco;
        }
        // Conta só o texto da IA que chegou à cliente: a versão barrada pela
        // checagem (e refeita) nunca foi enviada.
        const novos = atual.textosIa.splice(antes);
        atual.textosIa.push(
          ...novos.filter((t) =>
            resposta.includes(semCumprimento(t.texto).trim()),
          ),
        );
        respostas.push(resposta);
        atual.fontes.push(resposta);
        // Conversa com a equipe: o bot fica calado, não adianta seguir.
        if (await comPessoa(conversaId)) break;
      }
    } catch (err) {
      erro = err instanceof Error ? err.message : String(err);
    }

    const observado = {
      respostas,
      textosIa: atual.textosIa,
      ferramentas: atual.ferramentas,
      intencao: await primeiraIntencao(conversaId),
      pessoa: await comPessoa(conversaId),
      motivo: await motivoPassagem(conversaId),
    };
    const r = avaliar(caso, observado);
    if (erro) {
      r.passou = false;
      r.falhas.unshift(`erro: ${erro}`);
    }
    resultados.push(r);
    relatorio.push({
      ...r,
      mensagens: caso.mensagens.slice(0, respostas.length),
      respostas,
      ferramentas: observado.ferramentas,
      intencao: observado.intencao,
      pessoa: observado.pessoa,
      motivo: observado.motivo,
    });
    console.log(
      `${r.passou ? 'PASSOU' : 'FALHOU'}  ${caso.categoria.padEnd(12)} ${caso.id}` +
        (r.falhas.length ? `\n        ${r.falhas.join('\n        ')}` : ''),
    );
  }
} finally {
  if (!manter && ids.length) {
    await pool.query('DELETE FROM pedidos WHERE conversa_id = ANY($1)', [ids]);
    await pool.query('DELETE FROM conversas WHERE id = ANY($1)', [ids]);
  }
  await app.close();
}

const p = placar(resultados);
console.log('\nPlacar');
console.log(`  Total: ${p.passaram}/${p.total}`);
for (const [categoria, c] of Object.entries(p.porCategoria)) {
  console.log(`  ${categoria.padEnd(13)} ${c.passaram}/${c.total}`);
}
console.log(
  `  Número inventado: ${p.numerosInventados} (em ${p.casosComInventado} caso${p.casosComInventado === 1 ? '' : 's'})`,
);
console.log(`  Tempo: ${Math.round((Date.now() - inicio) / 1000)} s`);

const pasta = join(import.meta.dirname, 'resultados');
mkdirSync(pasta, { recursive: true });
const arquivo = join(
  pasta,
  `${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.json`,
);
writeFileSync(
  arquivo,
  JSON.stringify({ ia, placar: p, casos: relatorio }, null, 2),
);
console.log(`  Transcrições: ${arquivo}`);

async function comPessoa(id) {
  const { rows } = await pool.query(
    'SELECT estado FROM conversas WHERE id = $1',
    [id],
  );
  return rows[0]?.estado === 'aguardando_pessoa';
}

async function primeiraIntencao(id) {
  const { rows } = await pool.query(
    `SELECT dados->>'intencao' AS intencao FROM eventos
      WHERE conversa_id = $1 AND tipo = 'intencao' ORDER BY id LIMIT 1`,
    [id],
  );
  return rows[0]?.intencao ?? undefined;
}

async function motivoPassagem(id) {
  const { rows } = await pool.query(
    'SELECT motivo FROM passagens_pessoa WHERE conversa_id = $1 ORDER BY id DESC LIMIT 1',
    [id],
  );
  return rows[0]?.motivo ?? undefined;
}
