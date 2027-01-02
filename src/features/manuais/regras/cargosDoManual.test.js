import { describe, it, expect } from "vitest";
import { ROLES, PERMISSION_KEYS, getPermissions, mesclarPermissoes } from "@/constants/roles";
import { MANUAIS_DO_SISTEMA } from "./manuaisDoSistema";
import { buscarManuais } from "./busca";
import { minutosDeLeitura } from "./leitura";
import { CARGOS_DOS_MANUAIS, abreOsManuais, manuaisDaPessoa } from "./cargosDoManual";

/*
 * Rodada 341, pedido do dono de 2026-12-30: "Os manuais devem ser por cargo", "O garçom não
 * pode ver manuais de caixa", "E vice e versa". As listas abaixo são a tabela do spec
 * (specs/manuais-por-cargo.md), escritas à mão e não tiradas do mapa: mudar o mapa sem mudar
 * a tabela reprova aqui.
 */

const DO_GARCOM = [
  "celular-usar-no-celular", "celular-lancar-um-pedido", "celular-pedidos-em-espera", "celular-comandas",
  "celular-transferir-itens", "celular-painel-do-garcom", "celular-aba-mais", "celular-sem-internet-ou-caixa-fechado",
];
const DO_CAIXA = [
  "caixa-abrir", "caixa-fechar", "caixa-retirada-e-reforco", "caixa-saldo-do-dia", "caixa-sem-internet",
  "vendas-abrir-comanda", "vendas-buscar-produto", "vendas-cliente-na-comanda", "vendas-transferir", "vendas-reimprimir",
  "vendas-receber", "vendas-desconto-acrescimo", "vendas-cancelar-item", "vendas-cancelar-comanda",
  "vendas-cancelar-venda-paga", "vendas-cpf-na-nota", "vendas-balcao",
  "relatorios-abrir-o-relatorio", "delivery-atender-os-pedidos", "delivery-agendar-com-a-loja-fechada", "celular-vender-no-balcao",
];
const DOS_DOIS = ["cozinha-painel-de-producao", "configuracoes-reportar-algo"];
const DE_CLIENTES = ["financeiro-cadastrar-cliente", "financeiro-encontrar-clientes-e-aniversariantes"];
const DE_ESTOQUE = ["estoque-dar-entrada", "estoque-contar-e-corrigir", "estoque-minimo-e-aviso"];
const DE_RELATORIOS = [
  "relatorios-painel-resumo-do-dia", "relatorios-conferir-as-vendas", "relatorios-cancelamentos-e-fechamentos",
  "relatorios-delivery-e-frente-de-caixa", "fiscal-notas-emitidas",
];
const SO_DO_ADMINISTRADOR = [
  "configuracoes-nome-e-logo", "configuracoes-impressora", "configuracoes-cancelar-a-assinatura",
  "equipe-criar-usuario", "equipe-permissoes-por-cargo", "equipe-excecao-por-funcionario",
  "fiscal-trocar-o-certificado", "fiscal-inutilizar-numeracao", "relatorios-meta-do-mes",
];

const TODOS = MANUAIS_DO_SISTEMA.map((a) => a.id);
const LIGADAS = Object.fromEntries(PERMISSION_KEYS.map((k) => [k, true]));
const deFabrica = (role) => ({ id: 1, role, permissions: { ...getPermissions(role) } });
const comTudo = (role) => ({ id: 1, role, permissions: mesclarPermissoes(LIGADAS, null, role) });
const com = (role, ajuste) => ({ id: 1, role, permissions: mesclarPermissoes(getPermissions(role), ajuste, role) });
const ids = (usuario, lista = MANUAIS_DO_SISTEMA) => manuaisDaPessoa(lista, usuario).map((a) => a.id);
const emOrdem = (...listas) => TODOS.filter((id) => listas.flat().includes(id));
const artigoPara = (usuario, id) => manuaisDaPessoa(MANUAIS_DO_SISTEMA, usuario).find((a) => a.id === id);
const secoesPara = (usuario, id) => artigoPara(usuario, id)?.secoes.map((s) => s.titulo);

