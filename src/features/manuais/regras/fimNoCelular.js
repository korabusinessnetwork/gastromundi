import { ROLES } from "@/constants/roles";

/**
 * Em que tela cada manual termina quando é lido no celular (ajuste da revisão da rodada 341).
 *
 * A versão do celular de uma tela muitas vezes faz só uma parte dela: a Frente de Caixa vira o
 * PDV rápido, venda de balcão sem comanda, que não fecha o caixa. Este é o único lugar que diz,
 * artigo por artigo, se ela faz o que o título do manual promete. A tabela, com o que cada tela
 * do celular faz, está em specs/manuais-por-cargo.md, seção 14.
 *
 * - Quem não está aqui é feito no computador: a falha é segura. O artigo cuja tela tem versão do
 *   celular e que ninguém classificou também reprova a suíte (`versaoDoCelular.test.js`).
 * - O valor é a lista dos cargos para quem o celular faz, porque dois cargos podem ler seções
 *   diferentes do mesmo artigo.
 */
const NO_CELULAR = Object.keys(ROLES);
const NO_COMPUTADOR = [];

export const FEITO_NO_CELULAR = {
  // Frente de Caixa: no celular é o PDV rápido. Sem comanda, sem abrir nem fechar o caixa, sem
  // retirada, saldo, desconto, cancelamento, cliente nem CPF na nota.
  "caixa-abrir": NO_COMPUTADOR,
  "caixa-fechar": NO_COMPUTADOR,
  "caixa-retirada-e-reforco": NO_COMPUTADOR,
  "caixa-saldo-do-dia": NO_COMPUTADOR,
  "caixa-sem-internet": NO_COMPUTADOR,
  "vendas-abrir-comanda": NO_COMPUTADOR,
  "vendas-buscar-produto": NO_COMPUTADOR,
  "vendas-cliente-na-comanda": NO_COMPUTADOR,
  "vendas-transferir": NO_COMPUTADOR,
  "vendas-reimprimir": NO_COMPUTADOR,
  "vendas-receber": NO_COMPUTADOR,
  "vendas-desconto-acrescimo": NO_COMPUTADOR,
  "vendas-cancelar-item": NO_COMPUTADOR,
  "vendas-cancelar-comanda": NO_COMPUTADOR,
  "vendas-cancelar-venda-paga": NO_COMPUTADOR,
  "vendas-cpf-na-nota": NO_COMPUTADOR,
  // A venda de balcão do celular tem outros passos, no manual dela.
  "vendas-balcao": NO_COMPUTADOR,
  "celular-vender-no-balcao": NO_CELULAR,

  // Cardápio: no celular é consulta de preço, com o Pausar da gerência e o Voltou.
  "cardapio-cadastrar-produto": NO_COMPUTADOR,
  "cardapio-categorias": NO_COMPUTADOR,
  "cardapio-tirar-do-cardapio": NO_COMPUTADOR,
  "cardapio-insumo-e-producao": NO_COMPUTADOR,
  "cardapio-subprodutos": NO_COMPUTADOR,
  "cardapio-combos": NO_COMPUTADOR,
  "cardapio-grupos-de-escolha": NO_COMPUTADOR,

  // Estoque: no celular é a lista com os alertas e a contagem.
  "estoque-dar-entrada": NO_COMPUTADOR,
  "estoque-contar-e-corrigir": NO_CELULAR,
  "estoque-minimo-e-aviso": NO_COMPUTADOR,

  "cozinha-painel-de-producao": NO_CELULAR,

  // Relatórios: no celular é o resumo das vendas do período, sem abas nem exportar.
  "relatorios-abrir-o-relatorio": NO_COMPUTADOR,
  "relatorios-conferir-as-vendas": NO_COMPUTADOR,
  "relatorios-desempenho": NO_COMPUTADOR,
  "relatorios-cancelamentos-e-fechamentos": NO_COMPUTADOR,
  "relatorios-historico-e-acessos": NO_COMPUTADOR,
  "relatorios-delivery-e-frente-de-caixa": NO_COMPUTADOR,

  // Financeiro: no celular é só consulta do previsto, sem o lucro.
  "financeiro-lancar-uma-conta": NO_COMPUTADOR,
  "financeiro-marcar-conta-como-paga": NO_COMPUTADOR,
  "financeiro-fluxo-de-caixa-e-lucro": NO_COMPUTADOR,

  // Clientes: no celular se busca e se recebe o fiado, mas não se cadastra, edita nem filtra.
  "financeiro-cadastrar-cliente": NO_COMPUTADOR,
  "financeiro-receber-o-fiado": NO_CELULAR,
  "financeiro-encontrar-clientes-e-aniversariantes": NO_COMPUTADOR,

  // Configurações: no celular não há Usuários, Identidade, Impressão nem Minha assinatura, a
  // Geral só tem a taxa e a validade, e o QR Code das mesas só se liga e desliga.
  "equipe-criar-usuario": NO_COMPUTADOR,
  "equipe-o-que-cada-cargo-ve": NO_COMPUTADOR,
  "equipe-permissoes-por-cargo": NO_COMPUTADOR,
  "equipe-excecao-por-funcionario": NO_COMPUTADOR,
  "equipe-senha-de-gerente": NO_COMPUTADOR,
  "configuracoes-jeito-de-trabalhar": NO_COMPUTADOR,
  "configuracoes-nome-e-logo": NO_COMPUTADOR,
  "configuracoes-impressora": NO_COMPUTADOR,
  "configuracoes-formas-de-pagamento": NO_CELULAR,
  "configuracoes-situacao-da-assinatura": NO_COMPUTADOR,
  "configuracoes-pagar-a-assinatura": NO_COMPUTADOR,
  "configuracoes-cancelar-a-assinatura": NO_COMPUTADOR,
  "configuracoes-radar-de-oportunidades": NO_CELULAR,
  "configuracoes-qr-code-na-mesa": NO_COMPUTADOR,
  "delivery-horario-automatico": NO_CELULAR,

  // Delivery: no celular é a lista dos pedidos. As outras abas são do computador.
  "delivery-abrir-e-fechar": NO_COMPUTADOR,
  "delivery-atender-os-pedidos": NO_CELULAR,
  // O caixa só lê a hora de preparar, que o celular faz; a gerência lê também como ligar, que é
  // na aba “Entrega e taxas”.
  "delivery-agendar-com-a-loja-fechada": ["caixa"],
  "delivery-fechamento": NO_COMPUTADOR,
  "delivery-montar-o-cardapio": NO_COMPUTADOR,
  "delivery-complementos": NO_COMPUTADOR,
  "delivery-entregadores": NO_COMPUTADOR,
  "delivery-entrega-e-taxas": NO_COMPUTADOR,
};

