import { supabase } from "@/lib/supabase";

// D-17: cadastro de cliente é dado pessoal, as colunas vão sempre por extenso.
const COLUNAS_CLIENTE = "id, nome, telefone, documento, documento_tipo, endereco, observacoes, data_nascimento, criado_por, created_at";
import { emitirEvento } from "@/features/jarvas/dados/jarvas";
import { baixarConta, contaEmAberto } from "@/features/financeiro/dados/financeiro";
import { apenasDigitos, validarDocumento } from "@/lib/documento";
import { telefoneValido, apenasDigitosTelefone } from "@/lib/telefone";
import { nomeSemLetraNemAlgarismo, NOME_SEM_LETRA } from "@/features/clientes/regras/clienteComFiado";
import { dataNascimentoUtil } from "@/features/delivery/regras/carrinho";
import { lerContaDoTokenLocal } from "@/utils/session";
import { sessaoMudou } from "@/context/sessaoMudou";

/**
 * Clientes — F010 (docs/03_REGRAS_DE_NEGOCIO/CLIENTES.md).
 *
 * Cadastro, histórico de compras e fiado. O fiado JÁ é um lançamento
 * do Financeiro (public.lancamentos, origem='venda' — ver
 * src/features/financeiro/dados/financeiro.js) — este módulo só filtra/soma por cliente e
 * reaproveita `baixarConta` para a baixa, sem criar um segundo
 * sistema de fiado.
 *
 * Requer a migração supabase/migrations/20260713_clientes.sql aplicada.
 */

/**
 * Valida os dados de cadastro rápido antes de chamar o Supabase —
 * exposta separadamente para uso síncrono em formulários (ex.:
 * desabilitar o botão salvar sem round-trip ao banco).
 *
 * Documento (CPF/CNPJ) é OPCIONAL — nome e telefone seguem sendo os
 * obrigatórios. Quando preenchido, valida pelos dígitos verificadores
 * conforme o tipo escolhido no toggle.
 *
 * @param {{ nome?: string, telefone?: string, documento?: string, documentoTipo?: 'cpf'|'cnpj' }} dados
 * @returns {{ valido: boolean, erro: string|null }}
 */
export function validarCadastroCliente(dados) {
  const nome = String(dados?.nome ?? "").trim();
  const telefone = String(dados?.telefone ?? "").trim();
  if (!nome) return { valido: false, erro: "Nome é obrigatório." };
  // Rodada 313, ajuste da revisão: o mesmo critério do banco, que recusa o nome
  // sem nenhuma letra nem algarismo para quem não é da gerência. O trim não tira
  // o espaço do braile, os controles nem os preenchimentos do coreano.
  if (nomeSemLetraNemAlgarismo(nome)) return { valido: false, erro: NOME_SEM_LETRA };
  if (!telefone) return { valido: false, erro: "Telefone é obrigatório (contato mínimo para fiado/delivery)." };
  // Antes bastava não estar vazio: "123" era salvo calado, e o número só se
  // revelava inútil no dia em que alguém precisava ligar para o cliente.
  if (!telefoneValido(telefone))
    return { valido: false, erro: "Telefone inválido, informe DDD e número, ex: (11) 91234-5678." };

  const documento = apenasDigitos(dados?.documento);
  if (documento) {
    const tipo = dados?.documentoTipo === "cnpj" ? "cnpj" : "cpf";
    if (!validarDocumento(documento, tipo))
      return {
        valido: false,
        erro: tipo === "cnpj" ? "CNPJ inválido, confira os 14 dígitos." : "CPF inválido, confira os 11 dígitos.",
      };
  }
  return { valido: true, erro: null };
}

/**
 * Cadastra um cliente. Valida nome/telefone e checa duplicidade óbvia
 * por telefone antes de inserir (CLIENTES.md: "não permitir
 * duplicidade óbvia — sugerir mesclagem").
 *
 * @param {{ nome: string, telefone: string, documento?: string, documentoTipo?: 'cpf'|'cnpj', endereco?: string, observacoes?: string }} dados
 * @param {string} [usuario]
 * @returns {Promise<{data: object|null, error: (object & { clienteExistente?: object })|null}>}
 */