describe("os manuais de cada cargo, com o acesso de fábrica", () => {
  it("o garçom vê os dele e os dois que são de todos, e mais nada", () => {
    expect(ids(deFabrica("garcom"))).toEqual(emOrdem(DO_GARCOM, DOS_DOIS));
  });

  it("o caixa vê os dele, os de Clientes e os dois que são de todos, e mais nada", () => {
    expect(ids(deFabrica("caixa"))).toEqual(emOrdem(DO_CAIXA, DE_CLIENTES, DOS_DOIS));
  });

  it("o administrador vê todos, inteiros", () => {
    expect(manuaisDaPessoa(MANUAIS_DO_SISTEMA, deFabrica("admin"))).toEqual(MANUAIS_DO_SISTEMA);
  });

  it("o gerente vê os dele, os do caixa e os do garçom, e não os que são só do administrador", () => {
    expect(ids(deFabrica("gerente"))).toEqual(TODOS.filter((id) => !SO_DO_ADMINISTRADOR.includes(id)));
  });
});

describe("o garçom não vê manual de caixa, e o caixa não vê manual de garçom", () => {
  it("nem com todas as permissões ligadas no banco", () => {
    const garcom = ids(comTudo("garcom"));
    const caixa = ids(comTudo("caixa"));
    expect(garcom.filter((id) => [...DO_CAIXA, ...DE_ESTOQUE, ...DE_RELATORIOS].includes(id))).toEqual([]);
    expect(caixa.filter((id) => DO_GARCOM.includes(id))).toEqual([]);
    expect(garcom.filter((id) => caixa.includes(id)).sort()).toEqual([...DOS_DOIS, ...DE_CLIENTES].sort());
  });

  it("nenhum manual da Frente de Caixa é do garçom, e do celular o caixa só vê o de vender no balcão", () => {
    for (const a of MANUAIS_DO_SISTEMA.filter((x) => x.area === "caixa" || x.area === "vendas")) {
      expect(artigoPara(comTudo("garcom"), a.id), a.id).toBeUndefined();
      expect(artigoPara(comTudo("caixa"), a.id), a.id).toBeDefined();
    }
    expect(ids(comTudo("caixa")).filter((id) => id.startsWith("celular-"))).toEqual(["celular-vender-no-balcao"]);
    expect(ids(comTudo("garcom"))).not.toContain("celular-vender-no-balcao");
  });

  it("a busca do garçom não acha nada do caixa, nem o contrário", () => {
    const achados = (usuario, termo) => buscarManuais(manuaisDaPessoa(MANUAIS_DO_SISTEMA, usuario), termo).map((a) => a.id);
    expect(buscarManuais(MANUAIS_DO_SISTEMA, "sangria").length).toBeGreaterThan(0);
    for (const termo of ["sangria", "troco", "maquininha", "suprimento", "fundo de caixa"]) expect(achados(comTudo("garcom"), termo), termo).toEqual([]);
    for (const termo of ["radar", "pra próxima"]) expect(achados(comTudo("caixa"), termo), termo).toEqual([]);
  });
});

