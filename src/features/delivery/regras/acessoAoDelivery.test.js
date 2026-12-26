import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { ultimaDefinicaoDe } from "@/test/migracoes";
import MODULOS from "@/constants/modulos";
import { getPermissions } from "@/constants/roles";
import { mudarEntregadorDoPedido, acessoAoDelivery, CARGOS_DOS_PEDIDOS, CARGOS_QUE_CANCELAM } from "./acessoAoDelivery";

// Rodada 291 (QA de 24/12/2026, g4): o computador só abria a central do
// delivery para quem tinha a permissão de produtos e só mostrava os botões do
// pedido à gerência, enquanto o celular mostrava avançar e cancelar a quem
// entrasse. O banco deixa o caixa ler, aceitar, mandar sair e confirmar a
// entrega. Uma regra só decide, e ela segue o banco.

const comDelivery = (modulo) => modulo === MODULOS.DELIVERY;
const semDelivery = () => false;
const usuario = (role, permissions = getPermissions(role)) => ({ id: 1, username: role, role, permissions });

const RAIZ = join(__dirname, "..", "..", "..", "..");
const lerMigration = (nome) => readFileSync(join(RAIZ, "supabase", "migrations", nome), "utf8");

describe("acessoAoDelivery, quem vê e quem mexe no pedido do delivery", () => {
  it("o caixa vê a aba Pedidos e o aviso, aceita, escolhe o entregador, manda sair e confirma a entrega, mas não cancela", () => {
    const a = acessoAoDelivery(usuario("caixa"), comDelivery);
    expect(a.verPedidos).toBe(true);
    expect(a.avancar).toBe(true);
    expect(a.cancelar).toBe(false);
    // Ajuste da rodada 291: quem manda sair escolhe quem leva. O banco aceita
    // o caixa mudando entregador_id e valor_entregador (delivery_pedido_so_operacao).
    expect(a.atribuirEntregador).toBe(true);
    expect(a.abrirTela).toBe(true);
    // A configuração continua com a permissão de produtos, que o caixa não tem de fábrica.
    expect(a.configurar).toBe(false);
    expect(a.fechamento).toBe(false);
    expect(a.abrirFecharLoja).toBe(false);
    expect(a.cadastrarEntregadores).toBe(false);
  });

  it("gerente e administrador fazem tudo, configuração incluída", () => {
    for (const cargo of ["gerente", "admin"]) {
      const a = acessoAoDelivery(usuario(cargo), comDelivery);
      expect(a, cargo).toMatchObject({
        verPedidos: true, avancar: true, cancelar: true, atribuirEntregador: true,
        configurar: true, fechamento: true, abrirTela: true,
        abrirFecharLoja: true, cadastrarEntregadores: true,
      });
    }
  });

  // Segurança S-1 da rodada 291: a rota passou a abrir para quem vê os
  // pedidos, e o botão Abrir/Fechar delivery do topo olhava só o cargo. A
  // gerência sem a permissão de produtos na matriz entrava e mexia na
  // configuração do delivery (config_delivery.aberto).
  it("gerente ou administrador sem a permissão de produtos vê os pedidos, mas não abre nem fecha a loja", () => {
    for (const cargo of ["gerente", "admin"]) {
      const a = acessoAoDelivery(usuario(cargo, { ...getPermissions(cargo), produtos: false }), comDelivery);
      expect(a, cargo).toMatchObject({
        verPedidos: true, avancar: true, cancelar: true, atribuirEntregador: true,
        configurar: false, fechamento: false, abrirTela: true,
        abrirFecharLoja: false, cadastrarEntregadores: false,
      });
    }
  });

  it("o garçom não vê o pedido: o banco não deixa ele nem ler", () => {
    const a = acessoAoDelivery(usuario("garcom"), comDelivery);
    expect(a).toMatchObject({ verPedidos: false, avancar: false, cancelar: false, abrirTela: false });
  });

  it("garçom com a permissão de produtos abre só a configuração, sem a aba Pedidos nem o Fechamento", () => {
    const a = acessoAoDelivery(usuario("garcom", { ...getPermissions("garcom"), produtos: true }), comDelivery);
    expect(a).toMatchObject({
      verPedidos: false, avancar: false, configurar: true, fechamento: false, abrirTela: true,
      abrirFecharLoja: false, cadastrarEntregadores: false,
    });
  });

  it("caixa com a permissão de produtos ligada no cargo ganha a configuração e o Fechamento, e continua sem cancelar", () => {
    const a = acessoAoDelivery(usuario("caixa", { ...getPermissions("caixa"), produtos: true }), comDelivery);
    expect(a).toMatchObject({
      verPedidos: true, configurar: true, fechamento: true, cancelar: false,
      // Abrir e fechar a loja e cadastrar entregador são gravações que o banco
      // só aceita da gerência (config_delivery e delivery_entregadores).
      abrirFecharLoja: false, cadastrarEntregadores: false,
    });
  });

  it("sem o módulo Delivery no plano, ninguém abre nada", () => {
    for (const cargo of ["caixa", "gerente", "admin"]) {
      const a = acessoAoDelivery(usuario(cargo), semDelivery);
      expect(a.abrirTela, cargo).toBe(false);
      expect(a.verPedidos, cargo).toBe(false);
    }
  });

  it("sem usuário, cargo desconhecido ou o papel da plataforma: nada", () => {
    for (const u of [null, undefined, usuario("plataforma"), { role: "cozinha", permissions: { produtos: false } }]) {
      expect(acessoAoDelivery(u, comDelivery).abrirTela).toBe(false);
    }
  });

  it("aceita o módulo já resolvido em booleano", () => {
    expect(acessoAoDelivery(usuario("caixa"), true).verPedidos).toBe(true);
    expect(acessoAoDelivery(usuario("caixa"), false).verPedidos).toBe(false);
  });

  // A regra é a do banco: se uma migration nova mudar os cargos, este teste
  // falha e a regra muda junto, em vez de a tela mostrar botão que o banco recusa.
  it("os cargos são os do banco: leitura e escrita do pedido e a venda da entrega", () => {
    const cargos = [...CARGOS_DOS_PEDIDOS].sort().join(",");
    expect(cargos).toBe("admin,caixa,gerente");
    const leitura = lerMigration("20260814_delivery_hardening.sql");
    expect(leitura).toMatch(/IN \(''caixa'', ''gerente'', ''admin''\)/);
    const escrita = lerMigration("20270207_delivery_seguranca_pedido.sql");
    expect(escrita).toMatch(/delivery_pedidos_update_caixa_up[\s\S]*?IN \('caixa', 'gerente', 'admin'\)/);
    const venda = lerMigration("20270306_delivery_baixa_junto_com_a_venda.sql");
    expect(venda).toMatch(/gastro_role', ''\) NOT IN \('caixa', 'gerente', 'admin'\)/);
    expect([...CARGOS_QUE_CANCELAM].sort().join(",")).toBe("admin,gerente");
  });

  it("o banco deixa o caixa escolher o entregador: o gatilho só barra o que não é etapa nem entregador", () => {
    const so = lerMigration("20270207_delivery_seguranca_pedido.sql");
    expect(so).toMatch(/delivery_pedido_so_operacao[\s\S]*?ARRAY\['status', 'entregador_id', 'valor_entregador', 'entregador_pago_em', 'updated_at'\]/);
    // E o cadastro de entregadores e a config do delivery ficam com a gerência.
    const equipe = lerMigration("20261129_delivery_entregadores.sql");
    expect(equipe).toMatch(/delivery_entregadores_write_gerente_admin[\s\S]*?IN \('gerente', 'admin'\)/);
  });
});

// Integração da rodada 291 (ponto menor da revisão do ajuste): o caixa escolhia o
// entregador e editava o valor da corrida também no pedido já entregue e na
// corrida já paga, o que mexe no pagamento do entregador. O caixa escolhe quem
// leva enquanto o pedido anda; depois disso a corrida é da gerência.
describe("mudarEntregadorDoPedido, até quando cada um troca quem leva", () => {
  const caixa = acessoAoDelivery({ role: "caixa", permissions: {} }, true);
  const gerente = acessoAoDelivery({ role: "gerente", permissions: { produtos: true } }, true);

  it("o caixa troca enquanto o pedido anda", () => {
    for (const status of ["recebido", "preparando", "saiu_entrega"]) {
      expect(mudarEntregadorDoPedido(caixa, { status })).toBe(true);
    }
  });

  it("o caixa não troca depois de entregue, nem com a corrida paga", () => {
    expect(mudarEntregadorDoPedido(caixa, { status: "entregue" })).toBe(false);
    expect(mudarEntregadorDoPedido(caixa, { status: "saiu_entrega", entregador_pago_em: "2026-12-24T20:00:00Z" })).toBe(false);
  });

  it("a gerência continua ajustando a corrida do pedido entregue", () => {
    expect(mudarEntregadorDoPedido(gerente, { status: "entregue" })).toBe(true);
    expect(mudarEntregadorDoPedido(gerente, { status: "entregue", entregador_pago_em: "2026-12-24T20:00:00Z" })).toBe(true);
  });

  it("ninguém troca no pedido cancelado, e sem o acesso não troca", () => {
    expect(mudarEntregadorDoPedido(gerente, { status: "cancelado" })).toBe(false);
    expect(mudarEntregadorDoPedido(acessoAoDelivery({ role: "garcom", permissions: {} }, true), { status: "recebido" })).toBe(false);
    expect(mudarEntregadorDoPedido(caixa, null)).toBe(false);
  });
});

// Rodada 298 (reteste do QA de 24/12/2026): o cartão da retirada oferecia
// escolher entregador, a regra deixava, e o banco gravava entregador e corrida
// num pedido que o cliente busca no balcão. Retirada não tem entregador nem
// corrida (DELIVERY.md, Como receber).
describe("mudarEntregadorDoPedido, a retirada não tem entregador", () => {
  const caixa = acessoAoDelivery({ role: "caixa", permissions: {} }, true);
  const gerente = acessoAoDelivery({ role: "gerente", permissions: { produtos: true } }, true);

  it("ninguém escolhe entregador na retirada, em etapa nenhuma", () => {
    for (const status of ["recebido", "em_preparo", "saiu_entrega", "entregue"]) {
      expect(mudarEntregadorDoPedido(caixa, { status, tipo_entrega: "retirada" }), status).toBe(false);
      expect(mudarEntregadorDoPedido(gerente, { status, tipo_entrega: "retirada" }), status).toBe(false);
    }
  });

  it("a entrega segue como era, e o pedido antigo sem o tipo conta como entrega", () => {
    expect(mudarEntregadorDoPedido(caixa, { status: "em_preparo", tipo_entrega: "entrega" })).toBe(true);
    expect(mudarEntregadorDoPedido(caixa, { status: "em_preparo" })).toBe(true);
  });

  it("o banco também recusa: o gatilho do painel não deixa pôr entregador nem corrida na retirada", () => {
    const sql = ultimaDefinicaoDe("delivery_pedido_so_operacao").replace(/--.*$/gm, "");
    const inicio = sql.lastIndexOf("CREATE OR REPLACE FUNCTION public.delivery_pedido_so_operacao(");
    const corpo = sql.slice(inicio, sql.indexOf("\n$$;", inicio));
    expect(corpo).toMatch(/NEW\.tipo_entrega = 'retirada'/);
    expect(corpo).toMatch(/NEW\.entregador_id IS NOT NULL OR NEW\.valor_entregador IS NOT NULL/);
    expect(corpo).toMatch(/Pedido de retirada não tem entregador/);
  });
});
