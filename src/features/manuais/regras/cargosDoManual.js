import { ROLES } from "@/constants/roles";
import { rotaInicialPermitida } from "@/features/sessao/regras/navegacaoInicial";

/**
 * Os manuais de cada cargo (rodada 341, pedido do dono de 2026-12-30: "Os manuais devem ser
 * por cargo", "O garçom não pode ver manuais de caixa", "E vice e versa").
 *
 * É o único lugar que diz quem lê o quê. A tabela, com o porquê de cada linha, está em
 * specs/manuais-por-cargo.md, e `cargosDoManual.test.js` confere as duas.
 *
 * - O administrador lê todos, e por isso não aparece no mapa.
 * - O artigo que não está aqui só aparece para ele, e reprova a suíte: a falha é fechada.
 * - `gerente` presente: ele lê, com qualquer permissão, porque treina e cobre a equipe.
 *   `SO_DO_ADMINISTRADOR` é o que nem ele faz.
 * - `garcom` e `caixa` levam a condição: o acesso à tela que o manual ensina, para a lista
 *   não ensinar tela que a pessoa não tem.
 * - `secoes`: a seção, pelo título, que ensina o trabalho de outro cargo dentro de um artigo
 *   que a pessoa lê. A que não está aqui segue o artigo.
 *
 * O filtro é de tela: o texto dos manuais vem no pacote do app e não é segredo.
 */
const sempre = () => true;
const com = (...permissoes) => (usuario) => permissoes.every((p) => !!usuario.permissions?.[p]);
const comUma = (...permissoes) => (usuario) => permissoes.some((p) => !!usuario.permissions?.[p]);

const SO_DO_ADMINISTRADOR = {};
const DA_GERENCIA = { gerente: sempre };
const doGarcom = (quando) => ({ ...DA_GERENCIA, garcom: quando });
const doCaixa = (quando) => ({ ...DA_GERENCIA, caixa: quando });
const dosDois = (quando) => ({ ...DA_GERENCIA, garcom: quando, caixa: quando });

const NO_PALM = doGarcom(com("palm"));
const NA_FRENTE_DE_CAIXA = doCaixa(com("pdv"));
const NO_ESTOQUE = doCaixa(com("estoque"));
const NOS_RELATORIOS = doCaixa(com("relatorio"));
// O Delivery do caixa abre pelo cargo, sem permissão (rodada 291); o plano é outro filtro.
const NO_DELIVERY = doCaixa(sempre);
const EM_CLIENTES = dosDois(com("clientes"));