describe("a permissão da pessoa (só para o caixa e o garçom)", () => {
  it("o Estoque e os Relatórios do caixa aparecem quando o acesso é ligado", () => {
    for (const [chave, lista] of [["estoque", DE_ESTOQUE], ["relatorio", DE_RELATORIOS]]) {
      const semAcesso = ids(com("caixa", { [chave]: false }));
      const comAcesso = ids(com("caixa", { [chave]: true }));
      expect(semAcesso.filter((id) => lista.includes(id)), chave).toEqual([]);
      expect(comAcesso.filter((id) => lista.includes(id)).sort(), chave).toEqual([...lista].sort());
    }
  });

  it("os Clientes do garçom também, e somem do caixa que ficou sem o acesso", () => {
    expect(ids(com("garcom", { clientes: true }))).toEqual(emOrdem(DO_GARCOM, DOS_DOIS, DE_CLIENTES));
    expect(ids(com("caixa", { clientes: false })).filter((id) => DE_CLIENTES.includes(id))).toEqual([]);
  });

  it("cada acesso desligado leva só os manuais da tela dele", () => {
    const perde = (role, ajuste) => {
      const depois = ids(com(role, ajuste));
      return ids(deFabrica(role)).filter((id) => !depois.includes(id));
    };
    expect(perde("garcom", { palm: false })).toEqual(emOrdem(DO_GARCOM));
    expect(perde("garcom", { cozinha: false })).toEqual(["cozinha-painel-de-producao"]);
    expect(perde("caixa", { cozinha: false })).toEqual(["cozinha-painel-de-producao"]);
    // Sem o Palm ele não abre o PDV do celular; o resto da Frente de Caixa continua.
    expect(perde("caixa", { palm: false })).toEqual(["celular-vender-no-balcao"]);
    // O Delivery do caixa abre pelo cargo, sem permissão (rodada 291).
    expect(perde("caixa", { pdv: false })).toEqual(emOrdem(DO_CAIXA.filter((id) => !id.startsWith("delivery-"))));
  });

  // O Relatório do caixa de fábrica está no menu com um cadeado, que abre com a senha de um gerente.
  it("o manual de abrir o Relatório é de quem tem o cadeado ou a permissão", () => {
    const id = "relatorios-abrir-o-relatorio";
    expect(ids(com("caixa", { pdv: true, relatorio: false }))).toContain(id);
    expect(ids(com("caixa", { pdv: false, relatorio: true }))).toContain(id);
    expect(ids(com("caixa", { pdv: false, relatorio: false }))).not.toContain(id);
  });

  it("o gerente e o administrador treinam a equipe: não perdem manual por permissão desligada", () => {
    for (const role of ["gerente", "admin"]) {
      expect(ids({ id: 1, role, permissions: {} }), role).toEqual(ids(deFabrica(role)));
      expect(ids({ id: 1, role }), role).toEqual(ids(deFabrica(role)));
    }
  });
});

