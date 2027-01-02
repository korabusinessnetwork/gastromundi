import { describe, it, expect } from "vitest";
import {
  fiadoDaVendaNaFila,
  trocarClienteNaFila,
  registroDaTrocaDeCliente,
  escolhidoNaoServe,
  avisoDaVendaComFiado,
  avisoDoClienteQueNaoServe,
  avisoDeQuemFicaComADivida,
  CLIENTE_EXCLUIDO_NA_VENDA,
  PERGUNTA_SEM_O_CLIENTE,
  EXPLICACAO_SEM_O_CLIENTE,
  ESCOLHER_OUTRO_CLIENTE,
  ENTRAR_PARA_ENVIAR_SEM_O_CLIENTE,
  ENTRAR_PARA_ESCOLHER_CLIENTE,
  ESCOLHER_QUANDO_A_INTERNET_VOLTAR,
} from "./clienteDaVendaGuardada";
import { destDoCliente } from "@/features/fiscal/regras/nfceVenda";

// Rodada 317 (decisão do dono de 2026-12-29): a venda guardada porque o cliente
// foi excluído (GMK03) sobe sem ele, ou, com fiado, com outro cliente escolhido.

// O CPF na nota como o fechamento da conta o monta para o cliente vinculado.
const DEST = destDoCliente({ documento: "529.982.247-25", documento_tipo: "cpf", nome: "João Antigo" });
const venda = (extra = {}) => ({
  id: "v-1", comanda: "21", total: 42, subtotal: 42, valorTaxa: 0, valorAjuste: 0,
  items: [{ id: 1, name: "Prato", price: 42, qty: 1 }], pagamentos: [{ metodo: "pix", valor: 42 }],
  cashier: "Carla Caixa", garcom: "Gabi", clienteId: "cli-excluido", at: "2026-12-28T20:15:00.000Z",
  dest: DEST, ...extra,
});
const opVenda = (dados = {}, extra = {}) => ({
  uid: "u-venda", tipo: "insert_venda", __tenant: "t-a", payload: { id: "v-1", data: venda(dados) },
  retida: { motivo: "cliente_excluido", codigo: "GMK03", em: "2026-12-28T20:20:00.000Z", vendaId: "v-1" },
  guardadaPorMotivo: { cliente_excluido: 1 }, enfileiradaEm: "2026-12-28T20:15:01.000Z", ...extra,
});
const opReceita = (dados = {}, extra = {}) => ({
  uid: "u-receita", tipo: "insert_lancamento", usuario: "carla", __tenant: "t-a",
  dados: { id: "r-1", tipo: "receita", valor: 42, status: "recebido", origem: "venda", venda_id: "v-1", cliente_id: "cli-excluido", competencia: "2026-12-28", ...dados },
  retida: { motivo: "venda_guardada", vendaId: "v-1" }, ...extra,
});
const opFiado = (dados = {}, extra = {}) => opReceita({ id: "f-1", valor: 30, status: "previsto", vencimento: "2027-01-27", ...dados }, { uid: "u-fiado", ...extra });
const opNota = (extra = {}) => ({
  uid: "u-nota", tipo: "emitir_nfce", vendaId: "v-1", venda: venda(), usuario: "carla", __tenant: "t-a",
  retida: { motivo: "venda_guardada", vendaId: "v-1" }, ...extra,
});
const quem = { usuario: "carla", nome: "Carla Caixa" };
const aplicar = (ops, mudancas) => ops.map((op) => (mudancas.has(op.uid) ? { ...op, ...mudancas.get(op.uid) } : op));

