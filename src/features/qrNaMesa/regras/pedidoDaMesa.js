// O pedido que o cliente mandou pela página da mesa (rodada 320), do lado da equipe.
//
// Ele é um rascunho: nada foi para a cozinha. A equipe o põe no carrinho e lança pelo
// caminho de sempre. O item do carrinho leva `pedidoDaMesa` com o id do pedido, e é essa
// marca, na comanda gravada, que diz que ele foi anotado, no banco e aqui. Nada depende
// de uma segunda chamada dar certo.
import { isErroDeRede } from "@/lib/offline/rede";
import { recusaDaMensalidade } from "@/features/caixa/regras/avisosDoCancelamento";
import { montarItemCombo, montarItemProdutoEscolhas, itensQueVemNoCombo } from "@/features/cardapio/regras/combos";
import { produtoVendavel } from "@/features/cardapio/regras/categoriasProduto";
import { porQueSaiuDaVenda, produtoAcabadoNoCombo } from "@/features/cardapio/regras/acabou";
import { categoriasQueSumiram, motivoDoComboDeMontar } from "@/features/cardapio/regras/composicaoDoCombo";
import { resolverOpcoes } from "@/features/cardapio/dados/gruposEscolha";
import { doPedidoDaMesa } from "@/features/comandas/regras/esperasGuardadas";
import { acrescentadoPelaPessoa, mesmoDoCardapio, unidadesComAsDele } from "@/features/comandas/regras/linhaDoCarrinho";
import { comoRefazerODaMesa, emLista } from "@/features/comandas/regras/pedidoConferido";
import { fmtComanda } from "@/features/comandas/regras/rotuloComanda";
import { fusoDoEstabelecimento } from "@/utils/datas";
import { novoUuid } from "@/lib/uuid";
import { mesaNormalizada, mesmaMesa, rotuloDaMesa } from "./enderecoDaMesa";

const FALHOU = "Não deu certo agora. Toque de novo.";
const RECUSAS_NOSSAS = ["42501", "P0002", "22023"];
const TECNICO = /permission denied|violates|policy|does not exist|syntax|null value/i;

/** A linha de `pedidos_da_mesa` no formato do chamado: os dois moram na mesma faixa. */
export function comoChamado(linha) {
  return {
    id: linha.id,
    mesa: linha.mesa,
    motivo: "pedido",
    vez: linha.vez,
    chamado_em: linha.enviado_em,
    esperando_desde: linha.enviado_em,
    atendido_em: linha.situacao === "aberto" ? null : linha.resolvido_em ?? linha.enviado_em,
    itens: linha.itens ?? [],
    pego_em: linha.pego_em ?? null,
    pego_por: linha.pego_por ?? null,
    pego_aparelho: linha.pego_aparelho ?? null,
  };
}

