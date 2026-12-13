// Confere o arquivo de exemplo de variáveis (nunca o arquivo real).
// Uso: npm run test:exemplo
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const exemplo = readFileSync(
  join(import.meta.dirname, "..", ".env.example"),
  "utf8",
);

/** Nomes definidos (linhas NOME=...), sem contar os comentados. */
const nomes = exemplo
  .split(/\r?\n/)
  .map((l) => /^([A-Z][A-Z0-9_]*)=/.exec(l)?.[1])
  .filter(Boolean);

test("nenhuma variável aparece duas vezes", () => {
  const repetidas = nomes.filter((n, i) => nomes.indexOf(n) !== i);
  assert.deepEqual(repetidas, []);
});

test("WHATSAPP_APP_SECRET aparece uma vez só", () => {
  assert.equal(nomes.filter((n) => n === "WHATSAPP_APP_SECRET").length, 1);
});

test("tem as variáveis que o gateway lê para o WhatsApp", () => {
  for (const n of [
    "WHATSAPP_TOKEN",
    "WHATSAPP_PHONE_NUMBER_ID",
    "WHATSAPP_APP_SECRET",
    "WHATSAPP_VERIFY_TOKEN",
    "WHATSAPP_API_VERSION",
    "CANAL_TOKEN",
  ]) {
    assert.ok(nomes.includes(n), `falta ${n}`);
  }
});

test("tem as variáveis da voz da VIC (Prompt 9), com HEX_ATIVA=false", () => {
  for (const n of ["WHATSAPP_HUMANO", "HEX_ATIVA", "LINK_PRIVACIDADE"]) {
    assert.ok(nomes.includes(n), `falta ${n}`);
  }
  assert.match(exemplo, /^HEX_ATIVA=false$/m);
});