export const CARGOS_DOS_MANUAIS = {
  "caixa-abrir": NA_FRENTE_DE_CAIXA,
  "caixa-fechar": NA_FRENTE_DE_CAIXA,
  "caixa-retirada-e-reforco": NA_FRENTE_DE_CAIXA,
  "caixa-saldo-do-dia": NA_FRENTE_DE_CAIXA,
  "caixa-sem-internet": NA_FRENTE_DE_CAIXA,

  "vendas-abrir-comanda": NA_FRENTE_DE_CAIXA,
  "vendas-buscar-produto": NA_FRENTE_DE_CAIXA,
  "vendas-cliente-na-comanda": NA_FRENTE_DE_CAIXA,
  "vendas-transferir": NA_FRENTE_DE_CAIXA,
  "vendas-reimprimir": NA_FRENTE_DE_CAIXA,
  "vendas-receber": NA_FRENTE_DE_CAIXA,
  "vendas-desconto-acrescimo": NA_FRENTE_DE_CAIXA,
  "vendas-cancelar-item": NA_FRENTE_DE_CAIXA,
  "vendas-cancelar-comanda": NA_FRENTE_DE_CAIXA,
  "vendas-cancelar-venda-paga": NA_FRENTE_DE_CAIXA,
  "vendas-cpf-na-nota": NA_FRENTE_DE_CAIXA,
  "vendas-balcao": { ...NA_FRENTE_DE_CAIXA, secoes: { "Ligar o atendimento de balcão": DA_GERENCIA } },

  "cardapio-cadastrar-produto": DA_GERENCIA,
  "cardapio-categorias": DA_GERENCIA,
  "cardapio-tirar-do-cardapio": DA_GERENCIA,
  "cardapio-insumo-e-producao": DA_GERENCIA,
  "cardapio-subprodutos": DA_GERENCIA,
  "cardapio-combos": DA_GERENCIA,
  "cardapio-grupos-de-escolha": DA_GERENCIA,
  "cardapio-importar-pdf": DA_GERENCIA,

  "estoque-dar-entrada": { ...NO_ESTOQUE, secoes: { "Mercadoria com nota do fornecedor": DA_GERENCIA } },
  "estoque-contar-e-corrigir": NO_ESTOQUE,
  "estoque-minimo-e-aviso": NO_ESTOQUE,
  "estoque-importar-nota-xml": DA_GERENCIA,
  "estoque-ficha-tecnica": DA_GERENCIA,
  "estoque-fornecedores": DA_GERENCIA,
  "estoque-compras": DA_GERENCIA,

  "cozinha-painel-de-producao": dosDois(com("cozinha")),

  "relatorios-painel-resumo-do-dia": NOS_RELATORIOS,
  "relatorios-meta-do-mes": SO_DO_ADMINISTRADOR,
  "relatorios-precisa-da-sua-atencao": DA_GERENCIA,
  "relatorios-falta-configurar": DA_GERENCIA,
  // Também para o caixa de fábrica: ele tem o Relatório no menu com um cadeado, que abre com
  // a senha de um gerente (rodada 280).
  "relatorios-abrir-o-relatorio": { ...doCaixa(comUma("relatorio", "pdv")), secoes: { "Abrir sem pedir a senha": DA_GERENCIA } },
  "relatorios-conferir-as-vendas": NOS_RELATORIOS,
  "relatorios-desempenho": DA_GERENCIA,
  "relatorios-cancelamentos-e-fechamentos": NOS_RELATORIOS,
  "relatorios-historico-e-acessos": DA_GERENCIA,
  "relatorios-delivery-e-frente-de-caixa": NOS_RELATORIOS,

  "financeiro-lancar-uma-conta": DA_GERENCIA,
  "financeiro-marcar-conta-como-paga": DA_GERENCIA,
  "financeiro-fluxo-de-caixa-e-lucro": DA_GERENCIA,
  "financeiro-cadastrar-cliente": { ...EM_CLIENTES, secoes: { "Na hora de cobrar": doCaixa(sempre), "Excluir": DA_GERENCIA } },
  "financeiro-receber-o-fiado": DA_GERENCIA,
  "financeiro-encontrar-clientes-e-aniversariantes": EM_CLIENTES,

  "equipe-criar-usuario": SO_DO_ADMINISTRADOR,
  "equipe-o-que-cada-cargo-ve": DA_GERENCIA,
  "equipe-permissoes-por-cargo": SO_DO_ADMINISTRADOR,
  "equipe-excecao-por-funcionario": SO_DO_ADMINISTRADOR,
  "equipe-senha-de-gerente": DA_GERENCIA,

  "configuracoes-jeito-de-trabalhar": DA_GERENCIA,
  "configuracoes-nome-e-logo": SO_DO_ADMINISTRADOR,
  "configuracoes-impressora": SO_DO_ADMINISTRADOR,
  "configuracoes-formas-de-pagamento": DA_GERENCIA,
  "configuracoes-situacao-da-assinatura": DA_GERENCIA,
  "configuracoes-pagar-a-assinatura": DA_GERENCIA,
  "configuracoes-cancelar-a-assinatura": SO_DO_ADMINISTRADOR,
  "configuracoes-reportar-algo": dosDois(sempre),
  "configuracoes-feedbacks": DA_GERENCIA,
  "configuracoes-radar-de-oportunidades": DA_GERENCIA,
  "configuracoes-qr-code-na-mesa": DA_GERENCIA,

  "fiscal-configurar-a-nota-fiscal": DA_GERENCIA,
  "fiscal-o-que-fica-com-o-contador": DA_GERENCIA,
  "fiscal-impostos-dos-produtos": DA_GERENCIA,
  "fiscal-trocar-o-certificado": SO_DO_ADMINISTRADOR,
  "fiscal-notas-emitidas": NOS_RELATORIOS,
  "fiscal-cancelar-uma-nota": DA_GERENCIA,
  "fiscal-inutilizar-numeracao": SO_DO_ADMINISTRADOR,

  "jarvas-ver-os-avisos": DA_GERENCIA,
  "jarvas-perguntas-prontas": DA_GERENCIA,
  "jarvas-escrever-a-pergunta": DA_GERENCIA,
  "jarvas-tutoriais": DA_GERENCIA,

  "delivery-abrir-e-fechar": DA_GERENCIA,
  "delivery-horario-automatico": DA_GERENCIA,
  "delivery-atender-os-pedidos": { ...NO_DELIVERY, secoes: { "Cancelar um pedido": DA_GERENCIA } },
  "delivery-agendar-com-a-loja-fechada": {
    ...NO_DELIVERY,
    secoes: {
      "Ligar": DA_GERENCIA,
      "Limitar quantos pedidos cabem em cada horário": DA_GERENCIA,
      "Marcar os dias em que a loja não abre": DA_GERENCIA,
    },
  },
  "delivery-fechamento": DA_GERENCIA,
  "delivery-montar-o-cardapio": DA_GERENCIA,
  "delivery-complementos": DA_GERENCIA,
  "delivery-entregadores": DA_GERENCIA,
  "delivery-entrega-e-taxas": DA_GERENCIA,

  "celular-usar-no-celular": NO_PALM,
  "celular-lancar-um-pedido": NO_PALM,
  "celular-pedidos-em-espera": NO_PALM,
  "celular-comandas": NO_PALM,
  "celular-transferir-itens": NO_PALM,
  "celular-painel-do-garcom": NO_PALM,
  "celular-aba-mais": NO_PALM,
  // Vender no balcão é a Frente de Caixa no celular, que o garçom não tem.
  "celular-vender-no-balcao": doCaixa(com("pdv", "palm")),
  "celular-sem-internet-ou-caixa-fechado": NO_PALM,
};

