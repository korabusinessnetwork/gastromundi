import { formatarReais } from "@/lib/dinheiro";

export { formatarReais };
import { normalizarTexto } from "@/features/importacao/regras/planilha";
import { ehCategoriaFixa } from "@/features/cardapio/regras/categoriasProduto";
import { normalizarDiasFechados, normalizarHorario } from "@/features/delivery/regras/deliveryHorario";
import { OPCOES_DE_DIAS, OPCOES_DE_LIMITE } from "@/features/delivery/regras/agendamento";
import { apenasDigitosTelefone, mascararTelefone, telefoneValido } from "@/lib/telefone";

// Regras puras da administração do delivery: publicação, filtros, faixas de taxa, distância, subgrupos e formatação.
// ════════════════════════════════════════════════════════════════
// FUNÇÕES PURAS (testadas) — nada de I/O aqui
// ════════════════════════════════════════════════════════════════

/**
 * O produto do PDV pode ir para a vitrine pública do delivery?
 *
 * Nem tudo que vive em `products` é item de cardápio. Insumo e Produção
 * moram lá porque a ficha técnica precisa deles para baixar estoque —
 * mas farinha de trigo e presunto não se vendem por delivery. E produto
 * sem preço (R$ 0,00) é cadastro pela metade: publicado, o cliente pede
 * de graça.
 *
 * Mesma regra do servidor (`public.categoria_interna` + preço > 0 nas
 * RPCs `cardapio_publico` / `criar_pedido_delivery`, migration
 * 20260918). Aqui é só para não OFERECER a importação do que o servidor
 * não publicaria — quem manda continua sendo o banco.
 *
 * @param {{category?:string, price?:number|string}} p - produto do PDV
 * @returns {boolean}
 */
export function produtoPublicavelNoDelivery(p) {
  if (!p) return false;
  if (ehCategoriaFixa(p.category)) return false;
  return Number(p.price) > 0;
}

/**
 * Produtos do PDV que ainda NÃO estão publicados no delivery.
 * Usada na importação (addon): traz o cardápio inteiro pra dentro do
 * delivery de uma vez, sem duplicar o que já foi importado e sem
 * arrastar junto o que não é item de cardápio (ver
 * `produtoPublicavelNoDelivery`).
 *
 * @param {Array<{id:number|string, active?:boolean, category?:string, price?:number}>} products - cardápio do PDV
 * @param {Array<{produto_id:number|string}>} jaPublicados - linhas de produto_delivery
 * @returns {Array} subconjunto de `products` que falta importar
 */
export function produtosParaImportar(products, jaPublicados) {
  const lista = Array.isArray(products) ? products : [];
  const publicados = new Set(
    (Array.isArray(jaPublicados) ? jaPublicados : []).map((p) => String(p?.produto_id))
  );
  return lista.filter(
    (p) =>
      p &&
      p.active !== false &&
      produtoPublicavelNoDelivery(p) &&
      !publicados.has(String(p.id))
  );
}

/**
 * Filtra o catálogo do PDV para o menu de busca de complementos: só
 * produtos ativos, casando o termo pelo nome (sem acento/caixa), já
 * excluindo os que o grupo atual JÁ tem (evita adicionar o mesmo item
 * duas vezes — prevenção de erro > mensagem de erro). Termo vazio lista
 * todos (ativos, não excluídos). Ordenado por nome; teto de resultados
 * para a lista não estourar a tela.
 *
 * @param {Array<{id:number|string, name?:string, active?:boolean}>} products
 * @param {string} termo - texto digitado na busca
 * @param {Array<number|string>} [idsExcluir] - produto_id já no grupo
 * @param {number} [limite] - máximo de resultados (padrão 30)
 * @returns {Array} subconjunto de `products`
 */
export function filtrarProdutos(products, termo, idsExcluir = [], limite = 30) {
  const lista = Array.isArray(products) ? products : [];
  const excluir = new Set(
    (Array.isArray(idsExcluir) ? idsExcluir : []).map((id) => String(id))
  );
  const t = normalizarTexto(termo);
  return lista
    .filter((p) => p && p.active !== false && !excluir.has(String(p.id)))
    .filter((p) => (t === "" ? true : normalizarTexto(p.name).includes(t)))
    .sort((a, b) => normalizarTexto(a.name).localeCompare(normalizarTexto(b.name)))
    .slice(0, Math.max(0, Number(limite) || 30));
}