export async function cadastrarCliente(dados, usuario) {
  const { valido, erro } = validarCadastroCliente(dados);
  if (!valido) return { data: null, error: { message: erro } };

  const nome = String(dados.nome).trim();
  // Guarda só os dígitos: a checagem de duplicidade compara o telefone exato e
  // a busca casa por trecho — com máscara, "(11) 98888-7777" e "11988887777"
  // seriam dois clientes diferentes para o banco.
  const telefone = apenasDigitosTelefone(dados.telefone);
  // Guarda só os dígitos (sem máscara); o tipo só faz sentido com documento.
  const documento = apenasDigitos(dados.documento) || null;
  const documento_tipo = documento ? (dados.documentoTipo === "cnpj" ? "cnpj" : "cpf") : null;
  // Opcional, e nunca barra o cadastro: data impossível vira vazio em vez
  // de erro. É a mesma regra do delivery (dataNascimentoUtil), porque é a
  // MESMA coluna — o cliente que pediu online e o que foi cadastrado no
  // balcão não podem seguir critérios diferentes.
  const data_nascimento = dataNascimentoUtil(dados.dataNascimento);

  const contaDeQuemPediu = lerContaDoTokenLocal();
  const { data: existentes, error: eBusca } = await supabase
    .from("clientes")
    .select("id, nome, telefone")
    .eq("telefone", telefone)
    .eq("anonimizado", false)
    .limit(1);
  if (eBusca) return { data: null, error: eBusca };
  if (existentes?.length > 0) {
    return {
      data: null,
      error: { message: `Já existe um cliente com esse telefone: ${existentes[0].nome}.`, clienteExistente: existentes[0] },
    };
  }

  // Rodada 235: a gravação vai com o login guardado nesta hora. Se quem pediu já
  // saiu, o cliente dele iria para o cadastro de quem entrou.
  if (lerContaDoTokenLocal() !== contaDeQuemPediu) return { data: null, error: sessaoMudou("O cliente não foi cadastrado") };

  const payload = {
    nome,
    telefone,
    documento,
    documento_tipo,
    endereco: dados.endereco?.trim() || null,
    observacoes: dados.observacoes?.trim() || null,
    data_nascimento,
    criado_por: usuario ?? null,
  };

  const { data, error } = await supabase.from("clientes").insert(payload).select(COLUNAS_CLIENTE).single();
  // Só o cliente_id (rodada 220): o nome no evento ficava lá para sempre, e
  // anonimizar o cliente não alcançava a trilha do Jarvas.
  if (!error) {
    emitirEvento("cliente.criado", "clientes", { cliente_id: data?.id }, usuario);
  }
  return { data, error };
}

/**
 * Atualiza campos de um cliente já cadastrado.
 *
 * @param {string} id
 * @param {{ nome?: string, telefone?: string, documento?: string, documentoTipo?: 'cpf'|'cnpj', endereco?: string, observacoes?: string }} dados
 * @param {string} [usuario]
 * @returns {Promise<{data: object|null, error: object|null}>}
 */
export async function atualizarCliente(id, dados, usuario) {
  const payload = { updated_at: new Date().toISOString() };
  if (dados.nome != null) payload.nome = String(dados.nome).trim();
  if (dados.telefone != null) payload.telefone = apenasDigitosTelefone(dados.telefone);
  if (dados.documento !== undefined) {
    const doc = apenasDigitos(dados.documento) || null;
    payload.documento = doc;
    payload.documento_tipo = doc ? (dados.documentoTipo === "cnpj" ? "cnpj" : "cpf") : null;
  }
  if (dados.endereco !== undefined) payload.endereco = dados.endereco?.trim() || null;
  // `undefined` = a tela não mexeu no campo; string vazia = a pessoa
  // apagou de propósito, e aí a data sai mesmo.
  if (dados.dataNascimento !== undefined) {
    payload.data_nascimento = dataNascimentoUtil(dados.dataNascimento);
  }
  if (dados.observacoes !== undefined) payload.observacoes = dados.observacoes?.trim() || null;

  const { data, error } = await supabase.from("clientes").update(payload).eq("id", id).select(COLUNAS_CLIENTE).single();
  if (!error) emitirEvento("cliente.atualizado", "clientes", { cliente_id: id }, usuario);
  return { data, error };
}