describe("a seção que ensina o trabalho de outro cargo", () => {
  const ESCONDIDAS_DO_CAIXA = {
    "vendas-balcao": ["Ligar o atendimento de balcão"],
    "estoque-dar-entrada": ["Mercadoria com nota do fornecedor"],
    "relatorios-abrir-o-relatorio": ["Abrir sem pedir a senha"],
    "delivery-atender-os-pedidos": ["Cancelar um pedido"],
    "delivery-agendar-com-a-loja-fechada": ["Ligar", "Limitar quantos pedidos cabem em cada horário", "Marcar os dias em que a loja não abre"],
    "financeiro-cadastrar-cliente": ["Excluir"],
  };
  const ESCONDIDAS_DO_GARCOM = { "financeiro-cadastrar-cliente": ["Na hora de cobrar", "Excluir"] };

  it.each([["caixa", ESCONDIDAS_DO_CAIXA], ["garcom", ESCONDIDAS_DO_GARCOM]])("some do artigo do %s, e o resto do artigo fica", (role, esperadas) => {
    const escondidas = {};
    for (const a of manuaisDaPessoa(MANUAIS_DO_SISTEMA, comTudo(role))) {
      const inteiro = MANUAIS_DO_SISTEMA.find((x) => x.id === a.id).secoes.map((s) => s.titulo);
      const vistas = a.secoes.map((s) => s.titulo);
      expect(vistas.length, a.id).toBeGreaterThan(0);
      const fora = inteiro.filter((t) => !vistas.includes(t));
      if (fora.length) escondidas[a.id] = fora;
    }
    expect(escondidas).toEqual(esperadas);
  });

  /*
   * Ajuste da revisão: a falha é fechada para o artigo e aberta para a seção, que segue o artigo.
   * Por isso as seções que o caixa e o garçom leem, com todos os acessos ligados, estão aqui
   * escritas à mão. Reprovou por uma seção nova ou com outro nome? Diga de quem ela é: se for
   * deles, ponha o título aqui; se ensinar o trabalho de outro cargo, ponha em `secoes`, no mapa.
   */
  const LIDAS_PELO_CAIXA = {
    "caixa-abrir": ["Abrir o caixa", "Abrir pela própria Frente de Caixa", "Abrir pelo celular", "Quem pode abrir"],
    "caixa-fechar": ["Antes de fechar", "Contar e fechar", "Se aparecer “Faltam as vendas de hoje nesta tela”", "Depois de fechar"],
    "caixa-retirada-e-reforco": ["Registrar a retirada ou o reforço", "O limite de retirada sem senha"],
    "caixa-saldo-do-dia": ["Abrir o saldo"],
    "caixa-sem-internet": ["Como saber que a internet caiu", "O que continua funcionando", "O que precisa de internet", "Quando faltam as vendas de hoje", "Vendas guardadas neste aparelho", "Pedido que não entrou na comanda", "Transferência que não aconteceu"],
    "vendas-abrir-comanda": ["Abrir a comanda", "Abrir pela mesa", "Lançar o pedido"],
    "vendas-buscar-produto": ["Buscar pelo nome", "Escolher pela categoria", "Produto com escolha e combo", "Produto que acabou"],
    "vendas-cliente-na-comanda": ["Vincular o cliente", "Trocar ou tirar o cliente"],
    "vendas-transferir": ["Transferir itens", "Juntar a comanda inteira em outra", "Trocar a mesa"],
    "vendas-reimprimir": ["A comanda da cozinha", "A conta, antes de pagar", "O comprovante, depois de pagar"],
    "vendas-receber": ["Quando a mesa pede a conta pelo garçom", "Quando a mesa chama pelo QR Code", "Quando a mesa manda um pedido pelo celular", "Ir para o pagamento", "Escolher a forma de pagamento", "Receber em Pix com QR Code", "Dividir a conta", "Taxa de serviço", "Depois de receber"],
    "vendas-desconto-acrescimo": ["Aplicar", "Conferir e tirar"],
    "vendas-cancelar-item": ["Item que ainda não foi lançado", "Item já lançado, dentro da comanda", "Na tela de pagamento"],
    "vendas-cancelar-comanda": ["Comanda sem nada lançado", "Comanda com item lançado"],
    "vendas-cancelar-venda-paga": ["Cancelar", "O que acontece depois"],
    "vendas-cpf-na-nota": ["Na hora de receber"],
    "vendas-balcao": ["Fazer a venda"],
    "estoque-dar-entrada": ["Liberar a entrada", "Somar o que chegou"],
    "estoque-contar-e-corrigir": ["Corrigir no computador", "Contar no celular"],
    "estoque-minimo-e-aviso": ["Definir o mínimo", "Onde aparece o aviso"],
    "cozinha-painel-de-producao": ["Abrir o painel", "Preparar os pedidos", "Ver a receita do prato", "Ver o total a fazer", "Avisar que um prato acabou", "Ver o que está fora e avisar que voltou", "Imprimir a via de produção", "No celular"],
    "relatorios-painel-resumo-do-dia": ["Abrir o Painel", "O que cada quadro mostra"],
    "relatorios-abrir-o-relatorio": ["Abrir o Relatório", "Escolher o período", "As abas", "Exportar"],
    "relatorios-conferir-as-vendas": ["Os números do período", "Ver do seu jeito", "Reimprimir o comprovante"],
    "relatorios-cancelamentos-e-fechamentos": ["Cancelamentos", "Fechamentos"],
    "relatorios-delivery-e-frente-de-caixa": ["Ver a comparação"],
    "financeiro-cadastrar-cliente": ["Cadastrar", "Editar", "O que a ficha mostra", "Na hora de cobrar"],
    "financeiro-encontrar-clientes-e-aniversariantes": ["Buscar", "Filtrar"],
    "configuracoes-reportar-algo": ["Enviar o relato"],
    "fiscal-notas-emitidas": ["Abrir e filtrar", "Reimprimir o cupom", "Notas esperando a Sefaz"],
    "delivery-atender-os-pedidos": ["Ouvir o aviso de pedido novo", "Andar com o pedido", "Escolher o entregador", "Dizer ao cliente quanto fica a entrega"],
    "delivery-agendar-com-a-loja-fechada": ["O que o cliente vê", "Na hora de preparar"],
    "celular-vender-no-balcao": ["Vender", "Receber em Pix com QR Code"],
  };
  const LIDAS_PELO_GARCOM = {
    "cozinha-painel-de-producao": ["Abrir o painel", "Preparar os pedidos", "Ver a receita do prato", "Ver o total a fazer", "Avisar que um prato acabou", "Ver o que está fora e avisar que voltou", "Imprimir a via de produção", "No celular"],
    "financeiro-cadastrar-cliente": ["Cadastrar", "Editar", "O que a ficha mostra"],
    "financeiro-encontrar-clientes-e-aniversariantes": ["Buscar", "Filtrar"],
    "configuracoes-reportar-algo": ["Enviar o relato"],
    "celular-usar-no-celular": ["Entrar", "Sair"],
    "celular-lancar-um-pedido": ["Escolher os produtos", "Conferir e lançar", "Se a página recarregar no meio do pedido", "Se o cardápio mudar com o pedido no celular"],
    "celular-pedidos-em-espera": ["Guardar", "Enviar", "Sair com pedido em espera"],
    "celular-comandas": ["Ver as comandas", "Acrescentar itens", "Mudar a mesa ou o apelido", "Pedir a conta", "Quando a mesa chama pelo QR Code", "Quando a mesa manda um pedido pelo celular", "Excluir um item"],
    "celular-transferir-itens": ["Transferir", "Quem autoriza", "Se a internet cair ou aparecer um aviso"],
    "celular-painel-do-garcom": ["Os seus números", "Radar de oportunidades"],
    "celular-aba-mais": ["Os módulos"],
    "celular-sem-internet-ou-caixa-fechado": ["Sem internet", "Caixa fechado"],
  };

  it.each([["caixa", LIDAS_PELO_CAIXA], ["garcom", LIDAS_PELO_GARCOM]])("cada seção que o %s lê foi escolhida para ele", (role, esperadas) => {
    const lidas = Object.fromEntries(manuaisDaPessoa(MANUAIS_DO_SISTEMA, comTudo(role)).map((a) => [a.id, a.secoes.map((x) => x.titulo)]));
    expect(lidas, "Seção nova ou com outro nome: diga de quem ela é (o comentário acima diz como).").toEqual(esperadas);
  });

  it("o gerente e o administrador leem o artigo inteiro", () => {
    for (const role of ["gerente", "admin"]) for (const id of Object.keys(ESCONDIDAS_DO_CAIXA)) {
      expect(secoesPara(deFabrica(role), id), `${role} ${id}`).toEqual(MANUAIS_DO_SISTEMA.find((a) => a.id === id).secoes.map((s) => s.titulo));
    }
  });

  it("a busca e o tempo de leitura contam só o que a pessoa vê", () => {
    const dele = artigoPara(deFabrica("caixa"), "delivery-agendar-com-a-loja-fechada");
    const inteiro = MANUAIS_DO_SISTEMA.find((a) => a.id === dele.id);
    expect(buscarManuais([inteiro], "feriado")).toHaveLength(1);
    expect(buscarManuais([dele], "feriado")).toEqual([]);
    expect(minutosDeLeitura(dele)).toBeLessThan(minutosDeLeitura(inteiro));
  });

  it("não mexe na lista do sistema, que é a mesma para todos", () => {
    const antes = JSON.stringify(MANUAIS_DO_SISTEMA);
    for (const role of Object.keys(ROLES)) manuaisDaPessoa(MANUAIS_DO_SISTEMA, comTudo(role));
    expect(JSON.stringify(MANUAIS_DO_SISTEMA)).toBe(antes);
  });
});