/**
 * Liga/desliga um produto na lista de vínculos de um grupo (checklist
 * "aparece nestes produtos"). Comparação por String para não tropeçar em
 * bigint vindo do banco vs. number/string vindo da UI. Não muta a lista
 * original — sempre devolve um array novo, ordem preservada.
 *
 * @param {Array<number|string>} ids - produto_ids já vinculados
 * @param {number|string} id - produto a alternar
 * @returns {Array<number|string>} nova lista de vínculos
 */
export function alternarProdutoId(ids, id) {
  const lista = Array.isArray(ids) ? ids : [];
  const alvo = String(id);
  if (lista.some((x) => String(x) === alvo)) {
    return lista.filter((x) => String(x) !== alvo);
  }
  return [...lista, id];
}

/**
 * Filtra os itens do cardápio do DELIVERY (não o catálogo do PDV) para a
 * busca "aparece nestes produtos": casa o termo pelo nome do produto (sem
 * acento/caixa), excluindo os que o grupo JÁ tem vinculados. Termo vazio
 * lista todos (não excluídos). Ordena por nome; teto de resultados.
 *
 * Diferente de filtrarProdutos porque a fonte aqui é o cardápio do
 * delivery — cada item tem shape { produto_id, produto: { name, ... } } —
 * e o que importa é o produto_id do vínculo, não o id do catálogo.
 *
 * @param {Array<{produto_id:number|string, produto?:{name?:string}}>} itens
 * @param {string} termo - texto digitado na busca
 * @param {Array<number|string>} [idsExcluir] - produto_id já vinculados
 * @param {number} [limite] - máximo de resultados (padrão 30)
 * @returns {Array} subconjunto de `itens`
 */
export function filtrarItensDelivery(itens, termo, idsExcluir = [], limite = 30) {
  const lista = Array.isArray(itens) ? itens : [];
  const excluir = new Set(
    (Array.isArray(idsExcluir) ? idsExcluir : []).map((id) => String(id))
  );
  const t = normalizarTexto(termo);
  return lista
    .filter((it) => it && !excluir.has(String(it.produto_id)))
    .filter((it) => (t === "" ? true : normalizarTexto(it.produto?.name).includes(t)))
    .sort((a, b) =>
      normalizarTexto(a.produto?.name).localeCompare(normalizarTexto(b.produto?.name))
    )
    .slice(0, Math.max(0, Number(limite) || 30));
}

/**
 * Normaliza uma faixa de taxa vinda da UI para o formato gravado no
 * jsonb faixas_taxa. Três tipos:
 *   { tipo:'bairro', bairro, taxa }
 *   { tipo:'cep', cep_ini, cep_fim, taxa }
 *   { tipo:'km', km_ate, taxa }   (anel: cobre até km_ate km do ponto)
 * Sempre devolve um objeto (com taxa numérica ≥ 0); campos de texto
 * aparados. NÃO decide validade — para isso use validarFaixa.
 */
export function normalizarFaixaTaxa(faixa) {
  const taxa = Math.max(0, Number(faixa?.taxa) || 0);
  if (faixa?.tipo === "km") {
    return {
      tipo: "km",
      km_ate: Math.max(0, Number(faixa?.km_ate) || 0),
      taxa,
    };
  }
  if (faixa?.tipo === "cep") {
    return {
      tipo: "cep",
      cep_ini: soDigitos(faixa?.cep_ini, 8),
      cep_fim: soDigitos(faixa?.cep_fim, 8),
      taxa,
    };
  }
  return {
    tipo: "bairro",
    bairro: String(faixa?.bairro ?? "").trim(),
    taxa,
  };
}

/**
 * Uma faixa está pronta para gravar?
 *   bairro: precisa de nome de bairro.
 *   cep: precisa dos 8 dígitos em cada ponta e cep_ini ≤ cep_fim.
 *   km: precisa de km_ate > 0 (o anel tem que ter raio).
 * (Taxa 0 é válida — entrega grátis naquela faixa.)
 */
