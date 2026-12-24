// Os chamados das mesas pelo QR Code (rodada 301), do lado da equipe.
//
// O banco guarda uma linha por mesa e motivo (`chamados_da_mesa`, migration
// 20270421) e a regrava a cada chamado novo, com a `vez` um número acima. Aqui
// ficam as contas puras: qual linha vale, quem está esperando e o que a tela
// escreve.
import { isErroDeRede } from "@/lib/offline/rede";
import { recusaDaMensalidade } from "@/features/caixa/regras/avisosDoCancelamento";
import { tempoDaComanda } from "@/features/comandas/regras/tempoDaComanda";
import { rotuloDaMesa } from "./enderecoDaMesa";

/** O chamado que ninguém viu sai sozinho: a mesa já é de outro cliente. O mesmo prazo do banco. */
export const VALE_POR_MS = 2 * 60 * 60 * 1000;

export const ATENDER_SEM_INTERNET = "Sem internet, os outros aparelhos e a mesa não ficam sabendo. Confira a rede e toque de novo.";
const FALHOU = "Não deu para atender agora. Toque de novo.";
const MENSALIDADE =
  "O sistema está bloqueado pela mensalidade. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.";
const RECUSAS_NOSSAS = ["42501", "P0002"];
const TECNICO = /permission denied|violates|policy|does not exist|syntax|null value/i;

// O banco não entrega chamado aberto que já venceu, nem do futuro. Se a hora parece uma
// dessas, errado é o relógio deste aparelho, e a espera conta de quando o chamado chegou
// aqui: antes, o computador adiantado escondia a mesa que tinha acabado de chamar.
function noRelogioDaqui(linha, conhecida, agora) {
  if (linha.atendido_em) return linha;
  // A releitura traz a mesma linha: a espera não recomeça.
  if (conhecida?.vez === linha.vez) return { ...linha, chamado_em: conhecida.chamado_em };
  const espera = agora - Date.parse(linha.chamado_em);
  return espera >= 0 && espera < VALE_POR_MS ? linha : { ...linha, chamado_em: new Date(agora).toISOString() };
}

/**
 * Aplica uma linha (do tempo real, da lista ou da resposta do banco) sobre o mapa
 * `{ [id]: linha }`. Vale a vez maior; na mesma vez, o atendido não volta a abrir.
 */
export function aplicarChamado(chamados, linha, agora) {
  if (!linha?.id) return chamados;
  const atual = chamados[linha.id];
  if (atual && (atual.vez > linha.vez || (atual.vez === linha.vez && atual.atendido_em && !linha.atendido_em))) return chamados;
  return { ...chamados, [linha.id]: noRelogioDaqui(linha, atual, agora) };
}

/** A lista lida do banco, que só traz os abertos. O que já se sabia atendido fica, para o aviso atrasado não o reabrir. */
export function chamadosDaLista(linhas, antes, agora) {
  const lidas = new Set((linhas ?? []).map((l) => l.id));
  const base = Object.fromEntries(Object.entries(antes).filter(([id, c]) => c.atendido_em || lidas.has(id)));
  return (linhas ?? []).reduce((chamados, linha) => aplicarChamado(chamados, linha, agora), base);
}

const SAIU_DO_CAIXA = ["closed", "cancelada"];

/**
 * Quem está esperando, há mais tempo primeiro. A conta pedida por aqui vale enquanto
 * alguma das comandas de quando ela foi pedida está aberta: a mesa que pagou sai
 * sozinha, como na conta pedida pela equipe.
 */
export function chamadosAbertos(chamados, comandas, agora = Date.now()) {
  const abertas = new Set((comandas ?? []).filter((c) => !SAIU_DO_CAIXA.includes(c.status)).map((c) => c.id));
  return Object.values(chamados)
    .filter((c) => !c.atendido_em && agora - Date.parse(c.chamado_em) < VALE_POR_MS)
    .filter((c) => c.motivo !== "conta" || !Array.isArray(c.comandas) || c.comandas.some((id) => abertas.has(id)))
    .sort((a, b) => Date.parse(a.chamado_em) - Date.parse(b.chamado_em));
}

/** O chamado e a vez dele: o chamado novo da mesma mesa é outro. */
export const chaveDoChamado = (chamado) => `${chamado.id}:${chamado.vez}`;

/** "Chama o garçom" ou "Pede a conta". */
export function oQueAMesaPede(chamado) {
  return chamado.motivo === "conta" ? "Pede a conta" : "Chama o garçom";
}

/** "Chama o garçom há 3 min". */
export function tempoDoChamado(chamado, agora = Date.now()) {
  const { label } = tempoDaComanda(chamado.chamado_em, agora);
  return `${oQueAMesaPede(chamado)} ${label === "agora" ? "agora" : `há ${label.replace(/^(\d+)min$/, "$1 min")}`}`;
}

/** O aviso que some sozinho, para um chamado ou para vários que chegaram juntos. */
export function textoDoAvisoDeChamado(chamados) {
  const [primeiro, ...outros] = chamados;
  const mesa = rotuloDaMesa(primeiro.mesa);
  return outros.length === 0
    ? `${mesa} ${primeiro.motivo === "conta" ? "pede a conta" : "chama o garçom"}.`
    : `${mesa} e mais ${outros.length} estão chamando.`;
}

/** Quantas mesas estão chamando. A mesma mesa pode ter os dois motivos abertos. */
export function quantasMesasChamando(chamados) {
  return new Set(chamados.map((c) => c.mesa)).size;
}

/** "2 mesas chamando", ou vazio. */
export function textoDeMesasChamando(chamados) {
  const n = quantasMesasChamando(chamados);
  return n === 0 ? "" : `${n} ${n === 1 ? "mesa chamando" : "mesas chamando"}`;
}

/** A recusa do banco como a tela mostra. */
export function recusaDoChamado(error) {
  if (isErroDeRede(error)) return ATENDER_SEM_INTERNET;
  if (recusaDaMensalidade(error)) return MENSALIDADE;
  const mensagem = String(error?.message ?? "");
  // O banco confere quem atende pela mesma função do pedido de conta.
  if (mensagem === "Seu usuário não pode pedir a conta.") return "Seu usuário não pode atender os chamados das mesas.";
  if (RECUSAS_NOSSAS.includes(error?.code) && mensagem && !TECNICO.test(mensagem)) return mensagem;
  return FALHOU;
}

/** A recusa não tem explicação para a pessoa: é falha do sistema, e vai para o registro de erros. */
export function falhaSemExplicacao(mensagem) {
  return mensagem === FALHOU;
}