/**
 * O artigo que ensina uma tela que só existe no celular. Ele não tem `tela`, porque no
 * computador o botão abriria outra. O nome é o do cartão dela no Mais.
 */
export const TELA_SO_DO_CELULAR = {
  "celular-vender-no-balcao": { rotulo: "PDV", rota: "/app/pdv" },
};

const temPropria = (objeto, chave) => Object.prototype.hasOwnProperty.call(objeto, chave);

/**
 * A tela do fim do artigo no celular, com `noComputador` dizendo se ela é a do computador; nulo
 * quando o artigo não termina em tela nenhuma.
 * @param {{ id: string, tela: object|null }} artigo
 * @param {{ role?: string }|null|undefined} usuario
 * @param {(rota: string) => boolean} temVersao - se a pessoa abre a versão do celular desta tela
 * @param {{ caixaFechado?: boolean }} [agora] com o caixa fechado, o aviso dele cobre as telas do celular (rodada 347), e
 *   `esperaOCaixa` diz isso. As do computador têm endereço próprio, que ele não cobre: abrir o caixa é numa delas.
 */
export function fimNoCelular(artigo, usuario, temVersao, { caixaFechado = false } = {}) {
  const soDoCelular = temPropria(TELA_SO_DO_CELULAR, artigo.id) ? TELA_SO_DO_CELULAR[artigo.id] : null;
  const tela = soDoCelular ?? artigo.tela;
  if (!tela) return null;
  const faz = temPropria(FEITO_NO_CELULAR, artigo.id) && FEITO_NO_CELULAR[artigo.id].includes(usuario?.role) && temVersao(tela.rota);
  if (soDoCelular && !faz) return null;
  return { ...tela, noComputador: !faz, ...(faz && caixaFechado ? { esperaOCaixa: true } : {}) };
}