export function validarFaixa(faixa) {
  const f = normalizarFaixaTaxa(faixa);
  if (f.tipo === "km") {
    return f.km_ate > 0;
  }
  if (f.tipo === "cep") {
    if (f.cep_ini.length !== 8 || f.cep_fim.length !== 8) return false;
    return f.cep_ini <= f.cep_fim;
  }
  return f.bairro.length > 0;
}

/** Rótulo humano de uma faixa, para listar no painel. */
export function faixaResumo(faixa) {
  const f = normalizarFaixaTaxa(faixa);
  const valor = f.taxa > 0 ? formatarReais(f.taxa) : "Grátis";
  if (f.tipo === "km") {
    return `Até ${formatarKm(f.km_ate)} km, ${valor}`;
  }
  if (f.tipo === "cep") {
    return `CEP ${formatarCep(f.cep_ini)} a ${formatarCep(f.cep_fim)}, ${valor}`;
  }
  return `${f.bairro || "Bairro"}, ${valor}`;
}

/**
 * Aplica UMA mudança de faixa sobre a lista que o banco tem agora (TD032,
 * Rodada 202). Quem chama relê a lista antes; assim a faixa que outro aparelho
 * pôs ou tirou depois que a tela abriu não se perde.
 *
 *   { acao: "adicionar", faixa } põe a faixa no fim;
 *   { acao: "remover", faixa }   tira a primeira faixa de mesmo conteúdo.
 *
 * A faixa não tem id no banco, e o `uid` da tela (TD015) nasce a cada leitura
 * e não é gravado. O que é igual nos dois aparelhos é o conteúdo, pela mesma
 * normalização da gravação (tipo, bairro ou CEPs ou km, e taxa).
 *
 * Devolve a lista nova, sem mexer na recebida, ou null quando não há o que
 * gravar: faixa incompleta, ação desconhecida, ou a faixa a remover já não
 * está na lista.
 */
export function aplicarMudancaDeFaixa(faixas, mudanca) {
  const lista = Array.isArray(faixas) ? faixas : [];
  const faixa = mudanca?.faixa;
  if (!faixa || typeof faixa !== "object") return null;
  if (mudanca.acao === "adicionar") return validarFaixa(faixa) ? [...lista, faixa] : null;
  if (mudanca.acao === "remover") {
    const chave = chaveDaFaixa(faixa);
    const i = lista.findIndex((f) => chaveDaFaixa(f) === chave);
    return i < 0 ? null : lista.filter((_, j) => j !== i);
  }
  return null;
}

function chaveDaFaixa(faixa) {
  return JSON.stringify(normalizarFaixaTaxa(faixa));
}

/**
 * Sanitiza o objeto de configuração antes de gravar em config_delivery.
 * Garante tipos corretos, números não-negativos, faixas normalizadas e
 * só as válidas. Faixas por km ficam ordenadas do menor anel para o maior
 * (para a seleção "menor anel que cobre" ficar previsível). Nunca confia
 * direto no que veio da UI.
 */