describe("fiadoDaVendaNaFila, quanto da venda ficou em fiado", () => {
  it("dinheiro, Pix e cartão: nada", () => {
    expect(fiadoDaVendaNaFila(opVenda(), [opVenda(), opReceita()])).toEqual({ fiado: 0, dividaNaFila: false });
  });

  it("a venda inteira ou só uma parte em fiado, pelo método como o fechamento o reconhece", () => {
    const dividida = opVenda({ pagamentos: [{ metodo: "pix", valor: 12 }, { metodo: " Fiado ", valor: 30 }] });
    expect(fiadoDaVendaNaFila(dividida, [dividida, opFiado()])).toEqual({ fiado: 30, dividaNaFila: true });
  });

  it("venda antiga, sem a lista de pagamentos, diz a forma no próprio registro", () => {
    const antiga = opVenda({ pagamentos: undefined, metodo: "fiado" });
    expect(fiadoDaVendaNaFila(antiga, [antiga]).fiado).toBe(42);
  });

  it("a conta a receber na fila vale como fiado, mesmo com a forma de pagamento com outro nome", () => {
    const outra = opVenda({ pagamentos: [{ metodo: "pendura", valor: 30 }] });
    expect(fiadoDaVendaNaFila(outra, [outra, opFiado()])).toEqual({ fiado: 30, dividaNaFila: true });
  });

  it("fiado sem a conta a receber na fila, ou com parte dela: a dívida não está guardada aqui", () => {
    const comFiado = opVenda({ pagamentos: [{ metodo: "fiado", valor: 30 }] });
    expect(fiadoDaVendaNaFila(comFiado, [comFiado])).toEqual({ fiado: 30, dividaNaFila: false });
    expect(fiadoDaVendaNaFila(comFiado, [comFiado, opFiado({ valor: 10 })]).dividaNaFila).toBe(false);
    expect(fiadoDaVendaNaFila(comFiado, [comFiado, opFiado({ venda_id: "v-9" })]).dividaNaFila).toBe(false);
    expect(fiadoDaVendaNaFila(comFiado, [comFiado, opFiado({}, { __tenant: "t-b" })]).dividaNaFila).toBe(false);
  });

  it("fiado de valor zero não gera dívida, e a venda sem os dados não quebra", () => {
    const zerado = opVenda({ pagamentos: [{ metodo: "pix", valor: 42 }, { metodo: "fiado", valor: 0 }] });
    expect(fiadoDaVendaNaFila(zerado, [zerado])).toEqual({ fiado: 0, dividaNaFila: false });
    expect(fiadoDaVendaNaFila({ tipo: "insert_venda", payload: null }, null)).toEqual({ fiado: 0, dividaNaFila: false });
  });
});