describe("a falha é fechada", () => {
  const NOVO = { id: "caixa-artigo-novo", area: "caixa", titulo: "Artigo novo", resumo: "Sem cargo ainda.", modulo: null, tela: null, secoes: [{ titulo: "Passos", passos: ["Um passo."] }] };

  it("artigo sem cargo definido só aparece para o administrador", () => {
    expect(ids(comTudo("admin"), [NOVO])).toEqual([NOVO.id]);
    for (const role of ["gerente", "caixa", "garcom"]) expect(ids(comTudo(role), [NOVO]), role).toEqual([]);
    // Um id com nome de método do objeto não passa por artigo do mapa.
    for (const id of ["constructor", "toString"]) expect(ids(comTudo("caixa"), [{ ...NOVO, id }]), id).toEqual([]);
  });

  it("cargo desconhecido ou ausente não vê nenhum", () => {
    for (const role of ["plataforma", "Admin", "constructor", "__proto__", "secoes", "", null, undefined]) {
      expect(ids({ id: 1, role, permissions: LIGADAS }), String(role)).toEqual([]);
    }
    expect(manuaisDaPessoa(MANUAIS_DO_SISTEMA, null)).toEqual([]);
    expect(manuaisDaPessoa(MANUAIS_DO_SISTEMA, undefined)).toEqual([]);
  });

  it("todo artigo do sistema tem cargo definido, e o mapa não guarda artigo nem seção que não existe mais", () => {
    const semCargo = TODOS.filter((id) => !Object.prototype.hasOwnProperty.call(CARGOS_DOS_MANUAIS, id));
    expect(semCargo, `Manual sem cargo em src/features/manuais/regras/cargosDoManual.js (só o administrador o vê):\n${semCargo.join("\n")}`).toEqual([]);
    expect(Object.keys(CARGOS_DOS_MANUAIS).filter((id) => !TODOS.includes(id)), "artigo do mapa que não existe").toEqual([]);

    const secoesQueSumiram = MANUAIS_DO_SISTEMA.flatMap((a) =>
      Object.keys(CARGOS_DOS_MANUAIS[a.id]?.secoes ?? {}).filter((t) => !a.secoes.some((s) => s.titulo === t)).map((t) => `${a.id}: ${t}`));
    expect(secoesQueSumiram, "seção do mapa que não existe no artigo: com o nome trocado, ela apareceria para todos que leem o artigo").toEqual([]);
  });

  it("o mapa só fala dos cargos do sistema, e o gerente lê tudo o que o caixa e o garçom leem", () => {
    for (const [id, regra] of Object.entries(CARGOS_DOS_MANUAIS)) {
      const cargos = Object.keys(regra).filter((k) => k !== "secoes");
      for (const cargo of cargos) expect(["garcom", "caixa", "gerente"], `${id}: ${cargo}`).toContain(cargo);
      if (cargos.length) expect(cargos, id).toContain("gerente");
    }
  });
});

describe("abreOsManuais, quem tem o item no menu e abre o endereço", () => {
  const tudoNoPlano = () => true;

  it("todos os cargos, de fábrica", () => {
    for (const role of Object.keys(ROLES)) expect(abreOsManuais(deFabrica(role), tudoNoPlano), role).toBe(true);
  });

  it("quem não tem nenhuma tela, não: continua lendo que ainda não tem acesso", () => {
    expect(abreOsManuais({ id: 1, role: "garcom", permissions: mesclarPermissoes(null, null, "garcom") }, tudoNoPlano)).toBe(false);
    // Só com a Cozinha, num plano sem Cozinha, também não há tela.
    expect(abreOsManuais(com("garcom", { palm: false }), (m) => m !== "cozinha")).toBe(false);
  });

  it("nem a plataforma, nem cargo desconhecido, nem ninguém", () => {
    for (const role of ["plataforma", "constructor", undefined]) expect(abreOsManuais({ id: 1, role, permissions: LIGADAS }, tudoNoPlano), String(role)).toBe(false);
    expect(abreOsManuais(null, tudoNoPlano)).toBe(false);
  });
});