export function sanitizarConfig(config) {
  const faixas = (Array.isArray(config?.faixas_taxa) ? config.faixas_taxa : [])
    .filter(validarFaixa)
    .map(normalizarFaixaTaxa)
    .sort((a, b) =>
      a.tipo === "km" && b.tipo === "km" ? a.km_ate - b.km_ate : 0
    );
  return {
    aberto: !!config?.aberto,
    pedido_minimo: Math.max(0, Number(config?.pedido_minimo) || 0),
    tempo_preparo_min: Math.max(0, Math.round(Number(config?.tempo_preparo_min) || 0)),
    horario: normalizarHorario(config?.horario),
    faixas_taxa: faixas,
    origem_lat: coordOuNull(config?.origem_lat, -90, 90),
    origem_lng: coordOuNull(config?.origem_lng, -180, 180),
    endereco_origem:
      typeof config?.endereco_origem === "string"
        ? config.endereco_origem.trim() || null
        : null,
    // Cadeado da UI: trava a edição do endereço de origem depois de salvo.
    // Só afeta a escrita no painel — nada no cálculo da taxa.
    endereco_origem_bloqueado: !!config?.endereco_origem_bloqueado,
    // Retirada no local. O endereço mostrado ao cliente é o `endereco_origem`
    // — e é o servidor que só oferece a opção quando ele existe, para a
    // vitrine nunca dizer "retire no local" sem dizer onde é o local.
    permite_retirada: !!config?.permite_retirada,
    // Confirmação no WhatsApp ao aceitar o pedido. Desligado por padrão:
    // é uma aba que se abre sozinha, e isso só pode acontecer para quem
    // pediu. Quem aceita dez pedidos seguidos não quer dez abas.
    whatsapp_no_aceite: !!config?.whatsapp_no_aceite,
    // Pedido novo já nasce aceito, sem o clique de "Aceitar". Desligado
    // por padrão: aceitar é uma decisão, e ligá-la sozinha para todo mundo
    // tiraria de quem confere pedido a pedido a única chance de recusar.
    // Quem aplica é o servidor (20261220) — o pedido NASCE em_preparo, em
    // vez de ser movido depois, para não existir janela nem corrida.
    aceite_automatico: !!config?.aceite_automatico,
    // Desabilitar o produto no cadastro do PDV também o tira do cardápio
    // online. Desligado por padrão: "acabou para entrega mas tem no balcão"
    // é situação de todo dia, e ligar isso sozinho mudaria o comportamento
    // de quem usa as duas chaves de propósito. Quem aplica é um gatilho no
    // banco (20261213) — a regra vale para toda escrita em products, não só
    // para a tela que a originou.
    espelhar_desabilitado: !!config?.espelhar_desabilitado,
    // Produto novo do PDV entra sozinho no cardápio online. Desligado por
    // padrão: ligar sozinho publicaria na internet tudo o que fosse
    // cadastrado a partir de agora, e há quem mantenha de propósito o
    // cardápio online menor que o do salão. Quem aplica é um gatilho no
    // banco (20261215) — produto nasce de mais de um lugar.
    sincronizar_automatico: !!config?.sincronizar_automatico,
    // WhatsApp da loja (rodada 250): o número do botão "Falar com a loja no
    // WhatsApp" do cardápio online. Vai só com os dígitos, e vazio vira nulo
    // (o botão some). Número que não existe não vira nulo aqui, porque isso
    // apagaria o número salvo sem ninguém pedir: a tela recusa antes
    // (validarWhatsappDaLoja) e o CHECK do banco (20270308) recusa depois.
    whatsapp_loja: apenasDigitosTelefone(config?.whatsapp_loja) || null,
    // Agendar com a loja fechada (rodada 300): até quantos dias à frente. Só os
    // três prazos da tela, que são os do CHECK do banco (20270420); o resto é
    // desligado, que é como nasce.
    agendar_dias: OPCOES_DE_DIAS.some((o) => o.dias === config?.agendar_dias) ? config.agendar_dias : null,
    // Rodada 321 (20270502): quantos pedidos agendados cabem no mesmo horário, só os
    // números da tela, e os dias em que a loja não abre, que têm coluna própria.
    agendar_limite: OPCOES_DE_LIMITE.includes(config?.agendar_limite) ? config.agendar_limite : null,
    dias_fechados: normalizarDiasFechados(config?.dias_fechados),
  };
}

/** A frase de quando o WhatsApp da loja não é um número que existe. */
export const ERRO_WHATSAPP_DA_LOJA = "Confira o número: DDD e o número completo, como (11) 91234-5678.";

/**
 * A frase de quando o número veio com o "+" e o código de outro país. Diz o
 * que está errado (o número não é do Brasil) e o que fazer, com o mesmo
 * exemplo da frase de sempre, que é o formato que o campo espera.
 */
export const ERRO_WHATSAPP_DE_OUTRO_PAIS = "Use um número do Brasil, sem o + ou com o +55: o DDD e o número, como (11) 91234-5678.";

/**
 * O que o dono digitou no campo "WhatsApp da loja" pode ser gravado?
 * Vazio pode, e apaga o número. Preenchido, tem de ser um telefone que
 * existe, com a mesma régua do telefone do cliente no checkout (DDD de 11 a
 * 99, fixo com 8 dígitos ou celular com 9 começando em 9). É a mesma régua do
 * CHECK do banco: o que passa aqui, o banco aceita.
 *
 * @param {string|null|undefined} texto - o que está no campo, com ou sem máscara
 * @returns {{ok: true, valor: string|null} | {ok: false, erro: string}}
 */