describe("trocarClienteNaFila, a mesma venda sem o cliente", () => {
  it("a venda, a receita e a nota saem da guarda juntas, e só o cliente muda", () => {
    const ops = [opVenda(), opReceita(), opNota()];
    const depois = aplicar(ops, trocarClienteNaFila(ops, "u-venda", "t-a", { quem }));
    const [v, r, n] = depois;
    const semOCliente = { ...venda(), clienteId: null, dest: { cpf: "52998224725" } };
    expect(v.payload).toEqual({ id: "v-1", data: semOCliente });
    expect(v.retida).toBeNull();
    expect(v.clienteTrocado).toEqual({ por: "carla", nome: "Carla Caixa", outroCliente: false });
    expect(r.dados).toEqual({ ...opReceita().dados, cliente_id: null });
    expect(r.usuario).toBe("carla");
    expect(r.retida).toBeNull();
    // A nota é a da mesma venda: fica o CPF confirmado na compra, sai o nome.
    expect(n).toEqual({ ...opNota(), venda: semOCliente, retida: null });
    // O resto da op (o estabelecimento, a hora, a contagem) não muda.
    expect(v).toMatchObject({ uid: "u-venda", __tenant: "t-a", enfileiradaEm: "2026-12-28T20:15:01.000Z", guardadaPorMotivo: { cliente_excluido: 1 } });
  });

  it("leva também a receita que ainda não foi marcada como guardada", () => {
    const ops = [opVenda(), opReceita({}, { retida: null })];
    expect(aplicar(ops, trocarClienteNaFila(ops, "u-venda", "t-a", { quem }))[1].dados.cliente_id).toBeNull();
  });

  // Ajuste da revisão: a nota guardada levava o nome do cliente excluído, e a tela
  // promete "sem o nome do cliente". O CNPJ segue o mesmo caminho, e quem não pediu
  // documento continua com a nota anônima.
  it.each([
    ["CNPJ", destDoCliente({ documento: "11.222.333/0001-81", documento_tipo: "cnpj", nome: "Bar do João" }), { cnpj: "11222333000181" }],
    ["o documento de outra pessoa, já sem nome", { cpf: "52998224725" }, { cpf: "52998224725" }],
    ["nota sem documento", null, null],
  ])("na nota fica só o documento: %s", (_caso, dest, esperado) => {
    const ops = [opVenda({ dest }), opNota({ venda: venda({ dest }) })];
    const [v, n] = aplicar(ops, trocarClienteNaFila(ops, "u-venda", "t-a", { quem }));
    expect([v.payload.data.dest, n.venda.dest]).toEqual([esperado, esperado]);
  });

  it("a nota guardada sem os dados da venda só sai da guarda", () => {
    const ops = [opVenda(), opNota({ venda: undefined })];
    expect(aplicar(ops, trocarClienteNaFila(ops, "u-venda", "t-a", { quem }))[1]).toEqual({ ...ops[1], retida: null });
  });

  // O Receber repetido sem internet guarda a mesma venda duas vezes, com o mesmo id.
  // Solta só uma, a outra continuaria guardada e seguraria a receita com ela.
  it("a mesma venda guardada duas vezes na fila sai inteira, com um registro só", () => {
    const ops = [opVenda(), opReceita(), opVenda({}, { uid: "u-repetida" })];
    const [v, , repetida] = aplicar(ops, trocarClienteNaFila(ops, "u-venda", "t-a", { quem }));
    expect(repetida.payload).toEqual(v.payload);
    expect(repetida.retida).toBeNull();
    expect([v.clienteTrocado, repetida.clienteTrocado]).toEqual([expect.objectContaining({ por: "carla" }), undefined]);
  });

  it("não encosta em outra venda, em outro estabelecimento nem no que não depende dela", () => {
    const ops = [
      opVenda(),
      opVenda({ id: "v-2" }, { uid: "u-2", payload: { id: "v-2", data: venda({ id: "v-2" }) } }),
      opReceita({ venda_id: "v-2" }, { uid: "u-3" }),
      opReceita({}, { uid: "u-4", __tenant: "t-b" }),
      { uid: "u-5", tipo: "rpc_baixar_estoque", produtoId: 1, qtd: 1, __tenant: "t-a" },
      { uid: "u-6", tipo: "insert_lancamento", dados: null, __tenant: "t-a" },
    ];
    expect([...trocarClienteNaFila(ops, "u-venda", "t-a", { quem }).keys()]).toEqual(["u-venda"]);
  });

  it("com fiado, sem outro cliente não troca nada", () => {
    const dividida = opVenda({ pagamentos: [{ metodo: "pix", valor: 12 }, { metodo: "fiado", valor: 30 }] });
    const ops = [dividida, opReceita({ valor: 12 }), opFiado()];
    expect(trocarClienteNaFila(ops, "u-venda", "t-a", { quem })).toBeNull();
    // A conta a receber na fila basta para a recusa, mesmo que a forma não diga fiado.
    expect(trocarClienteNaFila([opVenda(), opFiado()], "u-venda", "t-a", { quem })).toBeNull();
  });

  it("com fiado e outro cliente, a venda, a receita e a dívida vão para ele", () => {
    const dividida = opVenda({ pagamentos: [{ metodo: "pix", valor: 12 }, { metodo: "fiado", valor: 30 }] });
    const ops = [dividida, opReceita({ valor: 12 }), opFiado(), opNota({ venda: dividida.payload.data })];
    const [v, r, f, n] = aplicar(ops, trocarClienteNaFila(ops, "u-venda", "t-a", { clienteId: "cli-novo", quem }));
    const comOutro = { ...dividida.payload.data, clienteId: "cli-novo", dest: { cpf: "52998224725" } };
    expect(v.payload.data).toEqual(comOutro);
    // Nem o nome do primeiro, nem o do segundo: o documento é de quem comprou.
    expect(n.venda).toEqual(comOutro);
    expect(v.clienteTrocado).toEqual({ por: "carla", nome: "Carla Caixa", outroCliente: true });
    expect(r.dados).toEqual({ ...ops[1].dados, cliente_id: "cli-novo" });
    expect(f.dados).toEqual({ ...ops[2].dados, cliente_id: "cli-novo" });
  });

  it("com fiado e a dívida fora da fila, não troca: a venda entraria sem ninguém devendo", () => {
    const comFiado = opVenda({ pagamentos: [{ metodo: "fiado", valor: 30 }] });
    expect(trocarClienteNaFila([comFiado], "u-venda", "t-a", { clienteId: "cli-novo", quem })).toBeNull();
  });

  it("só a venda guardada pelo cliente excluído, deste estabelecimento e com os dados", () => {
    const tenta = (op, tenant = "t-a") => trocarClienteNaFila([op], "u-venda", tenant, { quem });
    expect(tenta(opVenda({}, { retida: { motivo: "venda_recusada" } }))).toBeNull();
    expect(tenta(opVenda({}, { retida: { motivo: "desconto_sem_autorizacao" } }))).toBeNull();
    // Já liberada (o segundo toque, a outra aba) ou já fora da fila.
    expect(tenta(opVenda({}, { retida: null }))).toBeNull();
    expect(trocarClienteNaFila([], "u-venda", "t-a", { quem })).toBeNull();
    expect(tenta(opVenda(), "t-b")).toBeNull();
    expect(tenta(opVenda(), null)).toBeNull();
    expect(tenta(opVenda({}, { payload: { id: "v-1", data: null } }))).toBeNull();
    expect(trocarClienteNaFila(null, "u-venda", "t-a", { quem })).toBeNull();
  });
});

