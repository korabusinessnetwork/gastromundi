import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { CaixaContext } from "./CaixaContext";
import { useFuncaoEstavel } from "@/hooks/useFuncaoEstavel";
import { useOffline } from "./OfflineContext";
import { useSessao } from "./SessaoContext";
import { gravarConfig as gravarNoBanco } from "./gravarConfig";
import { gravarVendaNormalizada, marcarVendaCancelada, cancelarVendaNoBanco, cancelarVendaDevolvendoEstoqueNoBanco, assinarVendas, buscarVendaCompleta } from "@/features/caixa/dados/vendas";
import { lerDevolucaoDaVenda, fraseDaDevolucao } from "@/features/estoque/regras/devolucaoDaVenda";
import { gravarFechamento, registrarMovimento, registrarMovimentoNoBanco, cancelarLancamentosDaVenda, funcaoAindaNaoExiste, lerEstadoDoCaixa, abrirCaixaNoBanco, fecharCaixaNoBanco, listarFechamentos } from "@/features/caixa/dados/caixa";
import { verificarSenhaAdmin } from "@/features/sessao/dados/adminAuth";
import {
  SENHA_RECUSADA_NO_CANCELAMENTO,
  CODIGO_VENDA_JA_CANCELADA_NO_BANCO,
  CODIGO_VENDA_JA_CANCELADA,
  VENDA_JA_CANCELADA,
  CODIGO_MENSALIDADE_ATRASADA,
  MENSALIDADE_ATRASADA_NO_CANCELAMENTO,
  recusaDaMensalidade,
  listaDoEstoque,
} from "@/features/caixa/regras/avisosDoCancelamento";
import { estadoDoCaixaDaConfig } from "@/features/caixa/regras/caixa";
import { aoVoltarParaOApp } from "@/lib/aoVoltarParaOApp";
import { lerValor, validarMovimento, MOTIVO_MAX } from "@/features/caixa/regras/caixaMovimentos";
import {
  SENHA_RECUSADA_NA_RETIRADA,
  CAIXA_FECHADO,
  MOVIMENTO_SEM_CONFIRMACAO,
  MOVIMENTO_NAO_REGISTRADO,
  AUTORIZADO_PELA_SENHA_SEM_NOME,
  senhaNecessaria,
  recusaDoMovimento,
} from "@/features/caixa/regras/movimentoNoBanco";
import {
  ABERTURA_NAO_REGISTRADA,
  FECHAMENTO_NAO_REGISTRADO,
  CAIXA_JA_FECHADO_TENTATIVA_ANTERIOR,
  ABERTURA_SEM_CONFIRMACAO,
  FECHAMENTO_SEM_CONFIRMACAO,
  recusaDoCaixa,
} from "@/features/caixa/regras/caixaNoBanco";
import { useRegistrosDaqui } from "./useRegistrosDaqui";
import { sessaoMudou } from "./sessaoMudou";
import { isErroDeRede } from "@/lib/offline/rede";
import { sanitizeInput } from "@/utils/crypto";

import { formatarReais } from "@/lib/dinheiro";
import { useCatalogo } from "./CatalogoContext";
import { conferirSoOQueSaiu, estoqueDaVenda } from "@/features/pdv/regras/estoqueDaVenda";
import { nomeDoProdutoNaVenda } from "@/features/caixa/regras/composicaoDoItem";
import { consumoParaEstoque, labelEstoque } from "@/utils/conversaoUnidades";
import { vendaTemNotaAutorizada } from "@/features/fiscal/dados/fiscal";
import { normalizarPagamentos } from "@/utils/pagamentos";
// Postgres: coluna inexistente (migration ainda não aplicada). A carga, no
// AppContext, usa o mesmo código para o mesmo caso.
const PG_COLUNA_INEXISTENTE = "42703";

// Quem pediu a retirada saiu, e outra pessoa entrou, antes de ela ser gravada.
// Não vai para a fila: movimento de caixa só existe confirmado.
const SESSAO_MUDOU = sessaoMudou("O movimento não foi registrado");

/**
 * Dono do estado do caixa (tarefa 2.9 do plano de refatoração): vendas,
 * fechamentos, fundo, abertura e sessão do caixa, sangrias e suprimentos, as
 * ações de vender, cancelar venda, fechar o caixa e registrar movimento, e o
 * tempo real das vendas entre caixas.
 *
 * Quem lê ou age usa `useCaixa()`. Quem CARREGA (a abertura do app, do banco
 * ou da cópia offline) usa o canal interno `useCaixaCarga()`, que só o
 * `AppProvider` deve chamar.
 *
 * O usuário logado vem do `SessaoProvider` e a fila offline do `OfflineProvider`,
 * os dois por fora deste.
 */
const CaixaCargaContext = createContext(null);

export function useCaixaCarga() {
  const ctx = useContext(CaixaCargaContext);
  if (!ctx) throw new Error("useCaixaCarga deve ser usado dentro de <CaixaProvider>");
  return ctx;
}