/**
 * Lista clientes ativos (não anonimizados), com busca opcional por
 * nome ou telefone.
 *
 * @param {{ busca?: string }} [opts]
 * @returns {Promise<{data: object[]|null, error: object|null}>}
 */
export async function listarClientes({ busca } = {}) {
  let query = supabase
    .from("clientes")
    .select(COLUNAS_CLIENTE)
    .eq("anonimizado", false)
    .order("nome");
  const termo = busca?.trim();
  if (termo) {
    const termoSanitizado = sanitizarTermoBusca(termo);
    const filtros = [`nome.ilike.%${termoSanitizado}%`, `telefone.ilike.%${termoSanitizado}%`];
    // O telefone é guardado só em dígitos. Quem digita a busca com máscara
    // ("(11) 98888-7777") não acharia ninguém — então, quando o termo é só
    // número/pontuação de telefone, procura também pelos dígitos puros.
    const digitos = apenasDigitosTelefone(termo);
    if (digitos && /^[\d\s()+.-]+$/.test(termo) && digitos !== termoSanitizado) {
      filtros.push(`telefone.ilike.%${digitos}%`);
    }
    query = query.or(filtros.join(","));
  }

  const { data, error } = await query;
  return { data, error };
}

/**
 * Busca um cliente pelo id, com os campos necessários para o checkout
 * (documento/tipo p/ pré-preencher o CPF na nota). Usado ao vincular um
 * cliente à comanda: o PDV guarda só id+nome em `pending`, o restante é
 * lido aqui sob demanda. Retorna `{ data: null }` quando o id é vazio.
 *
 * @param {string} id
 * @returns {Promise<{data: object|null, error: object|null}>}
 */
export async function buscarClientePorId(id) {
  if (!id) return { data: null, error: null };
  const { data, error } = await supabase
    .from("clientes")
    .select(COLUNAS_CLIENTE)
    .eq("id", id)
    .eq("anonimizado", false)
    .maybeSingle();
  return { data, error };
}

/**
 * Histórico do cliente: vendas anteriores + lançamentos de fiado
 * (Financeiro), buscados em paralelo com campos explícitos.
 *
 * @param {string} clienteId
 * @returns {Promise<{ vendas: object[], lancamentosFiado: object[], error: object|null }>}
 */
export async function buscarHistoricoCliente(clienteId) {
  const [vendasRes, lancamentosRes] = await Promise.all([
    supabase
      .from("vendas")
      .select("id, comanda, total, at")
      .eq("cliente_id", clienteId)
      .order("at", { ascending: false })
      .limit(200),
    supabase
      .from("lancamentos")
      .select("id, valor, status, competencia, vencimento, descricao, created_at")
      .eq("cliente_id", clienteId)
      .eq("tipo", "receita")
      .order("competencia", { ascending: false })
      .limit(200),
  ]);

  return {
    vendas: vendasRes.data ?? [],
    lancamentosFiado: lancamentosRes.data ?? [],
    error: vendasRes.error ?? lancamentosRes.error ?? null,
  };
}

/**
 * Exclui um cliente — que, pela regra do módulo, é **anonimização**:
 * "Exclusão de cliente com histórico é anonimização (preserva
 * integridade de vendas/lançamentos), não remoção física"
 * (CLIENTES.md, Exceções). É também o caminho de remoção de dados
 * pessoais por LGPD.
 *
 * Rodada 280 (TD068): a exclusão é a função do banco `excluir_cliente`
 * (20270330), e não mais um UPDATE feito daqui. O banco confere tudo na hora:
 * só gerente ou administrador ativo no cadastro, no estabelecimento do login,
 * sem fiado em aberto. Apaga os dados pessoais (a data de nascimento junto) e
 * mantém a linha, para `vendas.cliente_id` e `lancamentos.cliente_id`
 * continuarem apontando para ela. Cliente que já estava excluído volta como
 * excluído, sem erro. A recusa vem com a frase para a tela
 * (`mensagemDaExclusaoRecusada`).
 *
 * @param {string} id
 * @param {string} [usuario]
 * @returns {Promise<{data: object|null, error: object|null}>}
 */