const temPropria = (objeto, chave) => Object.prototype.hasOwnProperty.call(objeto, chave);

/** Se esta pessoa, de um cargo que não é o administrador, lê o artigo ou a seção desta regra. */
const le = (regra, usuario) => temPropria(regra, usuario.role) && regra[usuario.role](usuario);

/**
 * Os manuais que esta pessoa lê, cada um só com as seções dela. O índice, a busca, o tempo de
 * leitura e o artigo aberto saem todos daqui. Cargo desconhecido ou ausente não lê nenhum.
 * Não mexe na lista que recebe.
 * @param {object[]} lista
 * @param {{ role?: string, permissions?: Record<string, boolean> }|null|undefined} usuario
 */
export function manuaisDaPessoa(lista, usuario) {
  if (!usuario || !temPropria(ROLES, usuario.role)) return [];
  if (usuario.role === "admin") return lista;
  return lista
    .filter((artigo) => temPropria(CARGOS_DOS_MANUAIS, artigo.id) && le(CARGOS_DOS_MANUAIS[artigo.id], usuario))
    .map((artigo) => {
      const { secoes } = CARGOS_DOS_MANUAIS[artigo.id];
      if (!secoes) return artigo;
      return { ...artigo, secoes: artigo.secoes.filter((s) => !temPropria(secoes, s.titulo) || le(secoes[s.titulo], usuario)) };
    });
}

/**
 * Quem tem os Manuais: qualquer cargo do sistema que tenha ao menos uma tela. Quem não tem
 * nenhuma continua lendo que ainda não tem acesso. É a mesma conta no menu do computador, no
 * endereço e no cartão do celular.
 */
export function abreOsManuais(usuario, moduloHabilitado) {
  return !!usuario && temPropria(ROLES, usuario.role) && rotaInicialPermitida(usuario, moduloHabilitado) !== null;
}