export function validarWhatsappDaLoja(texto) {
  const digitos = apenasDigitosTelefone(texto);
  if (!digitos) return { ok: true, valor: null };
  if (!telefoneValido(digitos)) return { ok: false, erro: ERRO_WHATSAPP_DA_LOJA };
  return { ok: true, valor: digitos };
}

/**
 * Os dígitos do que a pessoa digitou ou colou no campo "WhatsApp da loja".
 *
 * Nada é cortado (ajuste 1 da revisão da rodada 250). O campo cortava em 11
 * dígitos, e "+55 91 98765-4321", como o próprio WhatsApp mostra o número,
 * virava "55919876543": um número de DDD 55 que passa na régua, e o botão de
 * todos os clientes abriria a conversa com um desconhecido.
 *
 * O DDI do Brasil sai quando vem escrito com o "+" na frente do número, e
 * aí sai sempre, qualquer que seja o tamanho do resto (ajuste da revisão da
 * rodada 250): com o "+55" escrito, o 55 é com certeza o código do país. Tirar
 * só quando sobravam 10 ou 11 dígitos deixava "+55 9 8765-4321" (sem o DDD)
 * virar "55987654321", um número de DDD 55 que passa na régua e gravava. Agora
 * sobra "987654321", e a validação recusa com a frase de sempre. A única vez
 * em que o 55 fica é o "+55" sozinho: sem ele o campo ficaria vazio, e vazio
 * apaga o número ao sair do campo; com ele, a pessoa vê "55" e a frase.
 *
 * Quem digita o "+" também chega aqui: o campo guarda o "+" digitado no
 * começo enquanto o que vem depois ainda pode ser o 55, e quando o resto do
 * número chega, o 55 sai como no colado (useCampoWhatsappDaLoja, ajuste 1 da
 * revisão da rodada 275). Sem o "+", nada sai, nem de 12 ou 13 dígitos:
 * "55" seguido de 10 dígitos pode ser o DDD 55 com um dígito a mais, e quem
 * decide é a pessoa, vendo o número inteiro no campo e a frase de erro.
 *
 * O "+" com o código de outro país também não sai daqui, e os dígitos ficam
 * como vieram: "+51 987 654 321" dá "51987654321", que passa na régua como
 * DDD 51. Quem recusa esse número é `whatsappDeOutroPais`, que o campo
 * pergunta antes de usar estes dígitos (ajuste da revisão da rodada 275).
 *
 * @param {string|null|undefined} texto - o valor do campo, com ou sem máscara
 * @returns {string} só os dígitos, sem o DDI quando ele veio escrito com "+"
 */
export function digitosDoWhatsappDaLoja(texto) {
  const bruto = comMaisComum(texto);
  const digitos = apenasDigitosTelefone(bruto);
  const ddiEscrito = /^\D*\+\s*55/.test(bruto);
  if (ddiEscrito && digitos.length > 2) return digitos.slice(2);
  return digitos;
}

/**
 * O "+" largo (U+FF0B, U+FE62) que alguns teclados e o WhatsApp colam parece um
 * "+", mas não é o caractere do "+": sem a troca, "＋51 987 654 321" escapava
 * da pergunta do outro país e virava DDD 51.
 * @param {string} texto
 * @returns {string}
 */
export function comMaisComum(texto) {
  return String(texto ?? "").replace(/[\uFF0B\uFE62]/g, "+");
}