/** "20:14", no fuso do estabelecimento. */
export function horaDoSalao(iso) {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: fusoDoEstabelecimento(), hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

/** Os pedidos cuja marca já está em alguma comanda da tela. */
export function pedidosNasComandas(comandas) {
  const ids = new Set();
  for (const comanda of comandas ?? []) {
    for (const item of Array.isArray(comanda.items) ? comanda.items : []) if (item?.pedidoDaMesa) ids.add(item.pedidoDaMesa);
  }
  return ids;
}

/** A comanda da tela onde o pedido já está, ou null. */
export function comandaDoPedido(comandas, id) {
  return (comandas ?? []).find((comanda) => pedidosNasComandas([comanda]).has(id)) ?? null;
}

/** Os pedidos da mesa que têm item no carrinho, por lançar. */
export function pedidosNoCarrinho(itens) {
  return [...new Set((itens ?? []).map((i) => i.pedidoDaMesa).filter(Boolean))];
}

/**
 * O carrinho sem o que veio daquele pedido. O que a pessoa acrescentou está em linha dela, sem a
 * marca (`acrescentar`, em linhaDoCarrinho.js, rodada 340), e fica como está.
 */
export const semOPedido = (itens, id) => itens.filter((item) => item.pedidoDaMesa !== id);

/** O mesmo do cardápio, com a mesma observação. */
const comoEle = (item) => (outro) => mesmoDoCardapio(item, outro) && String(item.obs ?? "") === String(outro.obs ?? "");

/** O que do pedido está no carrinho, como entrou: quem apaga a observação numa linha dele não a tirou do carrinho. */
const oQueResta = (itens, prontos) => itens.filter(doPedidoDaMesa).map((i) => prontos.find((p) => p._key === i._key) ?? i);
const aindaVai = (item, restam, porEscolher) => porEscolher.some((p) => p.chave === item._key) || restam.some(comoEle(item));

/**
 * Quantas unidades da pessoa já levam a observação de cada item do pedido, pela chave dele, para `avisoDoQueFicou`.
 * Acompanha o carrinho enquanto o item vai, e guarda a última conta (`antes`) quando ele sai: a unidade com a
 * mesma alergia, que é de outra pessoa da mesa, não pode calar o aviso do que ela refez sem ela. Na dúvida, avisa: quem
 * montou o substituto com a alergia antes de tirar o do cliente lê o aviso se puser mais um sem ela.
 *
 * @returns {Record<string, number[]>}
 */
export function quantosJaLevavam({ vieram, prontos, porEscolher, itens, naoVai = () => false }, antes = {}) {
  const restam = oQueResta(itens, prontos);
  const quePodemIr = itens.filter((i) => !naoVai(i));
  return Object.fromEntries(vieram.map((item) => [item._key,
    aindaVai(item, restam, porEscolher) ? unidadesComAsDele(quePodemIr, item, mesmoDoCardapio) : antes[item._key] ?? []]));
}

/**
 * O que dizer do pedido que está na mão, pelo que há no carrinho agora, ou "" (rodada 340). O que a pessoa
 * pôs a mais do mesmo produto fica em linha dela, e parece o do cliente:
 *
 * - não resta nada do pedido: o que ficou vai para a cozinha sem a marca, e o pedido, que continua na
 *   lista, iria outra vez. Olha tudo o que veio nele, com qualquer escolha, porque há quem refaça o sabor
 *   pela grade;
 * - ele ainda vai, com outro item no carrinho ou por escolher: só há o que dizer se algum que saiu levou
 *   uma observação do cliente que o da pessoa não tem. A frase diz todos eles, porque a tela mostra só a
 *   última, e a saída: escrever, onde há campo para isso, ou refazer pelo pedido.
 *
 * É uma conta sobre o carrinho, e não sobre o toque: a ordem e o caminho por onde o item saiu, ou o da
 * pessoa entrou, não mudam a resposta (ajuste 2 da revisão). Do que passou ela só recebe `jaLevavam`.
 *
 * @param {{ vieram: object[], prontos: object[], porEscolher: object[], itens: object[], mesa: string,
 *   escreveObs?: boolean, semInternet?: boolean, naoVai?: (item: object) => boolean, jaLevavam?: Record<string, number[]> }} p
 *   `vieram`: tudo o que o pedido trazia, o que esperava escolha com a chave dela em `_key`; `prontos`: o que
 *   dele entrou no carrinho, como entrou; `itens`: o carrinho de agora; `mesa`: como a tela a chama, "Mesa 5";
 *   `escreveObs`: a tela tem onde escrever observação; `naoVai`: a linha que não pode mais ir; `jaLevavam`: `quantosJaLevavam`
 */
export function avisoDoQueFicou({ vieram, prontos, porEscolher, itens, mesa, escreveObs = false, semInternet = false, naoVai = () => false, jaLevavam = {} }) {
  const quePodemIr = itens.filter((i) => !naoVai(i));
  const daPessoa = (item) => acrescentadoPelaPessoa(quePodemIr, item, mesmoDoCardapio, jaLevavam[item._key]);
  const restam = oQueResta(itens, prontos);
  if (restam.length === 0 && porEscolher.length === 0) {
    return vieram.some((item) => daPessoa(item).qtd > 0)
      ? `O pedido da ${mesa} saiu do carrinho e continua na lista. O que você pôs a mais não faz parte dele.` : "";
  }
  const sairam = vieram.filter((item) => !aindaVai(item, restam, porEscolher) && daPessoa(item).semAObservacao);
  if (sairam.length === 0) return "";
  const oQueFoiSem = sairam.some((item) => daPessoa(item).qtdSemEla < daPessoa(item).qtd) ? "Parte do que" : "O que";
  const saida = escreveObs
    ? `escreva ${emLista(sairam.map(({ name, obs }) => `“${obs.join(", ")}” em Obs. de ${name}`))}.`
    : comoRefazerODaMesa("limpar", semInternet);
  return `Você tirou ${emLista([...new Set(sairam.map((i) => i.name))])} do pedido da ${mesa}. ${oQueFoiSem} você pôs a mais entrou sem a observação do cliente. Para levá-la, ${saida}`;
}

// A chave da linha no carrinho é um uuid (integração das rodadas 330 a 336, resíduo da
// rodada 331): o pedido monta várias linhas no mesmo milissegundo, e Date.now() +
// Math.random() perdia a parte sorteada na soma, repetindo a chave uma vez em quatro mil.
const comAMarca = (item, id, obs, qty) => ({ ...item, qty, ...(obs ? { obs: [obs] } : {}), pedidoDaMesa: id, _key: novoUuid() });

/** Por que o item que espera as escolhas não se vende mais, pelo catálogo de agora, ou "". */
export function porQueForaDaVenda({ produto, combo }, products) {
  if (combo) {
    const acabado = produtoAcabadoNoCombo(combo, products);
    return acabado ? porQueSaiuDaVenda(acabado) : "";
  }
  const atual = products.find((p) => p.id === produto.id);
  return produtoVendavel(atual) ? "" : porQueSaiuDaVenda(atual ?? produto);
}

/**
 * Por que o combo de montar não vai para o carrinho, ou "" (ajuste da revisão da
 * rodada 331, B-01). É a regra da grade (ProductGrid), com as opções que a janela
 * de escolhas mostraria (`resolverOpcoes`): o combo que a grade trava não entra
 * pelo pedido da mesa, nem vazio pelo preço cheio, nem pela janela que deixaria
 * confirmar sem nada.
 *
 * A categoria da escolha obrigatória que não existe mais no catálogo (renomeada)
 * vem antes do "sem opção agora", como na grade e no painel do delivery, e diz o
 * que fazer (integração das rodadas 330 a 336, 27/12/2026).
 */
function porQueComboDeMontarFora(combo, nome, products) {
  const categoriaExiste = (categoria) => products.some((p) => p?.category === categoria);
  const motivo = motivoDoComboDeMontar(combo, combo.grupos, (g) => resolverOpcoes(g, products).length > 0, categoriaExiste);
  const qual = combo.nome || nome;
  if (motivo === "cadastro") return `${qual} está incompleto. Complete este combo em Cadastro Produtos, aba Combos.`;
  if (motivo === "categoria") {
    const sumidas = categoriasQueSumiram(combo.grupos, categoriaExiste);
    if (sumidas.length === 1) {
      return `${qual} está sem opção: a categoria ${sumidas[0]}, da escolha obrigatória, não existe mais. Escolha a categoria de novo no combo, em Cadastro Produtos, aba Combos.`;
    }
    const nomes = `${sumidas.slice(0, -1).join(", ")} e ${sumidas[sumidas.length - 1]}`;
    return `${qual} está sem opção: as categorias ${nomes}, das escolhas obrigatórias, não existem mais. Escolha as categorias de novo no combo, em Cadastro Produtos, aba Combos.`;
  }
  if (motivo === "agora") return `${qual} está sem opção agora: nenhuma opção das escolhas está à venda.`;
  return "";
}

/** O item que esperava as escolhas, pronto para o carrinho. */
export function itemEscolhido(id, porEscolher, escolhas, qtd) {
  const { produto, combo, categoria, obs } = porEscolher;
  const item = combo ? { ...montarItemCombo(combo, escolhas), category: categoria } : montarItemProdutoEscolhas(produto, escolhas);
  return comAMarca(item, id, obs, qtd);
}

/**
 * O pedido como itens de carrinho, do jeito que a grade da Frente de Caixa os põe: o
 * preço é o do catálogo de agora, e o que na grade abre a janela de escolhas espera ela.
 *
 * `prontos` vão para o carrinho; `porEscolher` esperam a opção; `fora` saíram da venda
 * depois que o cliente mandou, com a frase do porquê.
 */
export function montarItensDoPedido(pedido, { products, combos, gruposPorProduto }) {
  const prontos = [];
  const porEscolher = [];
  const fora = [];
  (pedido.itens ?? []).forEach((linha, n) => {
    const { nome, qtd, obs } = linha;
    const naoVende = (motivo) => fora.push({ nome, qtd, motivo });
    const espera = (dados) => porEscolher.push({ chave: `${pedido.id}:${n}`, titulo: nome, qtd, obs, ...dados });
    if (linha.combo_id) {
      const combo = combos.find((c) => c.id === linha.combo_id);
      const acabado = combo && produtoAcabadoNoCombo(combo, products);
      if (!combo || acabado) { naoVende(acabado ? porQueSaiuDaVenda(acabado) : `${nome} não está mais à venda.`); return; }
      const semOpcao = porQueComboDeMontarFora(combo, nome, products);
      if (semOpcao) { naoVende(semOpcao); return; }
      const principal = products.find((p) => p.id === combo.item_principal_id);
      if (combo.grupos?.length > 0) {
        espera({ combo, categoria: principal?.category, grupos: combo.grupos, precoBase: Number(combo.preco_total) || 0, jaVemCom: itensQueVemNoCombo(combo, principal) });
      } else {
        prontos.push(comAMarca({ ...montarItemCombo(combo), category: principal?.category }, pedido.id, obs, qtd));
      }
      return;
    }
    const produto = products.find((p) => p.id === linha.produto_id);
    if (!produtoVendavel(produto)) { naoVende(porQueSaiuDaVenda(produto ?? { name: nome })); return; }
    const grupos = gruposPorProduto[produto.id] ?? [];
    if (grupos.length > 0) espera({ produto, grupos, precoBase: Number(produto.price) || 0 });
    else prontos.push(comAMarca(produto, pedido.id, obs, qtd));
  });
  return { prontos, porEscolher, fora };
}

const SAIU_DO_CAIXA = ["closed", "cancelada"];

/**
 * As comandas abertas desta mesa. `certa` é a única, quando não há dúvida de que é dela.
 * `parecidas` são as outras mesas cadastradas que se leem igual ("5" e "05"), que o banco
 * manda: a comanda escrita como uma delas é dela, e a "Mesa 5" não diz de qual das duas é.
 */
export function comandasParaOPedido(mesa, abertas, parecidas = []) {
  const escrita = (c) => String(c.mesa ?? "").trim();
  const daMesa = abertas.filter((c) => !SAIU_DO_CAIXA.includes(c.status) && c.created_by !== "delivery"
    && mesmaMesa(c.mesa, mesa) && !parecidas.includes(escrita(c)));
  const semDuvida = daMesa.length === 1 && (parecidas.length === 0 || escrita(daMesa[0]) === String(mesa).trim());
  return { certa: semDuvida ? daMesa[0] : null, daMesa };
}

/** O número para a comanda nova: o da mesa, como no Mapa, se nenhuma aberta já o usa. */
export function numeroSugerido(mesa, abertas) {
  return abertas.some((c) => mesaNormalizada(c.comanda) === mesaNormalizada(mesa)) ? "" : String(mesa);
}

/** Por que este aparelho não pode pôr o pedido na comanda. Vazio quando pode. */
export function porQueNaoPego({ resultado, comanda, pedido }) {
  const qual = pedido.mesa ? `pedido da ${rotuloDaMesa(pedido.mesa)}` : "pedido da mesa";
  switch (resultado) {
    case "com_outro": return `${pedido.pego_por} acabou de pegar o ${qual}. Se em um minuto não estiver na comanda, toque de novo.`;
    case "anotado": return `O ${qual} já está na ${comanda ? fmtComanda(comanda) : "comanda"}.`;
    case "recusado": return `O ${qual} já foi encerrado sem lançar: a mesa espera alguém ir lá.`;
    case "venceu": return `O ${qual} tem mais de duas horas. Confirme na mesa antes de lançar.`;
    default: return "";
  }
}

/** A recusa do banco como a tela mostra. */
export function recusaDoPedido(error) {
  if (isErroDeRede(error)) return "Sem internet, não dá para resolver o pedido da mesa. Confira a rede e toque de novo.";
  if (recusaDaMensalidade(error)) {
    return "O sistema está bloqueado pela mensalidade. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.";
  }
  const mensagem = String(error?.message ?? "");
  // O banco confere quem resolve pela mesma função do pedido de conta.
  if (mensagem === "Seu usuário não pode pedir a conta.") return "Seu usuário não pode resolver os pedidos das mesas.";
  if (RECUSAS_NOSSAS.includes(error?.code) && mensagem && !TECNICO.test(mensagem)) return mensagem;
  return FALHOU;
}

/** A recusa não tem explicação para a pessoa: é falha do sistema, e vai para o registro de erros. */
export const pedidoSemExplicacao = (mensagem) => mensagem === FALHOU;
