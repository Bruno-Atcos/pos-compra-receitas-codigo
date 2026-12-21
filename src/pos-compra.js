// Pós-compra inteligente — núcleo da automação (exemplo sanitizado).
//
// Recriação didática, com dados fictícios, da lógica de uma automação real
// de pós-compra: quando o pagamento é confirmado, o cliente recebe por
// e-mail um link com vídeo de receitas para os itens que comprou.
//
// Decisões técnicas demonstradas aqui:
// 1. Idempotência — gateways de pagamento reenviam webhooks; o mesmo
//    evento nunca pode gerar dois e-mails.
// 2. Validação de entrada — evento malformado é recusado com motivo claro,
//    em vez de quebrar no meio do fluxo.
// 3. Seleção de conteúdo por item — cada categoria comprada mapeia para
//    receitas; item sem receita cadastrada simplesmente não entra.
// 4. Payload de e-mail desacoplado — quem envia (SMTP, API transacional,
//    n8n) recebe um objeto pronto e não conhece a regra de negócio.

const RECEITAS_POR_CATEGORIA = {
  peixe: [
    { titulo: "Moqueca rápida de peixe branco", video: "https://exemplo.com/videos/moqueca-rapida" },
    { titulo: "Peixe grelhado com ervas em 15 minutos", video: "https://exemplo.com/videos/peixe-grelhado" },
  ],
  camarao: [
    { titulo: "Camarão alho e óleo sem erro", video: "https://exemplo.com/videos/camarao-alho-oleo" },
  ],
  frutos_do_mar: [
    { titulo: "Risoto de frutos do mar para iniciantes", video: "https://exemplo.com/videos/risoto-frutos-do-mar" },
  ],
};

/**
 * Valida o evento de pagamento vindo do webhook do gateway.
 * Retorna { ok: true } ou { ok: false, motivo }.
 */
export function validarEventoPagamento(evento) {
  if (!evento || typeof evento !== "object") {
    return { ok: false, motivo: "evento ausente" };
  }
  if (evento.tipo !== "pagamento.confirmado") {
    return { ok: false, motivo: `tipo ignorado: ${evento.tipo ?? "(sem tipo)"}` };
  }
  if (!evento.pedidoId) return { ok: false, motivo: "pedidoId ausente" };
  if (!evento.cliente?.email) return { ok: false, motivo: "e-mail do cliente ausente" };
  if (!Array.isArray(evento.itens) || evento.itens.length === 0) {
    return { ok: false, motivo: "pedido sem itens" };
  }
  return { ok: true };
}

/** Seleciona as receitas das categorias compradas, sem repetir vídeo. */
export function selecionarReceitas(itens, catalogo = RECEITAS_POR_CATEGORIA) {
  const vistos = new Set();
  const selecionadas = [];
  for (const item of itens) {
    for (const receita of catalogo[item.categoria] ?? []) {
      if (!vistos.has(receita.video)) {
        vistos.add(receita.video);
        selecionadas.push(receita);
      }
    }
  }
  return selecionadas;
}

/** Monta o payload do e-mail transacional (quem envia é outro módulo). */
export function montarEmailPosCompra({ cliente, pedidoId, receitas }) {
  const primeiroNome = (cliente.nome ?? "").trim().split(" ")[0] || "cliente";
  const lista = receitas.map((r) => `- ${r.titulo}: ${r.video}`).join("\n");
  return {
    para: cliente.email,
    assunto: `Obrigado pela compra! Receitas para o seu pedido ${pedidoId}`,
    texto:
      `Olá, ${primeiroNome}!\n\n` +
      `Seu pagamento foi confirmado. Para aproveitar o que você comprou, ` +
      `separamos vídeos de receitas:\n\n${lista}\n\nBom apetite!`,
  };
}

/**
 * Processa um evento de webhook de pagamento.
 *
 * @param {object} evento - payload do gateway (ver examples/evento-pagamento.json)
 * @param {object} deps
 * @param {Set<string>} deps.eventosProcessados - loja de idempotência
 *        (em produção: tabela com chave única no PostgreSQL)
 * @param {(email: object) => Promise<void>} deps.enviarEmail - envio real
 * @returns {Promise<{status: string, motivo?: string, email?: object}>}
 */
export async function processarEventoPagamento(evento, { eventosProcessados, enviarEmail }) {
  const validacao = validarEventoPagamento(evento);
  if (!validacao.ok) return { status: "ignorado", motivo: validacao.motivo };

  if (eventosProcessados.has(evento.pedidoId)) {
    return { status: "duplicado", motivo: "pedido já processado (webhook reenviado)" };
  }

  const receitas = selecionarReceitas(evento.itens);
  if (receitas.length === 0) {
    return { status: "sem_receitas", motivo: "nenhuma categoria comprada tem receita cadastrada" };
  }

  const email = montarEmailPosCompra({
    cliente: evento.cliente,
    pedidoId: evento.pedidoId,
    receitas,
  });

  // Marca como processado ANTES de enviar: se o gateway reenviar o webhook
  // enquanto o envio está em andamento, o segundo evento cai no duplicado.
  eventosProcessados.add(evento.pedidoId);
  await enviarEmail(email);
  return { status: "enviado", email };
}
