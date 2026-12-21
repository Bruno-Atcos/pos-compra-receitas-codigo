import { test } from "node:test";
import assert from "node:assert/strict";
import {
  validarEventoPagamento,
  selecionarReceitas,
  processarEventoPagamento,
} from "../src/pos-compra.js";

const eventoValido = {
  tipo: "pagamento.confirmado",
  pedidoId: "PED-1001",
  cliente: { nome: "Maria Exemplo", email: "maria@exemplo.com" },
  itens: [{ categoria: "peixe" }, { categoria: "camarao" }],
};

test("valida evento de pagamento confirmado", () => {
  assert.deepEqual(validarEventoPagamento(eventoValido), { ok: true });
});

test("ignora evento que não é confirmação de pagamento", () => {
  const r = validarEventoPagamento({ ...eventoValido, tipo: "pagamento.pendente" });
  assert.equal(r.ok, false);
});

test("recusa evento sem e-mail do cliente", () => {
  const r = validarEventoPagamento({ ...eventoValido, cliente: { nome: "Maria" } });
  assert.equal(r.ok, false);
});

test("seleciona receitas das categorias compradas sem duplicar", () => {
  const receitas = selecionarReceitas([
    { categoria: "peixe" },
    { categoria: "peixe" },
    { categoria: "categoria_sem_receita" },
  ]);
  assert.equal(receitas.length, 2);
});

test("envia e-mail uma única vez mesmo com webhook reenviado", async () => {
  const enviados = [];
  const deps = {
    eventosProcessados: new Set(),
    enviarEmail: async (email) => enviados.push(email),
  };

  const primeiro = await processarEventoPagamento(eventoValido, deps);
  const reenvio = await processarEventoPagamento(eventoValido, deps);

  assert.equal(primeiro.status, "enviado");
  assert.equal(reenvio.status, "duplicado");
  assert.equal(enviados.length, 1);
  assert.match(enviados[0].texto, /Olá, Maria!/);
  assert.match(enviados[0].texto, /Moqueca rápida/);
});

test("pedido sem receita cadastrada não gera e-mail", async () => {
  const enviados = [];
  const r = await processarEventoPagamento(
    { ...eventoValido, pedidoId: "PED-1002", itens: [{ categoria: "bebida" }] },
    { eventosProcessados: new Set(), enviarEmail: async (e) => enviados.push(e) },
  );
  assert.equal(r.status, "sem_receitas");
  assert.equal(enviados.length, 0);
});
