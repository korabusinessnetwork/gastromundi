// P-16: o arquivo movido para processados/ ou erros/ ganha a hora no nome,
// para nunca apagar um arquivo antigo de mesmo nome.
import { test } from "node:test";
import assert from "node:assert/strict";
import { nomeDeDestino } from "./destino.js";

const agora = new Date(2026, 11, 13, 9, 5, 7);

test("põe data e hora antes da extensão", () => {
  assert.equal(nomeDeDestino("cardapio.xlsx", agora), "cardapio 2026-12-13 09-05-07.xlsx");
});

test("arquivo sem extensão também", () => {
  assert.equal(nomeDeDestino("planilha", agora), "planilha 2026-12-13 09-05-07");
});