export function CaixaProvider({ children }) {
  // O usuário logado mora no SessaoProvider, por fora deste (tarefa 2.9).
  const { currentUser } = useSessao();
  const { products, aplicarSaldosDoBanco } = useCatalogo();
  // A fila offline mora no OfflineProvider, por fora deste (tarefa 2.9).
  const { enfileirarOffline, aindaComQuemPediu, aindaNesteEstabelecimento } = useOffline();
  const { registrarEvento, registrarAtividade, reportarFalha, reportarInconsistencia } = useRegistrosDaqui();
  const [sales,       setSalesLocal]       = useState([]);
  // Rodada 235: as vendas e as retiradas ainda não vieram do banco. A cópia do aparelho
  // não as tem, e a internet que volta não as traz: só a carga que as leu diz que não
  // faltam. Sem isso o caixa fecharia com o dia zerado.
  const [faltamVendas, setFaltamVendas] = useState(true);
  const [fechamentos, setFechamentosLocal] = useState([]);
  const [fundoAtual,      setFundoAtualLocal]    = useState(0);
  const [caixaAberto,     setCaixaAbertoLocal]   = useState(true);
  const [sessaoAbertaEm,  setSessaoAbertaEmLocal] = useState(null);
  const [movimentosCaixa, setMovimentosCaixaLocal] = useState([]);

  // ── Actions: Sales ────────────────────────────────────────────
  // TD009 (etapa 3) — a venda é gravada SÓ nas tabelas relacionais.
  // `sales` era a fonte de verdade e a gravação relacional era backup
  // fire-and-forget; invertida a fonte, o contrato inverteu junto: aqui se
  // espera o resultado e se decide a partir dele.
  const addSale = async (sale) => {
    // Rodada 210: o Receber repetido manda o mesmo id (o do checkout), e a
    // venda não pode aparecer duas vezes na tela enquanto o banco responde
    // "ja_existia".
    setSalesLocal(prev => [sale, ...prev.filter(v => v.id !== sale.id)]);

    // Ajuste da revisão da rodada 235: a cobrança lê o caixa antes de chegar aqui,
    // e nesse meio tempo a pessoa pode ter saído e outra entrado nesta aba, até de
    // outro estabelecimento. A venda já foi paga: vai para a fila, com o carimbo de
    // quem cobrou, e sobe no próximo login de lá que possa gravá-la.
    if (!aindaComQuemPediu()) {
      enfileirarOffline({ tipo: "insert_venda", payload: { id: sale.id, data: sale } });
      return { error: null, offline: true };
    }

    const resultado = await gravarVendaNormalizada(sale, {
      onFalha: ({ etapa, error, venda_id }) => {
        // Sem internet a venda vai para a fila offline logo abaixo e sobe
        // depois: caminho previsto, não inconsistência. Registrar aqui
        // encheria a trilha do Jarvas toda vez que o wi-fi do salão cai.
        if (isErroDeRede(error)) return;
        console.error(`gravação de venda (${etapa}) venda ${venda_id}:`, error);
        reportarFalha(error, { acao: "persistirVendaNormalizada", etapa, tabela: "vendas", venda_id });
        // Trilha durável: em vez de só console, deixa rastro pro Jarvas.
        registrarEvento("venda.gravacao.incompleta", "pdv", {
          venda_id,
          etapa,
          erro: error?.message ?? error?.code ?? String(error),
        }, currentUser?.username);
      },
    });

    if (!resultado.cabecalhoGravado) {
      const error = resultado.falhas[0]?.error ?? { message: "Falha ao gravar a venda." };
      // Sem internet (métodos não-TEF): a venda fica na fila local e sobe
      // sozinha quando a conexão voltar. O evento fica para o reenvio
      // confirmado (executarOpOffline), senão duplicaria.
      if (isErroDeRede(error)) {
        enfileirarOffline({ tipo: "insert_venda", payload: { id: sale.id, data: sale } });
        return { error: null, offline: true };
      }
      // A2 da auditoria — a venda NÃO existe no banco (RLS, constraint...).
      // Sem desfazer o otimista ela continuava somando no Saldo do Dia até
      // alguém recarregar a página: o caixa fechava o dia com dinheiro que
      // nunca foi gravado. addPending/updatePending/removePending já
      // desfaziam; a única ação que mexe em dinheiro era a que não desfazia.
      // (o reportarFalha já saiu no onFalha acima, com a etapa que falhou)
      setSalesLocal(prev => prev.filter(v => v.id !== sale.id));
      console.error("addSale error:", JSON.stringify(error, null, 2));
      throw error;
    }

    // Venda gravada inteira (desde a rodada 0.3 não existe gravação pela
    // metade: é uma transação só no banco).
    // `jaExistia` cobre o clique duplo em finalizar: venda já gravada não
    // vira um segundo `venda.finalizada` para o Jarvas.
    if (!resultado.jaExistia) {
      registrarEvento("venda.finalizada", "pdv", {
        venda_id: sale.id,
        total: sale.total ?? null,
        metodo: sale.metodo ?? sale.payment ?? null,
        itens: Array.isArray(sale.items) ? sale.items.length : null,
      }, currentUser?.username);
    }

    // Mesmo contrato das demais actions: { error } sempre presente.
    return { error: null };
  };

  // TD035: o cancelamento pela função do banco, que confere a senha e cancela
  // venda e lançamentos num passo só. Devolve `{ error }` quando nada foi
  // cancelado, ou a contagem de lançamentos cancelados.
  //
  // Rodada 295 (20270412): a função que cancela também devolve o estoque, na
  // mesma transação, e só o que cada baixa da venda de fato tirou do saldo. A
  // resposta dela vem em `estoqueDoBanco`. Banco sem a 20270412: a função de
  // antes, que cancela sem devolver nada (`estoqueDoBanco` nulo).
  const cancelarPelaFuncaoDoBanco = async (vendaId, { motivo, senha, canceladaPor, canceladaEm }) => {
    let { data, error } = await cancelarVendaDevolvendoEstoqueNoBanco(vendaId, { motivo, senha });
    if (funcaoAindaNaoExiste(error)) ({ data, error } = await cancelarVendaNoBanco(vendaId, { motivo, senha }));
    // Banco sem a 20270203 ainda: o caminho de antes, para o merge não
    // depender da ordem de aplicação.
    if (funcaoAindaNaoExiste(error)) return cancelarSemAFuncaoDoBanco(vendaId, { motivo, senha, canceladaPor, canceladaEm });
    if (error) {
      // O aviso de muitas tentativas é nosso (verificar_senha_admin) e vai
      // para o campo da senha, como antes.
      if (/muitas tentativas/i.test(String(error.message ?? ""))) {
        return { error: { code: "senha_nao_verificada", message: error.message } };
      }
      // A venda já estava cancelada no banco: a resposta se perdeu depois de
      // gravar (Wi-Fi instável) ou outro aparelho cancelou antes. Não é falha,
      // e tentar de novo daria sempre a mesma recusa.
      if (error.code === CODIGO_VENDA_JA_CANCELADA_NO_BANCO) {
        return { error: { code: CODIGO_VENDA_JA_CANCELADA, message: VENDA_JA_CANCELADA }, jaCanceladaNoBanco: true };
      }
      // Mensalidade atrasada: frase própria, porque "tente novamente" não
      // resolve. É o bloqueio funcionando, não falha do sistema.
      if (recusaDaMensalidade(error)) {
        return { error: { code: CODIGO_MENSALIDADE_ATRASADA, message: MENSALIDADE_ATRASADA_NO_CANCELAMENTO } };
      }
      if (!isErroDeRede(error)) reportarFalha(error, { acao: "cancelarVendaFechada", venda_id: vendaId });
      return { error };
    }
    // A senha errada volta sem erro, para a tentativa contada no banco não
    // ser desfeita junto com a recusa.
    if (data?.recusa === "senha_incorreta") {
      return { error: { code: "senha_incorreta", message: SENHA_RECUSADA_NO_CANCELAMENTO } };
    }
    if (data?.cancelada !== true) {
      reportarInconsistencia("cancelamento sem resposta do banco", { acao: "cancelarVendaFechada", tabela: "vendas", venda_id: vendaId });
      return { error: { code: "resposta_inesperada", message: "O sistema não confirmou o cancelamento." } };
    }
    // Desde a 20270209 o banco devolve o gerente ou admin dono da senha.
    return {
      error: null,
      erroLancamentos: null,
      lancamentosCancelados: Number(data.lancamentos_cancelados ?? 0),
      autorizadoPor: data.autorizado_por ?? null,
      estoqueDoBanco: data.estoque ?? null,
    };
  };

  // O caminho de antes da 20270203: a senha conferida à parte, a venda marcada
  // direto na tabela e os lançamentos pela função deles (TD029).
  const cancelarSemAFuncaoDoBanco = async (vendaId, { motivo, senha, canceladaPor, canceladaEm }) => {
    const { ok, erro } = await verificarSenhaAdmin(senha);
    if (!ok) {
      return { error: erro
        ? { code: "senha_nao_verificada", message: erro }
        : { code: "senha_incorreta", message: SENHA_RECUSADA_NO_CANCELAMENTO } };
    }

    // .select() após o update: PostgREST devolve sucesso HTTP com 0 linhas
    // quando a RLS filtra tudo ou o id não existe (mesmo padrão do
    // updateUser) — sem checar, a UI fingiria que cancelou.
    const { data: linhas, error } = await marcarVendaCancelada(vendaId, { motivo, canceladaPor, canceladaEm });
    if (error) {
      // 42703 = coluna inexistente: a migration 20260920 não foi aplicada.
      // Falha explícita de propósito. Fingir sucesso seria pior que o erro:
      // o operador acharia que cancelou e a venda seguiria somando no
      // relatório. Não há fallback pelo caminho antigo — a venda nova nem
      // existe mais em `sales` para receber a marca no blob.
      if (error.code === PG_COLUNA_INEXISTENTE) {
        reportarInconsistencia("cancelamento sem a coluna no banco", { acao: "cancelarVendaFechada", tabela: "vendas", venda_id: vendaId });
        return { error: {
          code: "migration_pendente",
          message: "Cancelamento indisponível: a atualização do banco (20260920_vendas_cancelamento) ainda não foi aplicada. Avise o responsável pelo sistema.",
        } };
      }
      return { error };
    }
    if (!linhas || linhas.length === 0) {
      reportarInconsistencia("write afetou 0 linhas", { acao: "cancelarVendaFechada", tabela: "vendas", venda_id: vendaId });
      return { error: { code: "no_rows_updated", message: "Nenhuma linha atualizada, venda inexistente ou sem permissão." } };
    }

    // Pela função do banco (TD029): o caixa, que é quem cancela, não tem regra
    // de UPDATE em `lancamentos`.
    const { error: erroLancamentos, data } = await cancelarLancamentosDaVenda(vendaId, motivo, { canceladoPor: canceladaPor, canceladoEm: canceladaEm });
    return { error: null, erroLancamentos, lancamentosCancelados: data };
  };

  // O que a venda tirou do estoque, produto a produto, na unidade do estoque e
  // com o nome: a conta da baixa (estoqueDaVenda), para devolver no
  // cancelamento ou para pedir que confiram. O nome e a unidade vêm do
  // cadastro; quando o produto saiu do cadastro, o nome é o da própria venda
  // (a linha do item, ou o produto do combo e a escolha) e a quantidade é a
  // vendida, em unidades.
  //
  // Venda relida do banco (a carga ou o tempo real, buscarVendaCompleta) é
  // quase sempre a que está aqui: o tempo real avisa também o aparelho que
  // gravou a venda, e o tratador troca a cópia local pela relida segundos
  // depois de gravar. Desde a 20270206 (TD038, rodada 206) o item guarda a
  // composição do combo, e a relida volta com os outros produtos do combo e as
  // escolhas: a devolução e a lista a conferir pegam todos. Venda gravada antes
  // da 20270206, ou lida de um banco que ainda não a tem, continua só com o
  // produto de cada linha, e aí volta só o principal; não há de onde recuperar
  // a composição dela. Produto com quantidade zero (fator de conversão muito
  // pequeno) não tem nada a voltar e fica de fora. Desde a rodada 331 (TD088)
  // a conta inclui os outros produtos do combo sem principal; na venda feita
  // antes dela eles não saíram do estoque, o banco não acha baixa deles, e o
  // cancelamento os lê pela resposta do banco (conferirSoOQueSaiu, ajuste da
  // revisão): não saíram, e não vão para a lista a conferir. Na venda que o
  // banco já tinha cancelado não há resposta dele, e a lista leva todos.
  const estoqueDaVendaComNomes = (alvo) => Object.entries(estoqueDaVenda(alvo.items)).map(([prodId, qtd]) => {
    const produto = (products ?? []).find((p) => String(p.id) === String(prodId));
    return {
      produto_id: prodId,
      nome: produto?.name ?? nomeDoProdutoNaVenda(alvo.items, prodId),
      quantidade: produto ? consumoParaEstoque(qtd, produto) : qtd,
      unidade: produto ? labelEstoque(produto) : "un",
    };
  }).filter((linha) => Number(linha.quantidade) > 0);

  // A venda que já estava cancelada: o banco recusou com GMC01, ou o tempo real
  // já a marcou como cancelada aqui. Os dois caminhos têm a mesma resposta. Ela
  // passa a constar como cancelada (o tempo real traz o motivo e quem
  // cancelou). O estoque NÃO volta sozinho: se quem cancelou de fato já
  // devolveu, devolver de novo dobraria a entrada na corrida entre aparelhos.
  // Vira a lista de produtos a conferir, com a quantidade, porque depois do
  // "Entendi" a venda some das telas. A nota é consultada porque a resposta
  // perdida também deixou sem o aviso dela. Não emite de novo o evento do
  // cancelamento: a tentativa fica na atividade com uma ação própria. O texto
  // dela é neutro, porque no caso mais comum (a resposta se perdeu) quem
  // tentou de novo é quem cancelou; quem cancelou fica em vendas.cancelada_por.
  const respostaDaVendaJaCancelada = async (alvo, motivo) => {
    const vendaId = alvo.id;
    setSalesLocal(prev => prev.map(s => (s && s.id === vendaId && !s.cancelada ? { ...s, cancelada: true } : s)));
    const quem = currentUser?.name || currentUser?.username || "alguém";
    // A lista vai também para a atividade, na frase, que é o que a aba Logs
    // mostra: depois do "Entendi" ela some da janela, e o gerente que for
    // conferir acha ali quanto dar de entrada.
    const estoqueAConferir = estoqueDaVendaComNomes(alvo);
    const lista = listaDoEstoque(estoqueAConferir);
    registrarAtividade(currentUser?.username, "venda:cancelar:ja_cancelada", {
      msg: `A venda ${alvo.comanda ?? vendaId} já constava como cancelada quando ${quem} tentou cancelar${lista ? `. Conferir no estoque: ${lista}` : ""}`,
      name: currentUser?.name, role: currentUser?.role, venda_id: vendaId, motivo, itens: estoqueAConferir,
    });
    const notaAutorizada = await vendaTemNotaAutorizada(vendaId);
    return {
      error: { code: CODIGO_VENDA_JA_CANCELADA, message: VENDA_JA_CANCELADA },
      notaAutorizada,
      pendencias: { financeiroNaoCancelado: false, estoqueNaoDevolvido: [], estoqueAConferir },
    };
  };

  // Leva 15.3 — cancela uma venda já fechada (comanda fechada).
  //
  // Cancelar é MARCAR, nunca apagar (TD009 etapa 3 + migração 20261217).
  // Antes esta função apagava venda_pagamentos, venda_itens, vendas e o
  // lançamento financeiro: o blob em `sales` guardava a auditoria, e apagar
  // as linhas tirava a venda dos relatórios sem precisar de migration. Sem
  // o blob, apagar apagaria a venda cancelada do banco inteiro.
  //
  // Hoje as quatro colunas de `vendas` (20260920) guardam o estado, e itens
  // e pagamentos ficam de pé como trilha. O LANÇAMENTO também deixou de ser
  // apagado (20261217): um fiado desfeito precisa continuar aparecendo no
  // Financeiro como desfeito, senão o histórico do cliente fica com um
  // buraco sem nome. Uma venda que existiu e foi cancelada é informação,
  // quanto, de quem, por quem e por quê, não sujeira a limpar.
  //
  // O banco passou a recusar DELETE nessas tabelas (policy RESTRICTIVE), de
  // modo que voltar ao caminho antigo não passa nem por engano.
  //
  // TD035 (rodada 205): a senha de gerente ou admin vem junto e é conferida no
  // banco, na mesma função que marca a venda e cancela os lançamentos dela
  // (cancelar_venda_fechada, 20270203). Antes a tela conferia a senha e o app
  // marcava a venda direto na tabela, o que o caixa fazia pela API sem senha.
  // Recusa da senha volta com `code` "senha_incorreta" ou
  // "senha_nao_verificada", que a janela mostra no campo da senha.
  const cancelarVendaFechada = async (vendaId, motivo, senha) => {
    const alvo = sales.find(s => s && s.id === vendaId);
    if (!alvo) return { error: { code: "venda_nao_encontrada", message: "Venda não encontrada." } };
    // A venda que o tempo real já marcou como cancelada aqui (a resposta se
    // perdeu e a janela ficou aberta, ou outro aparelho cancelou) tem a mesma
    // resposta do GMC01 do banco, sem chamar o banco de novo.
    if (alvo.cancelada) return respostaDaVendaJaCancelada(alvo, motivo);

    const canceladaPor = currentUser?.name ?? currentUser?.username ?? null;
    const canceladaEm = new Date().toISOString();
    const cancelada = {
      ...alvo,
      cancelada: true,
      motivoCancelamento: motivo,
      canceladaPor,
      canceladaEm,
    };

    const resultado = await cancelarPelaFuncaoDoBanco(vendaId, { motivo, senha, canceladaPor, canceladaEm });
    // O banco já tinha cancelado a venda e os lançamentos dela (GMC01).
    if (resultado.jaCanceladaNoBanco) return respostaDaVendaJaCancelada(alvo, motivo);
    if (resultado.error) return { error: resultado.error };
    const { erroLancamentos: eLanc, lancamentosCancelados, autorizadoPor = null } = resultado;

    // O lançamento vira cancelado em vez de sumir: a conta a receber de um
    // fiado desfeito precisa continuar aparecendo no Financeiro como desfeita.
    // Recusa do banco e zero lançamentos cancelados continuam virando o aviso
    // da janela (rodada 189). Zero só conta como pendência quando a venda
    // cobrou algo, que é quando a cobrança gera lançamento
    // (useFinalizarPagamento): o lançamento ainda na fila sem internet, por
    // exemplo.
    const cobrouAlgo = normalizarPagamentos(alvo).some((p) => p?.metodo && Number(p?.valor) > 0);
    const nenhumLancamentoCancelado = !eLanc && lancamentosCancelados === 0 && cobrouAlgo;
    // Sem isto, um fiado desfeito continuava como conta a receber no
    // Financeiro e só o console sabia. Vira pendência que a janela mostra.
    const financeiroNaoCancelado = !!eLanc || nenhumLancamentoCancelado;
    if (eLanc) reportarFalha(eLanc, { acao: "cancelarLancamentosDaVenda", venda_id: vendaId });
    if (nenhumLancamentoCancelado) {
      reportarInconsistencia("write afetou 0 linhas", { acao: "cancelarLancamentosDaVenda", tabela: "lancamentos", venda_id: vendaId });
    }

    setSalesLocal(prev => prev.map(s => (s && s.id === vendaId ? cancelada : s)));

    // R-07: o que a venda tirou do estoque volta. Rodada 295 (defeito g2 do QA,
    // migration 20270412): quem devolve é o banco, na mesma transação do
    // cancelamento, e só o que cada baixa da venda de fato tirou do saldo. A
    // venda feita com o saldo zero não tirou nada, e não volta nada; antes o
    // app dava entrada da quantidade vendida e criava estoque sem origem. Uma
    // vez só: cancelar de novo é recusado pelo banco (GMC01). O app não dá
    // entrada em caminho nenhum. Sem a resposta do banco sobre o estoque (sem a
    // 20270412, o caminho de antes da 20270203, ou a devolução que falhou lá),
    // nada volta sozinho, e a janela pede para conferir os produtos da venda
    // (a conta é a da baixa, estoqueDaVendaComNomes). Subproduto de combo não
    // volta (não há entrada de subproduto no banco). Ajuste da revisão da
    // rodada 331: o produto da conta que o banco não achou baixa e que de fato
    // não saiu (a venda tem outras baixas pela chave dela, ou ele só vem dos
    // outros produtos do combo sem principal) não vai para conferir.
    const devolucao = conferirSoOQueSaiu(
      lerDevolucaoDaVenda(resultado.estoqueDoBanco, estoqueDaVendaComNomes(alvo)),
      resultado.estoqueDoBanco,
      alvo.items,
    );
    // Ajuste 1 da revisão da rodada 295: a devolução que falhou no banco deixa
    // a venda cancelada e manda conferir, e a equipe fica sabendo. Uma falha de
    // sempre (outra rodada mudando o formato da composição, por exemplo) faria
    // todo cancelamento pedir conferência sem ninguém ver. O banco manda só o
    // código do erro (SQLSTATE), nunca a mensagem.
    if (resultado.estoqueDoBanco?.falhou) {
      const codigo = resultado.estoqueDoBanco.codigo;
      reportarInconsistencia("devolução do estoque falhou no banco", {
        acao: "cancelarVendaFechada", tabela: "estoque", venda_id: vendaId,
        codigo: typeof codigo === "string" ? codigo.slice(0, 5) : null,
      });
    }
    // O saldo que o banco confirmou aparece na hora, sem esperar o tempo real,
    // se ainda é este o estabelecimento da aba.
    if (devolucao.saldos.length && aindaNesteEstabelecimento()) aplicarSaldosDoBanco?.(devolucao.saldos);
    // A aba Logs mostra só a frase: o que voltou, o que não tinha saído e o
    // que conferir vão nela.
    const fraseDoEstoque = fraseDaDevolucao(devolucao);
    if (fraseDoEstoque) {
      registrarAtividade(currentUser?.username, "venda:cancelar:estoque", {
        msg: `Venda ${alvo.comanda ?? vendaId} cancelada. ${fraseDoEstoque}`,
        name: currentUser?.name, role: currentUser?.role, venda_id: vendaId,
        devolvido: devolucao.devolvido, nao_saiu: devolucao.naoSaiu, ja_devolvido: devolucao.jaDevolvido, a_conferir: devolucao.aConferir,
      });
    }
    const notaAutorizada = await vendaTemNotaAutorizada(vendaId);

    registrarAtividade(currentUser?.username, "venda:cancelar", {
      msg: `Venda cancelada · ${alvo.comanda ?? vendaId} · ${formatarReais(Number(alvo.total ?? 0))} · motivo: ${motivo}${autorizadoPor ? ` · autorizado por ${autorizadoPor}` : ""}`,
      name: currentUser?.name, role: currentUser?.role, venda_id: vendaId, motivo, autorizadoPor,
    });
    registrarEvento("venda.cancelada", "pdv", {
      venda_id: vendaId, total: alvo.total ?? null, motivo,
    }, currentUser?.username);
    // O que ficou pendente volta para a tela, que avisa em vez de fechar
    // como sucesso total (varredura de 2026-12-16, item 4). O formato é o de
    // sempre: `estoqueNaoDevolvido` fica vazio (o app não dá mais entrada que
    // possa falhar), e `estoqueAConferir` só entra quando há o que conferir.
    const pendencias = { financeiroNaoCancelado, estoqueNaoDevolvido: [] };
    if (devolucao.aConferir.length) pendencias.estoqueAConferir = devolucao.aConferir;
    return { error: null, notaAutorizada, autorizadoPor, pendencias };
  };

  // ── Actions: Fechamentos ──────────────────────────────────────
  const addFechamento = async (f) => {
    // Só no banco sem a fechar_caixa, depois de ela responder que não existe.
    if (!aindaComQuemPediu()) return { error: sessaoMudou("O fechamento não foi registrado") };
    setFechamentosLocal(prev => [f, ...prev]);
    const { error } = await gravarFechamento(f);
    if (error) {
      console.error("addFechamento error:", error);
      reportarFalha(error, { acao: "addFechamento", tabela: "fechamentos" });
      setFechamentosLocal(prev => prev.filter(x => x.id !== f.id));
      return { error };
    }
    registrarEvento("caixa.fechado", "caixa", {
      total_vendas: f?.totalVendas ?? null,
      total_conferido: f?.totalConferido ?? null,
    }, currentUser?.username);
    return { error: null };
  };

  // ── Estado do caixa entre aparelhos (rodada 1.3 da revisão, D-12) ──
  // Caixa aberto, fundo e início da sessão eram lidos só na abertura do app,
  // e o fechamento feito em outro aparelho não chegava. Relê ao voltar para o
  // app e antes de movimentar dinheiro. Leitura com erro não mexe em nada.
  const sincronizarCaixa = async () => {
    try {
      const { data, error } = await lerEstadoDoCaixa();
      if (error) return {};
      const estado = estadoDoCaixaDaConfig(data);
      if (estado.caixaAberto !== undefined) setCaixaAbertoLocal(estado.caixaAberto);
      if (estado.fundoAtual !== undefined) setFundoAtualLocal(estado.fundoAtual);
      if (estado.sessaoAbertaEm !== undefined) setSessaoAbertaEmLocal(estado.sessaoAbertaEm);
      return estado;
    } catch {
      return {};
    }
  };

  useEffect(() => {
    if (!currentUser) return undefined;
    return aoVoltarParaOApp(sincronizarCaixa);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id]);

  // ── Actions: Movimentos de caixa (F005) ───────────────────────
  // Sangria (dinheiro sai) e suprimento (troco entra). Sem otimismo: só
  // entra no estado local depois que o banco confirmou — um movimento que
  // "existe" só na tela mudaria o valor esperado do fechamento sem lastro.
  //
  // TD036, segunda parte (rodada 208): quem registra é a função do banco
  // registrar_movimento_caixa (20270210). Ela confere cargo, caixa aberto,
  // limite e, acima do limite, a senha do gerente ou admin, grava o autor pelo
  // login e quem autorizou pelo dono da senha, e devolve a linha gravada, que
  // vai para a lista e para o comprovante. `senha` vem da janela de Movimentar
  // dinheiro. `autorizadoPor` continua aceito porque o pagamento de entregador
  // do delivery o manda (gerência, sem senha); o banco ignora e grava o nome do
  // login, e ele só vale no caminho de antes, com o banco ainda sem a função.
  // Sem internet não registra nem guarda na fila: a janela diz que precisa de
  // conexão.

  // A linha que o banco gravou entra na lista, e a atividade registra o que
  // ficou gravado (quem autorizou inclusive).
  const aplicarMovimento = (movimento, tipo) => {
    setMovimentosCaixaLocal(prev => [movimento, ...prev]);
    registrarEvento(tipo === "sangria" ? "caixa.sangria" : "caixa.suprimento", "caixa", {
      valor: movimento.valor,
      autorizado: !!movimento.autorizado_por,
    }, currentUser?.username);
    registrarAtividade(currentUser?.username, `caixa:${tipo}`, {
      msg: `${tipo === "sangria" ? "Sangria" : "Suprimento"} de ${formatarReais(Number(movimento.valor))} · ${movimento.motivo}`,
      name: currentUser?.name,
      role: currentUser?.role,
      autorizado_por: movimento.autorizado_por,
    });
    return { error: null, movimento };
  };

  // A recusa do banco como a janela mostra; o que não é recusa conhecida vira
  // o recado genérico e fica registrado como falha. Sem internet não é falha
  // do sistema.
  const falhaNoMovimento = (error, tipo) => {
    const recusa = recusaDoMovimento(error);
    // Fechado em outro aparelho: a tela passa a mostrar o caixa fechado.
    if (recusa?.code === "caixa_fechado") setCaixaAbertoLocal(false);
    if (recusa) return recusa;
    reportarFalha(error, { acao: "registrarMovimentoCaixa", tabela: "caixa_movimentos", tipo });
    return { code: "falha", message: MOVIMENTO_NAO_REGISTRADO };
  };

  // O caminho de antes da 20270210, enquanto o banco não tem a função: a
  // senha conferida à parte e o INSERT direto. A janela não tem mais a lista
  // de gerentes, e a verificar_senha_admin diz só se a senha é de algum
  // gerente ou admin; "autorizado por" fica com AUTORIZADO_PELA_SENHA_SEM_NOME,
  // que é verdade, em vez de um nome que pode não ser o dono da senha. Sem
  // senha (o pagamento de entregador), grava o que o chamador mandou, como
  // antes.
  const registrarSemAFuncao = async ({ tipo, valor, motivo, senha }, { autorizadoPor }) => {
    let autorizado = autorizadoPor ? sanitizeInput(String(autorizadoPor)) : null;
    if (senha) {
      const { ok, erro } = await verificarSenhaAdmin(senha);
      if (!ok) {
        return { error: erro
          ? { code: "senha_nao_verificada", message: erro }
          : { code: "senha_incorreta", message: SENHA_RECUSADA_NA_RETIRADA } };
      }
      autorizado = AUTORIZADO_PELA_SENHA_SEM_NOME;
    }
    if (!aindaComQuemPediu()) return { error: SESSAO_MUDOU };
    const { data, error } = await registrarMovimento({
      tipo,
      valor,
      motivo,
      autor: currentUser?.username ?? "",
      autorizado_por: autorizado,
      sessao_aberta_em: sessaoAbertaEm ?? null,
    });
    if (error) return { error: falhaNoMovimento(error, tipo) };
    return aplicarMovimento(data, tipo);
  };

  const registrarMovimentoCaixa = async ({ tipo, valor, motivo, senha, autorizadoPor, disponivel } = {}) => {
    // O botão só aparece com o caixa aberto, mas outro dispositivo pode ter
    // fechado o caixa com este modal já na tela: o movimento entraria numa
    // sessão que o fechamento não vai mais somar. Rodada 1.3 da revisão
    // (D-12): confere no banco, porque o estado da tela pode estar velho. A
    // função do banco confere de novo, no mesmo passo da gravação.
    const doBanco = await sincronizarCaixa();
    if (!aindaComQuemPediu()) return { error: SESSAO_MUDOU };
    if (doBanco.caixaAberto === false || (doBanco.caixaAberto === undefined && !caixaAberto)) {
      return { error: { code: "caixa_fechado", message: CAIXA_FECHADO } };
    }

    const { ok, erro } = validarMovimento({ tipo, valor, motivo, disponivel });
    if (!ok) return { error: { message: erro } };

    const dados = {
      tipo,
      // O mesmo parser da validação: `validarMovimento` aceita "50,00" via
      // `lerValor`, e o que vai ao banco é o valor arredondado que o usuário
      // confirmou na tela.
      valor: lerValor(valor),
      // O corte de sempre (60 letras), que é também o teto do banco: o motivo
      // longo do pagamento de entregador continua cabendo.
      motivo: sanitizeInput(String(motivo).trim(), MOTIVO_MAX),
      senha: senha ? String(senha) : null,
    };

    const { data, error } = await registrarMovimentoNoBanco(dados);
    if (funcaoAindaNaoExiste(error)) return registrarSemAFuncao(dados, { autorizadoPor });
    if (error) return { error: falhaNoMovimento(error, tipo) };
    // A senha errada volta sem erro, para a tentativa contada no banco valer.
    if (data?.recusa === "senha_incorreta") {
      return { error: { code: "senha_incorreta", message: SENHA_RECUSADA_NA_RETIRADA } };
    }
    // Sem senha, e o banco achou que precisa: o limite mudou em outro
    // aparelho, ou, desde o TD047 (20270214), as retiradas sem senha deste
    // caixa aberto somam mais do que a janela sabia (outro aparelho retirou).
    // A janela abre o campo da senha com o limite e o já retirado do banco.
    // Desde o ajuste 1 da revisão, 'limite' é o que ainda cabe sem senha (para
    // a janela de antes abrir o campo da senha) e o limite inteiro vem em
    // 'limite_total'. O banco ainda na 20270210 manda só 'limite', o inteiro,
    // e não manda o já retirado: o app não inventa.
    if (data?.recusa === "senha_necessaria") {
      const limite = Number(data.limite_total ?? data.limite);
      const jaRetirado = Number(data.ja_retirado);
      const doBanco = data.ja_retirado != null && Number.isFinite(jaRetirado) ? { jaRetirado } : {};
      return { error: { code: "senha_necessaria", message: senhaNecessaria(limite, doBanco.jaRetirado) }, limite, ...doBanco };
    }
    if (data?.registrado !== true || !data.movimento) {
      reportarInconsistencia("movimento de caixa sem resposta do banco", { acao: "registrarMovimentoCaixa", tabela: "caixa_movimentos", tipo });
      return { error: { code: "resposta_inesperada", message: MOVIMENTO_SEM_CONFIRMACAO } };
    }
    return aplicarMovimento(data.movimento, tipo);
  };

  // ── Actions: Caixa em config (fundo, abertura, sessão) ─────────
  const gravarConfig = (chave, valor, desfazer) =>
    gravarNoBanco(chave, valor, desfazer, { reportar: reportarFalha, continuar: aindaComQuemPediu });

  const setFundoAtual = async (val) => {
    const anterior = fundoAtual;
    setFundoAtualLocal(val);
    return gravarConfig("fundo_atual", val, () => setFundoAtualLocal(anterior));
  };

  const setCaixaAberto = async (val) => {
    const anterior = caixaAberto;
    setCaixaAbertoLocal(val);
    const res = await gravarConfig("caixa_aberto", val, () => setCaixaAbertoLocal(anterior));
    if (!res.error && val) registrarEvento("caixa.aberto", "caixa", {}, currentUser?.username);
    return res;
  };

  const setSessaoAbertaEm = async (val) => {
    const anterior = sessaoAbertaEm;
    setSessaoAbertaEmLocal(val);
    return gravarConfig("sessao_aberta_em", val, () => setSessaoAbertaEmLocal(anterior));
  };

  // ── Actions: Abrir e fechar o caixa pelo banco (TD046, rodada 213) ──
  // Quem abre e fecha são as funções abrir_caixa e fechar_caixa (migration
  // 20270215): conferem cargo, cadastro e mensalidade, gravam tudo numa
  // transação só (a sessão com a hora do servidor) e recusam o caixa já
  // aberto ou já fechado. Sem otimismo: a tela só muda com o que o banco
  // gravou. Com o banco ainda sem as funções (PGRST202/42883), o caminho de
  // antes, que grava a config e o fechamento direto. Sem internet não abre,
  // não fecha nem guarda na fila: a tela diz que precisa de conexão.

  // A recusa do banco como a tela mostra; o que não é recusa conhecida vira o
  // recado de sempre e fica registrado como falha.
  const falhaNoCaixa = (error, acao, recado) => {
    const recusa = recusaDoCaixa(error);
    if (recusa) return recusa;
    reportarFalha(error, { acao, tabela: acao === "abrirCaixa" ? "config" : "fechamentos" });
    return { code: "falha", message: recado };
  };

  // O caminho de antes da 20270215: as três chaves gravadas direto, com a
  // hora do aparelho, como o botão Abrir caixa fazia.
  const abrirSemAFuncao = async (fundo) => {
    const agora = new Date().toISOString();
    const resultados = await Promise.all([
      setFundoAtual(fundo),
      setSessaoAbertaEm(agora),
      setCaixaAberto(true),
    ]);
    if (resultados.some(r => r?.error)) return { error: { code: "falha", message: ABERTURA_NAO_REGISTRADA } };
    return { error: null };
  };

  const abrirCaixa = async (fundo) => {
    const { data, error } = await abrirCaixaNoBanco(fundo);
    if (funcaoAindaNaoExiste(error)) return abrirSemAFuncao(fundo);
    if (error) {
      const recusa = falhaNoCaixa(error, "abrirCaixa", ABERTURA_NAO_REGISTRADA);
      // Aberto em outro aparelho: a tela passa a mostrar o caixa do banco.
      if (recusa.code === "caixa_ja_aberto") await sincronizarCaixa();
      return { error: recusa };
    }
    if (data?.aberto !== true) {
      reportarInconsistencia("abertura do caixa sem resposta do banco", { acao: "abrirCaixa", tabela: "config" });
      await sincronizarCaixa();
      return { error: { code: "resposta_inesperada", message: ABERTURA_SEM_CONFIRMACAO } };
    }
    setFundoAtualLocal(Number(data.fundo) || 0);
    setSessaoAbertaEmLocal(data.sessao_aberta_em ?? null);
    setCaixaAbertoLocal(true);
    fechamentoSemResposta.current = false;
    registrarEvento("caixa.aberto", "caixa", {}, currentUser?.username);
    return { error: null };
  };

  // O caminho de antes da 20270215: o fechamento e depois o caixa fechado,
  // em duas gravações. `statusNaoMudou` é o fechamento gravado com o caixa
  // ainda aberto, que a tela avisa.
  const fecharSemAFuncao = async (fechamento) => {
    const { error } = await addFechamento(fechamento);
    if (error) return { error: { code: "falha", message: FECHAMENTO_NAO_REGISTRADO } };
    const fechou = await setCaixaAberto(false);
    return { error: null, fechamento, statusNaoMudou: !!fechou?.error };
  };

  // Ajuste A-01 da revisão de segurança: a última tentativa de fechar deste
  // aparelho ficou sem resposta (o prazo de 20 s, ou a função respondeu sem
  // confirmar). Ela pode ter fechado o caixa: se a próxima encontrar o caixa já
  // fechado, a frase não nega o registro. Vale até um fechamento confirmado ou
  // a próxima abertura deste aparelho.
  const fechamentoSemResposta = useRef(false);

  // A lista do Relatório, aba Fechamentos, como o banco tem agora: o fechamento
  // que outro aparelho gravou, ou o desta tentativa que ficou sem resposta. Se
  // a releitura falhar, a lista fica como estava (a carga seguinte traz).
  const relerFechamentos = async () => {
    const { data, error } = await listarFechamentos();
    if (error || !Array.isArray(data)) return;
    setFechamentosLocal(data.map(r => r.data));
  };

  const fecharCaixa = async (contagem) => {
    // Os mesmos campos que o fechamento sempre gravou. Quem fechou e a hora,
    // o banco troca pelos dele (o login e o relógio do servidor).
    const fechamento = {
      id: Date.now(),
      at: new Date().toISOString(),
      user: currentUser?.name,
      role: currentUser?.role,
      fundo: fundoAtual,
      ...contagem,
    };
    const { data, error } = await fecharCaixaNoBanco(fechamento);
    if (funcaoAindaNaoExiste(error)) return fecharSemAFuncao(fechamento);
    if (error) {
      const recusa = falhaNoCaixa(error, "fecharCaixa", FECHAMENTO_NAO_REGISTRADO);
      if (recusa.code === "sem_conexao") fechamentoSemResposta.current = true;
      if (recusa.code === "caixa_ja_fechado") {
        // Fechado em outro aparelho, ou por esta mesma tentativa que ficou sem
        // resposta: a tela passa a mostrar o caixa fechado e a lista do banco.
        setCaixaAbertoLocal(false);
        await relerFechamentos();
        if (fechamentoSemResposta.current) {
          fechamentoSemResposta.current = false;
          return { error: { code: recusa.code, message: CAIXA_JA_FECHADO_TENTATIVA_ANTERIOR } };
        }
      }
      return { error: recusa };
    }
    const gravado = data?.fechado === true ? data.fechamento?.data : null;
    if (!gravado) {
      reportarInconsistencia("fechamento do caixa sem resposta do banco", { acao: "fecharCaixa", tabela: "fechamentos" });
      fechamentoSemResposta.current = true;
      return { error: { code: "resposta_inesperada", message: FECHAMENTO_SEM_CONFIRMACAO } };
    }
    fechamentoSemResposta.current = false;
    setFechamentosLocal(prev => [gravado, ...prev]);
    setCaixaAbertoLocal(false);
    registrarEvento("caixa.fechado", "caixa", {
      total_vendas: gravado.totalVendas ?? null,
      total_conferido: gravado.totalConferido ?? null,
    }, currentUser?.username);
    return { error: null, fechamento: gravado };
  };

  // ── Realtime: vendas fechadas (saldo do dia entre dispositivos) ──
  // Leva 15.4: sem isso, cada caixa só enxergava as próprias vendas e o
  // Saldo do Dia e o fechamento divergiam entre dispositivos (bug A4/TD010).
  // Rodada 0.3 da revisão: escuta `vendas`, onde a venda é gravada de verdade
  // (antes escutava `sales`, que não recebe mais escrita, e o fechamento num
  // aparelho não via a venda feita no outro). O aviso traz só o cabeçalho,
  // então a venda inteira (itens e pagamentos) é buscada e entra no lugar.
  useEffect(() => {
    let ativo = true;
    const desligar = assinarVendas((payload) => {
      if (payload.eventType === "DELETE") {
        const id = payload.old?.id;
        if (id) setSalesLocal(prev => prev.filter(s => !s || s.id !== id));
        return;
      }
      const id = payload.new?.id;
      if (!id) return;
      buscarVendaCompleta(id).then(({ data: venda }) => {
        if (!ativo || !venda) return;
        setSalesLocal(prev => (prev.some(s => s && s.id === id)
          ? prev.map(s => (s && s.id === id ? venda : s))
          : [venda, ...prev]));
      });
    });
    return () => { ativo = false; desligar?.(); };
  }, []);


  // ── Carga (só o AppProvider chama) ──────────────────────────────
  const valorCarga = useMemo(() => ({
    definirVendas: setSalesLocal,
    definirFaltamVendas: setFaltamVendas,
    definirFechamentos: setFechamentosLocal,
    definirMovimentos: setMovimentosCaixaLocal,
    definirFundo: setFundoAtualLocal,
    definirCaixaAberto: setCaixaAbertoLocal,
    definirSessaoAbertaEm: setSessaoAbertaEmLocal,
  }), []);

  // ── Valor memorizado (ver as tarefas 2.2 e 2.7) ─────────────────
  // Vendas, fechamentos, fundo, abertura do caixa e sangrias/suprimentos.
  const addSaleEstavel                 = useFuncaoEstavel(addSale);
  const cancelarVendaFechadaEstavel    = useFuncaoEstavel(cancelarVendaFechada);
  const addFechamentoEstavel           = useFuncaoEstavel(addFechamento);
  const registrarMovimentoCaixaEstavel = useFuncaoEstavel(registrarMovimentoCaixa);
  const setFundoAtualEstavel           = useFuncaoEstavel(setFundoAtual);
  const setCaixaAbertoEstavel          = useFuncaoEstavel(setCaixaAberto);
  const setSessaoAbertaEmEstavel       = useFuncaoEstavel(setSessaoAbertaEm);
  const conferirCaixaAbertoEstavel     = useFuncaoEstavel(sincronizarCaixa);
  const abrirCaixaEstavel              = useFuncaoEstavel(abrirCaixa);
  const fecharCaixaEstavel             = useFuncaoEstavel(fecharCaixa);
  const valorCaixa = useMemo(() => ({
    sales, faltamVendas, fechamentos, fundoAtual, caixaAberto, sessaoAbertaEm, movimentosCaixa,
    addSale: addSaleEstavel, cancelarVendaFechada: cancelarVendaFechadaEstavel,
    // TD046: abrir e fechar o caixa pelo banco. As quatro escritas diretas
    // abaixo ficam para o caminho de antes da 20270215 (e para os testes da
    // cópia offline); tela nenhuma as chama.
    abrirCaixa: abrirCaixaEstavel, fecharCaixa: fecharCaixaEstavel,
    addFechamento: addFechamentoEstavel, registrarMovimentoCaixa: registrarMovimentoCaixaEstavel,
    setFundoAtual: setFundoAtualEstavel, setCaixaAberto: setCaixaAbertoEstavel,
    setSessaoAbertaEm: setSessaoAbertaEmEstavel,
    // D-12: relê o estado do caixa no banco (antes de fechar uma venda).
    conferirCaixaAberto: conferirCaixaAbertoEstavel,
  }), [sales, faltamVendas, fechamentos, fundoAtual, caixaAberto, sessaoAbertaEm, movimentosCaixa,
    addSaleEstavel, cancelarVendaFechadaEstavel, abrirCaixaEstavel, fecharCaixaEstavel,
    addFechamentoEstavel, registrarMovimentoCaixaEstavel,
    setFundoAtualEstavel, setCaixaAbertoEstavel, setSessaoAbertaEmEstavel, conferirCaixaAbertoEstavel]);

  return (
    <CaixaCargaContext.Provider value={valorCarga}>
      <CaixaContext.Provider value={valorCaixa}>
        {children}
      </CaixaContext.Provider>
    </CaixaCargaContext.Provider>
  );
}