/**
 * O que a pessoa digitou ou colou no campo "WhatsApp da loja" é um número de
 * outro país? É quando vem com o "+" na frente e o que segue o "+" já não pode
 * ser o 55 do Brasil: "+51 987 654 321" (um celular do Peru), "+56 9 1234
 * 5678" (Chile), "+1 (415) 555-0100". O "+" sozinho, "+5" e "+55" ainda podem
 * virar o +55, e o "+55" com o resto do número é do Brasil.
 *
 * Sem esta pergunta, o "+" sumia e os dígitos viravam DDD: "+51 987 654 321"
 * gravava "51987654321", um número de DDD 51 (Porto Alegre) que passa na
 * régua, e o botão de todos os clientes abriria a conversa com um
 * desconhecido, sem frase nenhuma (ajuste da revisão da rodada 275, a mesma
 * classe do "+55" sem o DDD da rodada 250). A régua, e o CHECK do banco, só
 * aceitam número do Brasil, então recusar o "+" que não é o do 55 não tira
 * nada que pudesse ser gravado. Quem tira o "+" decide que os dígitos são DDD
 * e número, e vê isso na máscara antes de gravar.
 *
 * @param {string|null|undefined} texto - o valor do campo, com ou sem máscara
 * @returns {boolean}
 */
export function whatsappDeOutroPais(texto) {
  const bruto = comMaisComum(texto);
  if (!/^\D*\+/.test(bruto)) return false;
  const digitos = apenasDigitosTelefone(bruto);
  return !digitos.startsWith("55") && !"55".startsWith(digitos);
}

/**
 * Como o campo "WhatsApp da loja" mostra os dígitos: com a máscara até 11, e
 * passou disso, todos os dígitos como estão. A máscara corta em 11, e o campo
 * não pode esconder o que vai ser conferido ao sair dele.
 * @param {string} digitos
 * @returns {string}
 */
export function mostrarWhatsappDaLoja(digitos) {
  const d = apenasDigitosTelefone(digitos);
  return d.length > 11 ? d : mascararTelefone(d);
}

/**
 * A frase depois do Salvar da aba Delivery das Configurações, no computador e
 * no celular (rodada 275). O botão grava o horário, o WhatsApp da loja ou os
 * dois, e a frase diz o que foi gravado; com os dois, uma frase só.
 * @param {{horario?: {auto: boolean}|null, whatsapp?: {valor: string|null}|null}} gravado
 *   o horário salvo e o número salvo, ou nulo para o que não foi
 * @returns {string}
 */
export function mensagemDoSalvarDoDelivery({ horario = null, whatsapp = null } = {}) {
  // Apagar o número tira o botão do cardápio de todos os clientes; a frase diz
  // isso também quando o horário foi junto (ajuste 1 da revisão da rodada 275).
  if (horario && whatsapp) {
    return whatsapp.valor
      ? "Configurações salvas."
      : "Configurações salvas. O WhatsApp da loja foi apagado e o botão saiu do cardápio online.";
  }
  if (horario) return horario.auto ? "Abertura automática salva." : "Abertura automática desligada.";
  if (whatsapp) {
    return whatsapp.valor ? "WhatsApp da loja salvo." : "WhatsApp da loja apagado. O botão saiu do cardápio online.";
  }
  return "";
}

/**
 * Sanitiza SÓ os campos que a tela mandou gravar (achado C11, Rodada 197).
 * Cada campo passa pela mesma limpeza de `sanitizarConfig`; o que não veio
 * fica de fora, e o que a tabela não conhece (tenant_id, updated_at, uid) cai.
 *
 * É o que impede uma tela de devolver ao banco a cópia velha de um campo que
 * ela não mexeu: o botão do topo grava só `aberto`, a aba Entrega só o que foi
 * editado, e nenhum desfaz o outro.
 */
export function sanitizarCamposConfig(campos) {
  if (!campos || typeof campos !== "object") return {};
  const limpo = sanitizarConfig(campos);
  const saida = {};
  for (const campo of Object.keys(limpo)) {
    if (Object.prototype.hasOwnProperty.call(campos, campo)) saida[campo] = limpo[campo];
  }
  return saida;
}

// ── Distância / anéis por km (cálculo grátis, sem serviço pago) ─────

/**
 * Distância em km, em linha reta, entre dois pontos (lat/lng em graus),
 * pela fórmula de Haversine. É o mesmo cálculo que o servidor faz em SQL
 * (calcular_taxa_entrega) — o front usa só para PRÉ-VISUALIZAR no mapa; o
 * valor que vale é sempre o que a RPC devolve. Coordenada inválida → null.
 */