export async function anonimizarCliente(id, usuario) {
  if (!id) return { data: null, error: { message: "Cliente inválido." } };

  const { data, error } = await supabase.rpc("excluir_cliente", { p_cliente_id: id });
  if (!error) emitirEvento("cliente.anonimizado", "clientes", { cliente_id: id }, usuario);
  return { data, error };
}

/**
 * Os códigos das recusas de `excluir_cliente`, que vêm com a frase pronta para a
 * tela: quem não é da gerência ou a mensalidade bloqueada (42501), o fiado em
 * aberto (GMK01) e o cliente que não é deste estabelecimento (P0002).
 */
export const RECUSAS_DA_EXCLUSAO = ["42501", "GMK01", "P0002"];

// Texto técnico do Postgres que nunca vai para a tela. O 42501 vem também dele,
// em inglês, quando a chamada chega sem sessão ("permission denied for function
// excluir_cliente"), e não só das recusas da função (ajuste 1 da revisão da
// rodada 280).
const TECNICO = /permission denied|violates|policy|does not exist|syntax|null value/i;

/** O que dizer quando a exclusão não deu certo: a frase do banco, ou a geral. */
export function mensagemDaExclusaoRecusada(error) {
  const mensagem = String(error?.message ?? "");
  if (RECUSAS_DA_EXCLUSAO.includes(error?.code) && mensagem && !TECNICO.test(mensagem)) return mensagem;
  return "Não foi possível excluir o cliente agora. Tente de novo.";
}

/**
 * Registra no log que alguém ABRIU o documento (CPF) de um cliente na tela.
 *
 * O log de cliente só guardava alteração (criado/atualizado/anonimizado) —
 * ver um dado pessoal não deixava rastro nenhum. Pela LGPD, o acesso a dado
 * sensível também precisa ser auditável: sem isso, não há como responder
 * "quem viu o CPF deste cliente?".
 *
 * Grava apenas o `cliente_id` e quem abriu: o documento em si NUNCA vai para
 * o log. É fire-and-forget como todo evento do Jarvas — se o registro falhar,
 * a tela do operador não pode travar por causa disso.
 *
 * @param {string} clienteId
 * @param {string} [usuario]
 * @returns {void}
 */
export function registrarAcessoDocumento(clienteId, usuario) {
  if (!clienteId) return;
  emitirEvento("cliente.documento_visualizado", "clientes", { cliente_id: clienteId }, usuario);
}

/**
 * Registra o pagamento de uma conta de fiado do cliente — reaproveita
 * `baixarConta` do Financeiro (não duplica a lógica de baixa).
 *
 * @param {string} lancamentoId
 * @param {string} [usuario]
 * @returns {Promise<{data: object|null, error: object|null}>}
 */
export async function registrarPagamentoFiado(lancamentoId, usuario) {
  return baixarConta(lancamentoId, usuario);
}

// ── Funções puras (testadas em clientes.test.js) ────────────────────

/**
 * Sanitiza um termo de busca removendo caracteres com significado especial
 * no filtro PostgREST (.or, .ilike) para prevenir manipulação de query.
 *
 * Remove: vírgula (,), parênteses ( ), aspas ("), backslash (\),
 * e wildcards de ilike (*, %). Mantém letras, números, espaço e acentos.
 *
 * @param {string} termo
 * @returns {string}
 */