describe("registroDaTrocaDeCliente, o que vai para o Histórico de ações", () => {
  const trocada = (dados, outroCliente) => opVenda(dados, { clienteTrocado: { por: "carla", nome: "Carla Caixa", outroCliente } });

  it("diz quem enviou sem o cliente, a comanda e o total, sem dado do cliente", () => {
    const registro = registroDaTrocaDeCliente(trocada({ clienteId: null }, false));
    expect(registro.quem).toBe("carla");
    expect(registro.acao).toBe("venda:enviar_sem_cliente");
    expect(registro.dados.msg.replace(/\s/g, " ")).toBe(
      "Carla Caixa enviou sem o cliente a venda que estava guardada no aparelho, porque ele foi excluído do cadastro. Comanda 21, total R$ 42,00",
    );
    expect(registro.dados).toMatchObject({ comanda: "21", total: 42, venda_id: "v-1" });
    expect(JSON.stringify(registro)).not.toMatch(/cli-excluido|52998224725|João/);
  });

  it("com outro cliente, diz que a dívida mudou de cliente, sem dizer qual", () => {
    const registro = registroDaTrocaDeCliente(trocada({ clienteId: "cli-novo", comanda: null }, true));
    expect(registro.acao).toBe("venda:enviar_com_outro_cliente");
    expect(registro.dados.msg.replace(/\s/g, " ")).toBe(
      "Carla Caixa enviou com outro cliente a venda que estava guardada no aparelho, porque o primeiro foi excluído do cadastro. Venda sem comanda, total R$ 42,00",
    );
    expect(JSON.stringify(registro)).not.toMatch(/cli-novo/);
  });

  it("a venda que ninguém trocou não gera registro", () => {
    expect(registroDaTrocaDeCliente(opVenda())).toBeNull();
    expect(registroDaTrocaDeCliente(null)).toBeNull();
  });
});

// Ajuste da revisão: só depois da troca. A venda que ninguém trocou, recusada com o
// mesmo código, continua no caminho das outras recusas.
describe("escolhidoNaoServe, o cliente escolhido no quadro que o banco não aceita", () => {
  const trocada = (outroCliente) => opVenda({}, { clienteTrocado: { por: "carla", nome: "Carla Caixa", outroCliente } });
  it("o cliente de outro estabelecimento (P0002), só na venda trocada por outro cliente", () => {
    expect(escolhidoNaoServe(trocada(true), { code: "P0002" })).toBe(true);
    expect(escolhidoNaoServe(trocada(false), { code: "P0002" })).toBe(false);
    expect(escolhidoNaoServe(opVenda(), { code: "P0002" })).toBe(false);
    expect(escolhidoNaoServe(trocada(true), { code: "GMK03" })).toBe(false);
    expect(escolhidoNaoServe(null, null)).toBe(false);
  });
});

describe("as frases do quadro", () => {
  it("são claras e não têm travessão", () => {
    const frases = [CLIENTE_EXCLUIDO_NA_VENDA, PERGUNTA_SEM_O_CLIENTE, EXPLICACAO_SEM_O_CLIENTE, ESCOLHER_OUTRO_CLIENTE,
      ENTRAR_PARA_ENVIAR_SEM_O_CLIENTE, ENTRAR_PARA_ESCOLHER_CLIENTE, ESCOLHER_QUANDO_A_INTERNET_VOLTAR,
      avisoDaVendaComFiado(30), avisoDoClienteQueNaoServe(30), avisoDeQuemFicaComADivida(30, "Maria")];
    for (const frase of frases) expect(frase).not.toMatch(/—|undefined/);
    expect(avisoDaVendaComFiado(30)).toMatch(/R\$\s?30,00 em fiado/);
    expect(avisoDoClienteQueNaoServe(30)).toMatch(/R\$\s?30,00 em fiado/);
    expect(avisoDeQuemFicaComADivida(30, "Maria")).toMatch(/R\$\s?30,00 vai para a conta de Maria/);
  });
});
