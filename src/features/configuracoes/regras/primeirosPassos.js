// Primeiros passos (rodada 234): o caminho de quem acabou de contratar, do
// sistema vazio até a primeira venda. Funções PURAS: recebem o que já foi lido
// e devolvem os passos, qual é o próximo e se o guia aparece.
//
// A regra que manda nas outras: restaurante que já vende nunca vê este guia.
// Por isso ele só aparece com CERTEZA de que não há venda nenhuma. Leitura que
// falhou, que ainda carrega, ou que o banco pode ter escondido, não mostra nada.

import { produtoVendavel } from "@/features/cardapio/regras/categoriasProduto";
import { assinaturaPermiteOperacao } from "@/features/assinatura/dados/assinatura";
import { ATENDIMENTOS } from "@/features/pdv/regras/modoPdv";
import { vePendencias } from "./pendencias";

/** O que o guia e as Configurações dizem quando o banco não gravou o ajuste. */
export const NAO_DEU_PARA_SALVAR = "Não deu para salvar agora. Confira a internet e toque de novo.";

/**
 * Dá para perguntar ao banco se já houve venda e acreditar no "não"?
 *
 * O banco esconde as linhas sem dar erro quando a mensalidade está bloqueada,
 * quando o login guardado neste navegador é de outro estabelecimento e quando
 * o cargo do login não lê vendas (ou não veio): a lista volta vazia, igual à de
 * quem nunca vendeu. Cada um desses casos é "nao".
 *
 * @param {object} p
 * @param {boolean} p.carregando - a abertura do sistema ainda está lendo
 * @param {string|null} p.cargoDoLogin - o cargo do token DESTE estabelecimento, o
 *   que o banco lê; `null` quando o token é de outro ou não traz cargo
 * @param {string|null} p.configLidaDe - de qual estabelecimento a configuração veio
 * @param {Array<object>} p.vendas - as que o app já tem na tela
 * @param {boolean} p.esperandoEnvio - há venda ou pedido guardado sem internet
 * @param {boolean} p.jaConferido - a conferência já deu certo antes
 * @returns {"nao"|"aguarde"|"pode"}
 */
export function situacaoDaConferencia({
  carregando, currentUser, users, cargoDoLogin, tenantId, configLidaDe,
  assinatura, vendas, esperandoEnvio, jaConferido,
}) {
  if (!vePendencias(currentUser?.role) || vendas?.length > 0) return "nao";
  if (carregando) return "aguarde";
  if (!tenantId || configLidaDe !== tenantId) return "nao";
  if (!vePendencias(cargoDoLogin)) return "nao";
  // A equipe que não tem quem está logado não carregou, ou é a da sessão anterior.
  if (!users?.some((u) => u.id === currentUser.id)) return "nao";
  // O que espera envio pode ser a primeira venda, que o banco ainda não tem.
  if (esperandoEnvio && !jaConferido) return "nao";
  if (!assinatura) return "nao";
  if (!assinatura.statusConfirmado) return "aguarde";
  return assinaturaPermiteOperacao(assinatura.status) ? "pode" : "nao";
}

/**
 * Há o que vender? Vale o produto que as telas de venda oferecem e que é deste
 * estabelecimento: na troca de login sem recarregar a página, a lista em
 * memória ainda pode ser a do anterior.
 */
export function temProdutoParaVender(produtos, tenantId) {
  return (produtos ?? []).some(
    (p) => produtoVendavel(p) && (p.tenant_id == null || p.tenant_id === tenantId),
  );
}

/**
 * Há alguém além do dono? O banco só mostra a equipe inteira ao administrador;
 * o gerente lê a própria linha. Como o primeiro acesso é sempre o do
 * administrador, gerente logado já é a segunda pessoa.
 */
export function equipeCadastrada(users, currentUser) {
  if (currentUser?.role !== "admin") return true;
  return (users ?? []).filter((u) => u.active !== false).length > 1;
}

/**
 * Ninguém abriu o caixa deste estabelecimento ainda? `caixaNuncaAberto` é o que a
 * carga viu; a sessão do caixa que chega depois, por este aparelho ou por outro,
 * diz que ele já foi aberto uma vez, mesmo que tenha fechado de novo.
 *
 * @param {object} p
 * @param {boolean} p.caixaNuncaAberto - o banco respondeu, e a chave não existe
 * @param {string|null} p.sessaoAbertaEm
 */
export function nuncaFoiAberto({ caixaNuncaAberto, sessaoAbertaEm }) {
  return !!caixaNuncaAberto && !sessaoAbertaEm;
}

/**
 * O caixa está mesmo aberto? A contratação não grava a chave `caixa_aberto`, e
 * sem ela o banco lê o caixa como fechado: a venda passa, mas a retirada e o
 * fechamento do dia são recusados. A abertura do app já trata como fechado o do
 * estabelecimento sem venda (`CoordenacaoDaCarga.jsx`); para quem vê o guia, isto
 * protege o único caso em que a tela fica com ele aberto: a leitura das vendas
 * que falhou.
 *
 * @param {object} p
 * @param {boolean} p.caixaAberto - o que a tela sabe
 * @param {boolean} p.caixaNuncaAberto
 * @param {string|null} p.sessaoAbertaEm
 */