export function sanitizarTermoBusca(termo) {
  if (!termo) return "";
  // Remove caracteres perigosos no PostgREST: , ( ) " \ * %
  return String(termo).replace(/[,()"\\*%]/g, " ").trim();
}

/**
 * Saldo devedor do cliente: soma dos lançamentos de fiado ainda não
 * quitados (previsto ou vencido). Contas já pagas/recebidas não contam.
 *
 * @param {object[]} lancamentosFiado
 * @returns {number}
 */
export function calcularSaldoDevedor(lancamentosFiado) {
  return contasDeFiadoEmAberto(lancamentosFiado)
    .reduce((s, l) => s + (Number(l.valor) || 0), 0);
}

// ── Filtros da tela de clientes ────────────────────────────────────

/**
 * De onde veio o cadastro. O delivery grava `criado_por = 'delivery'`
 * quando cria o cliente no primeiro pedido (migração 20261214); tudo o
 * mais nasceu de alguém logado no PDV, e ali `criado_por` é o usuário.
 *
 * Não é uma coluna nova de propósito: a informação já existia, só não
 * estava sendo lida. Uma coluna a mais precisaria ser preenchida em todos
 * os caminhos, e o primeiro esquecido viraria cliente "sem origem".
 *
 * @param {{criado_por?: string|null}} cliente
 * @returns {'delivery'|'pdv'}
 */
export function origemDoCliente(cliente) {
  return cliente?.criado_por === "delivery" ? "delivery" : "pdv";
}

/**
 * Mês do aniversário (1-12), ou null. Lê a data como TEXTO, sem montar
 * `Date`: `new Date("1990-05-10")` é meia-noite UTC e, num fuso a oeste,
 * volta como 9 de maio — o cliente perderia o próprio aniversário por um
 * dia, justamente na lista que existe para não deixar isso acontecer.
 *
 * @param {{data_nascimento?: string|null}} cliente
 * @returns {number|null}
 */
export function mesDoAniversario(cliente) {
  const bruto = String(cliente?.data_nascimento ?? "");
  if (!/^\d{4}-\d{2}-\d{2}/.test(bruto)) return null;
  const mes = Number(bruto.slice(5, 7));
  return mes >= 1 && mes <= 12 ? mes : null;
}

/** Nomes dos meses para o filtro de aniversário e para o rótulo do cartão. */
export const MESES_PT = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

/**
 * "10 de maio", ou null quando não há data. Lê dia e mês como texto pelo
 * mesmo motivo de `mesDoAniversario`: montar `Date` mudaria o dia de quem
 * mora a oeste de Greenwich.
 *
 * @param {{data_nascimento?: string|null}} cliente
 * @returns {string|null}
 */
export function rotuloAniversario(cliente) {
  const mes = mesDoAniversario(cliente);
  if (!mes) return null;
  const dia = Number(String(cliente.data_nascimento).slice(8, 10));
  if (!(dia >= 1 && dia <= 31)) return null;
  return `${dia} de ${MESES_PT[mes - 1].toLowerCase()}`;
}

/**
 * Aplica os filtros da tela sobre a lista já carregada. Pura — a busca
 * por nome/telefone continua no servidor (listarClientes), porque ela
 * precisa alcançar quem não está na página; estes três recortam o que
 * já veio.
 *
 * @param {Array<object>} clientes
 * @param {{origem?: 'todos'|'pdv'|'delivery', mesAniversario?: number|'todos', comEndereco?: boolean}} filtros
 * @returns {Array<object>}
 */
export function filtrarClientes(clientes, filtros = {}) {
  const lista = Array.isArray(clientes) ? clientes : [];
  const origem = filtros.origem ?? "todos";
  const mes = filtros.mesAniversario ?? "todos";
  return lista.filter((c) => {
    if (origem !== "todos" && origemDoCliente(c) !== origem) return false;
    if (mes !== "todos" && mesDoAniversario(c) !== Number(mes)) return false;
    // Para promoção com entrega: quem não tem endereço não dá para atender.
    if (filtros.comEndereco && !String(c?.endereco ?? "").trim()) return false;
    return true;
  });
}

/**
 * Contas de fiado que o cliente ainda deve, as que a tela lista com o botão de
 * baixa. "Em aberto" é a regra do financeiro (`contaEmAberto`): previsto ou
 * vencido. Refatoração 4.5: estava reescrita à mão aqui, no detalhe do cliente
 * do computador e no do celular.
 */
export function contasDeFiadoEmAberto(lancamentosFiado) {
  return (lancamentosFiado ?? []).filter(contaEmAberto);
}