export function distanciaKm(lat1, lng1, lat2, lng2) {
  const a1 = Number(lat1), o1 = Number(lng1), a2 = Number(lat2), o2 = Number(lng2);
  if ([a1, o1, a2, o2].some((n) => !Number.isFinite(n))) return null;
  const R = 6371; // raio médio da Terra (km)
  const rad = (g) => (g * Math.PI) / 180;
  const dLat = rad(a2 - a1);
  const dLng = rad(o2 - o1);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a1)) * Math.cos(rad(a2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Escolhe o anel por km para uma distância: o MENOR anel (km_ate) que
 * ainda cobre a distância. Fora de todos os anéis → null (fora da área).
 * Ignora faixas que não são do tipo km. Espelha a regra do servidor.
 *
 * @param {Array} faixas - faixas_taxa (mistura tolerada; só km conta)
 * @param {number} dist - distância em km
 * @returns {{tipo:'km', km_ate:number, taxa:number}|null}
 */
export function selecionarFaixaKm(faixas, dist) {
  const d = Number(dist);
  if (!Number.isFinite(d)) return null;
  const aneis = (Array.isArray(faixas) ? faixas : [])
    .filter((f) => f?.tipo === "km")
    .map(normalizarFaixaTaxa)
    .filter((f) => f.km_ate > 0)
    .sort((a, b) => a.km_ate - b.km_ate);
  return aneis.find((f) => f.km_ate >= d) || null;
}

/** A config está no modo "por distância"? (tem ao menos um anel km). */
export function temFaixasKm(faixas) {
  return (Array.isArray(faixas) ? faixas : []).some((f) => f?.tipo === "km");
}

// ── Subgrupos aninhados (reciclagem estilo iFood) ───────────────────

/**
 * Aninhar `filhoId` sob `paiId` criaria um ciclo? Um ciclo trava a
 * recursão (grupo que contém a si mesmo, direta ou indiretamente). A regra
 * do banco (CHECK grupo_pai_id <> grupo_filho_id) barra só o auto-vínculo
 * direto; aqui barramos também o INDIRETO na UI, antes de gravar
 * (prevenção de erro > mensagem de erro, Princípio nº 1).
 *
 * Cria ciclo quando pai === filho OU quando o PAI já é alcançável a partir
 * do FILHO (o filho já tem o pai na sua própria subárvore) — anexar o filho
 * fecharia o laço.
 *
 * @param {Array<{id:string, subgrupoIds?:string[]}>} grupos - biblioteca
 * @param {string} paiId - grupo que receberá o subgrupo
 * @param {string} filhoId - grupo a anexar como subgrupo
 * @returns {boolean}
 */
export function subgrupoCriaCiclo(grupos, paiId, filhoId) {
  if (paiId == null || filhoId == null) return false;
  if (String(paiId) === String(filhoId)) return true;
  const porId = new Map(
    (Array.isArray(grupos) ? grupos : []).map((g) => [String(g?.id), g])
  );
  // BFS a partir do filho: se alcançarmos o pai, anexar fecharia o ciclo.
  const alvo = String(paiId);
  const vistos = new Set();
  const fila = [String(filhoId)];
  while (fila.length > 0) {
    const atual = fila.shift();
    if (atual === alvo) return true;
    if (vistos.has(atual)) continue;
    vistos.add(atual);
    const g = porId.get(atual);
    for (const sub of g?.subgrupoIds ?? []) fila.push(String(sub));
  }
  return false;
}

// ── auxiliares puras internas ──────────────────────────────────────

function soDigitos(bruto, max) {
  const d = String(bruto ?? "").replace(/\D/g, "");
  return max ? d.slice(0, max) : d;
}

/** "90000000" → "90000-000" (parcial enquanto digita). */
export function formatarCep(bruto) {
  const d = soDigitos(bruto, 8);
  if (d.length <= 5) return d;
  return `${d.slice(0, 5)}-${d.slice(5)}`;
}


/** Km sem casas inúteis: 3 → "3", 2.5 → "2,5". */
export function formatarKm(valor) {
  const n = Math.max(0, Number(valor) || 0);
  return (Number.isInteger(n) ? String(n) : n.toFixed(1)).replace(".", ",");
}

/** Coordenada válida dentro do intervalo, ou null (não confia na UI). */
function coordOuNull(bruto, min, max) {
  const n = Number(bruto);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
}