export function caixaEstaAberto({ caixaAberto, caixaNuncaAberto, sessaoAbertaEm }) {
  return !!caixaAberto && !nuncaFoiAberto({ caixaNuncaAberto, sessaoAbertaEm });
}

// Os cargos que a função `abrir_caixa` do banco aceita, os mesmos do botão do
// menu (`CARGOS_MOVIMENTO_CAIXA`, que o celular não pode importar). O teste
// compara as duas listas.
const CARGOS_QUE_ABREM = ["caixa", "gerente", "admin"];

/**
 * Vale oferecer Abrir caixa a esta pessoa? Precisa chegar à Frente de Caixa
 * (permissão `pdv`) e ter um cargo que o banco aceita: o garçom com a Frente de
 * Caixa liberada na ficha dele seria recusado no fim. Quem decide é o banco; isto
 * só evita oferecer o que ele não vai aceitar.
 */
export function podeAbrirOCaixa(usuario) {
  return !!usuario?.permissions?.pdv && CARGOS_QUE_ABREM.includes(usuario.role);
}

/**
 * O salão pode abrir comanda com o caixa fechado, e com ele fechado ninguém a vê
 * na Frente de Caixa. A frase que avisa, ou `null` quando não há nenhuma.
 */
export function comandasEsperando(quantas) {
  if (!quantas) return null;
  return `Há ${quantas} ${quantas === 1 ? "comanda aberta" : "comandas abertas"}. Abra o caixa para receber.`;
}

/**
 * Os quatro passos, na ordem em que o dono resolve. Cada um se marca sozinho
 * pelo dado que existe.
 *
 * @param {object} p
 * @param {"nao"|"aguarde"|"pode"} p.situacao - ver `situacaoDaConferencia`
 * @param {boolean|null} p.temVenda - `null` é "não sei", e não mostra
 * @param {boolean} p.caixaAberto - ver `caixaEstaAberto`
 */
export function montarPrimeirosPassos({
  situacao, temVenda, tenantId, currentUser, users, produtos,
  modoConfirmado, modoPdv, equipePulada, caixaAberto,
}) {
  const pode = currentUser?.permissions ?? {};
  const comEquipe = equipeCadastrada(users, currentUser);
  const passos = [
    {
      chave: "cardapio",
      titulo: "Cadastrar o cardápio",
      texto: "Comece com um produto: nome, preço e categoria. O resto pode vir depois.",
      botao: "Cadastrar produtos",
      destino: "/app/produtos",
      podeAbrir: !!pode.produtos,
      feito: temProdutoParaVender(produtos, tenantId),
      resumo: "Feito",
    },
    {
      chave: "atendimento",
      titulo: "Dizer como é o atendimento",
      texto: "Escolha o que mais acontece no dia a dia. Dá para trocar depois.",
      // Resolve-se aqui mesmo, num toque: o gerente grava este ajuste, mas não
      // abre a tela de Configurações.
      opcoes: ATENDIMENTOS,
      podeAbrir: true,
      feito: !!modoConfirmado,
      resumo: ATENDIMENTOS.find((a) => a.id === modoPdv)?.nome ?? "Feito",
    },
    {
      chave: "equipe",
      titulo: "Cadastrar a equipe",
      texto: "Crie um acesso para cada pessoa que vai usar o sistema. Se você trabalha sem equipe, pode pular.",
      botao: "Cadastrar equipe",
      destino: "/app/configuracoes?aba=usuarios",
      podeAbrir: !!pode.configuracoes,
      podePular: true,
      feito: comEquipe || !!equipePulada,
      resumo: comEquipe ? "Feito" : "Pulado",
    },
    {
      chave: "venda",
      titulo: caixaAberto ? "Fazer a primeira venda" : "Abrir o caixa e fazer a primeira venda",
      texto: caixaAberto
        ? "O caixa já está aberto. Abra uma comanda, lance um produto e receba."
        : "Informe quanto dinheiro há na gaveta, mesmo que seja zero. Depois é lançar um pedido e receber.",
      botao: "Ir para a Frente de Caixa",
      destino: "/app/pdv",
      // Na própria Frente de Caixa, o botão faz isto em vez de trocar de tela.
      acao: caixaAberto ? "nova-comanda" : "abrir-caixa",
      podeAbrir: !!pode.pdv,
      feito: temVenda === true,
      resumo: "Feito",
    },
  ];
  return {
    mostra: situacao === "pode" && temVenda === false,
    passos,
    feitos: passos.filter((p) => p.feito).length,
    total: passos.length,
    proximo: passos.find((p) => !p.feito) ?? null,
  };
}
