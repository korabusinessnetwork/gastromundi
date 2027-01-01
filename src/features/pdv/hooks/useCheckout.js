import { useState, useEffect, useRef } from "react";
import { useResponsive } from "@/utils/hooks";
import { getSizes } from "@/constants/sizes";
import { LuWallet } from "react-icons/lu";
import { useSessao, useOffline, useConfig } from "@/context/AppContext";
import { verificarSenhaAdmin } from "@/features/sessao/dados/adminAuth";
import { buscarClientePorId } from "@/features/clientes/dados/clientes";
import { emissaoFiscalLigada } from "@/features/fiscal/dados/fiscal";
import { recusaPorClienteExcluido, mensagemDoClienteExcluido, CLIENTE_EXCLUIDO_SAIU_DA_VENDA } from "@/features/clientes/regras/clienteComFiado";
import { ajusteExigeSenha, round2, validarAjuste } from "@/features/caixa/regras/vendas";
import { autorizarDescontoNoBanco } from "@/features/caixa/dados/vendas";
import { funcaoAindaNaoExiste } from "@/features/caixa/dados/caixa";
import { recusaDoDesconto, falhaAoConfirmarVenda } from "@/features/caixa/regras/descontoNoBanco";
import { montarComprovantePagamento, buscarConfigImpressao } from "@/features/impressao/dados/impressao";
import { imprimirDocumento } from "@/features/impressao/regras/drivers";
// TD015: no split, cada entrada de pagamento é adicionada e removida do meio da
// lista, e cada uma carrega estado próprio de tela (o método selecionado, o campo de
// valor com foco). A chave não pode ser a posição. O `uid` vive só no state daqui:
// `buildPayloadPagamentos` e `buildPrintPagamentos` montam campo a campo, então ele
// não chega à venda nem ao cupom.
import { novoUid } from "@/lib/uidLista";
import { METODOS_PADRAO, metodoBloqueadoSemRede, linhaDePagamento } from "@/features/pdv/regras/pagamento";
import { mensagemDeFalha } from "@/features/pdv/regras/mensagemDeFalha";
import { percentualTaxaValido } from "@/features/pdv/regras/modoPdv";
import { METODOS_CATALOG } from "@/constants/metodosPagamento";
import { useEstadoAjusteCheckout } from "./useEstadoAjusteCheckout";
import { useEstadoRemocaoCheckout } from "./useEstadoRemocaoCheckout";
import { itensDoPapel, itensDoResumo, mesmoNoResumo } from "@/features/comandas/regras/itensDaConta";
import { contarUnidades, porQueNaoSoma, totalItensAtivos } from "@/features/comandas/regras/comandaItens";
import { RECUSAS_DA_SENHA } from "@/features/comandas/regras/cancelamentoNaComanda";

// Estado e ações da finalização da comanda: pagamentos, divisão, taxa de serviço,
// desconto e acréscimo, cliente, CPF na nota e remoção de item.
export function useCheckout({ comanda, items, onConfirm, onBack, onConcluir, onRemoverItem }) {
  const { width } = useResponsive();
  const sz = getSizes(width);
  const { currentUser, addonHabilitado, tenant } = useSessao();
  const { redeOnline } = useOffline();
  const { meiosPagamento, metodosCustom, taxaServico, metodosTef, percentualTaxa } = useConfig();
  const catalogCompleto = [
    ...METODOS_CATALOG,
    ...(metodosCustom ?? []).map(m => ({ ...m, Icon: LuWallet })),
  ];
  const ativos = meiosPagamento?.length ? meiosPagamento : METODOS_PADRAO;
  const METODOS = ativos.map(id => catalogCompleto.find(m => m.id === id)).filter(Boolean);

  const [pagamentos,    setPagamentos]    = useState([{ metodo: null, valor: 0, recebido: 0, uid: novoUid() }]);
  const [showDivisor,   setShowDivisor]   = useState(false);
  const [nPessoas,      setNPessoas]      = useState(2);
  const [confirmando,   setConfirmando]   = useState(false);
  const [erroConfirmar, setErroConfirmar] = useState("");
  const [aplicarTaxa,   setAplicarTaxa]   = useState(!!taxaServico);
  // Venda confirmada: o checkout vira a tela de sucesso, com imprimir
  // comprovante, e só sai no Concluir (o mesmo que o Palm faz).
  const [vendaConcluida,  setVendaConcluida]  = useState(null);
  // TD036, quarta parte (rodada 210): o id da venda nasce aqui, uma vez por
  // fechamento. A autorização do desconto fica registrada no banco com ele, e
  // a venda vai com o mesmo id, pela internet ou pela fila. Repetir o Receber
  // depois de uma falha manda o mesmo id: o banco devolve "ja_existia" em vez
  // de gravar a venda duas vezes.
  const [vendaId] = useState(() => crypto.randomUUID());
  const [statusImpressao, setStatusImpressao] = useState(null); // null | "imprimindo" | "erro" | "sucesso"
  const [erroImpressao,   setErroImpressao]   = useState("");

  const {
    showAjuste, setShowAjuste, ajusteTipo, setAjusteTipo, ajusteMode, setAjusteMode, ajusteValor,
    setAjusteValor, ajusteAplicado, setAjusteAplicado, ajusteSenha, setAjusteSenha,
    ajusteSenhaErro, setAjusteSenhaErro, ajusteSenhaVis, setAjusteSenhaVis, aplicandoAjuste,
    setAplicandoAjuste,
  } = useEstadoAjusteCheckout();

  // F010 — cliente do fiado (fiado exige cliente identificado)
  const [clienteFiado, setClienteFiado] = useState(null);

  // Cliente vinculado à comanda (botão "Cliente" no PDV): pré-preenche o
  // cliente do checkout — identifica a venda (histórico), pré-satisfaz o
  // fiado e pré-preenche o CPF na nota. Busca o cadastro completo pelo id
  // (pending guarda só id+nome); não sobrescreve uma escolha manual.
  useEffect(() => {
    if (!comanda?.cliente_id) return;
    let ativo = true;
    buscarClientePorId(comanda.cliente_id).then(({ data }) => {
      if (ativo && data) setClienteFiado((prev) => prev ?? data);
    });
    return () => { ativo = false; };
  }, [comanda?.cliente_id]);

  // Etapa "CPF na nota": em toda venda com nota, antes de emitir a NFC-e o
  // operador informa o CPF/CNPJ do cliente ou deixa em branco. Decisão 054:
  // "com nota" é a emissão ligada, não mais o adicional `nfe`.
  const [cpfNotaAberto, setCpfNotaAberto] = useState(false);
  // Enquanto confere se a emissão está ligada, um segundo toque no Receber
  // não abre a pergunta duas vezes nem finaliza por baixo dela.
  const conferindoNotaRef = useRef(false);

  const {
    modoRemocao, setModoRemocao, remocao: escolhida, setRemocao, remSenha, setRemSenha, remSenhaErro,
    setRemSenhaErro, remSenhaVis, setRemSenhaVis, remErro, setRemErro, removendo, setRemovendo,
  } = useEstadoRemocaoCheckout();

  const itensVisiveis = itensDoResumo(items);
  // A conta muda com a janela de remover aberta (rodada 348): os itens de uma transferência que não aconteceu voltam, e o
  // "Remover tudo" de duas valia para três. A quantidade é a da conta de agora. O item não se troca: ele é achado pelo que é,
  // e não pelo lugar. O que saiu da conta fica como estava, e a recusa fecha a janela.
  const naContaAgora = escolhida && itensVisiveis.find((i) => mesmoNoResumo(i, escolhida.item));
  const qtyMax = escolhida ? contarUnidades([naContaAgora ?? escolhida.item]) : 1;
  const remocao = escolhida && { ...escolhida, qtyMax, qtySel: Math.min(escolhida.qtySel, qtyMax) };

  // Todo valor cobrado é arredondado a centavos: taxa de 10% e ajuste
  // percentual geram frações de centavo que estouravam a tolerância do
  // split e chegavam ao pagamento com casas fantasma.
  // Um arredondamento de dinheiro só, o de `vendas`: arredondado de dois
  // jeitos na mesma tela é como nasce a diferença de um centavo no fechamento.

  // Rodada 342, ajuste 3: a soma é a da comanda, e a mesma que a venda grava. Com um item que não dá para
  // ler não há conta: a tela diz qual é, e o Receber fica travado, em vez de cobrar R$ 0,00.
  const contaIlegivel = porQueNaoSoma(items);
  const subtotal      = contaIlegivel ? 0 : totalItensAtivos(items);
  // Percentual do estabelecimento (padrão 10%), não mais cravado no código.
  const valorTaxa     = aplicarTaxa ? round2(subtotal * (percentualTaxaValido(percentualTaxa) / 100)) : 0;
  const baseComTaxa   = round2(subtotal + valorTaxa);

  const calcAjuste = (base, aj) => {
    if (!aj) return 0;
    const v = parseFloat(aj.valor) || 0;
    const val = aj.mode === "percentual" ? base * (v / 100) : v;
    return round2(aj.tipo === "desconto" ? -val : val);
  };
  const valorAjuste   = calcAjuste(baseComTaxa, ajusteAplicado);
  const total         = round2(Math.max(0, baseComTaxa + valorAjuste));

  // Prevenção > mensagem de erro: a validade do ajuste que está sendo digitado
  // governa o botão Aplicar e o Enter, e o motivo aparece na hora. Sem isso,
  // 150 no modo Percentual (o padrão) zerava a conta calado — o `max="100"` do
  // input é só dica de HTML, não impede digitar.
  const ajusteValidacao = validarAjuste({ tipo: ajusteTipo, mode: ajusteMode, valor: ajusteValor }, baseComTaxa);
  const podeAplicarAjuste = ajusteValidacao.valido;
  // Campo vazio não é erro do operador — é o estado inicial. Só reclama de
  // um valor de fato digitado e fora do limite.
  const ajusteErroVisivel = parseFloat(ajusteValor) > 0 ? ajusteValidacao.erro : null;

  // Desconto só sai com senha de gerente/admin — a mesma trava que remover um
  // item já tinha neste checkout. Acréscimo segue livre (aumenta o total).
  const ajusteExigeAutorizacao = ajusteExigeSenha({ tipo: ajusteTipo });
  const podeConfirmarAjuste =
    podeAplicarAjuste && !aplicandoAjuste && (!ajusteExigeAutorizacao || !!ajusteSenha.trim());

  const isSplit = pagamentos.length > 1;

  // Single-mode helpers (pagamentos[0] with total auto-synced)
  const singleMetodo   = pagamentos[0]?.metodo ?? null;
  const singleRecebido = pagamentos[0]?.recebido ?? 0;
  const singleTroco    = singleMetodo === "dinheiro" ? singleRecebido - total : 0;

  // Aggregated sum for split mode
  const somaValores = pagamentos.reduce((s, p) => s + (p.valor || 0), 0);
  const faltaAlocar = total - somaValores;

  const usaFiado = pagamentos.some(p => p.metodo === "fiado");

  // Prevenção > erro: sem internet, métodos que passam pela maquininha
  // (TEF) ficam desabilitados na hora de escolher — em vez de deixar
  // selecionar e falhar na confirmação. Só vale com o add-on TEF ativo.
  const metodoIndisponivelOffline = (id) =>
    metodoBloqueadoSemRede(id, { redeOnline, tefLigado: addonHabilitado?.("tef"), metodosTef });
  const tefOffline = pagamentos.some(p => p.metodo && metodoIndisponivelOffline(p.metodo));

  // Dinheiro com "Recebido" digitado abaixo do que aquele pagamento cobre
  // não pode confirmar — a tela já mostra "Falta: R$ x" e o botão guia.
  // Recebido em branco (0) segue valendo como "valor exato".
  // Vale nos DOIS modos: no split a trava existia desde sempre, mas no
  // pagamento único ela ficava de fora e o caixa conseguia fechar uma conta
  // de R$ 80 com R$ 50 na mão — a venda entrava cheia e o caixa nascia com
  // R$ 30 de furo, sem nada na tela dizendo que faltou. É a mesma regra do
  // PDV mobile (PdvModulo: `!ehDinheiro || recebidoNum >= total`).
  // `!== 0` e não `> 0`: valor negativo também é valor digitado. Com `> 0` um
  // "-50" escapava da trava inteira e liberava a confirmação (o campo já
  // impede digitar negativo, isto aqui é a segunda tranca).
  const dinheiroInsuficiente = isSplit
    ? pagamentos.some(
        p => p.metodo === "dinheiro" && (p.recebido || 0) !== 0 && p.recebido < p.valor - 0.005
      )
    : singleMetodo === "dinheiro" && singleRecebido !== 0 && singleRecebido < total - 0.005;

  // Quanto falta de dinheiro na mão, para o aviso do botão dizer o número em
  // vez de mandar "selecione a forma de pagamento" (que já está selecionada).
  const faltaEmDinheiro = round2(isSplit
    ? pagamentos.reduce((s, p) => s + (
        p.metodo === "dinheiro" && (p.recebido || 0) > 0 && p.recebido < p.valor - 0.005
          ? p.valor - p.recebido : 0
      ), 0)
    : Math.max(0, total - singleRecebido));

  // Tolerância de meio centavo (só ruído de float): com round2 em tudo,
  // 1 centavo não alocado é diferença real e deve bloquear a confirmação.
  // Rodada 1.3 da revisão (R-06): o desconto já aplicado é conferido de novo
  // contra a conta de agora. Desconto fixo de R$ 50 numa conta que caiu para
  // R$ 30 (item removido depois) zerava o total e a venda saía de graça.
  const ajusteAplicadoErro = ajusteAplicado ? validarAjuste(ajusteAplicado, baseComTaxa).erro : null;

  // O campo de dinheiro entrega NaN quando o texto não dá para entender (rodada
  // 330): nenhuma parte nem o recebido ilegível confirma a venda. A frase do
  // porquê está junto do campo; o aviso do botão aponta para ele. O recebido só
  // conta na parte em dinheiro, a única que mostra o campo (ajuste 1 da revisão):
  // a parte que passou para Pix ou cartão não trava com um campo que sumiu.
  // Pela mesma razão, o valor da parte só conta na conta dividida (ajuste 2 da
  // revisão): quando sobra uma parte só, a tela volta ao pagamento único, que
  // não tem campo de valor (lá vale o total), e o valor ilegível que a parte
  // levou não pode travar a venda sem campo à vista.
  const valorIlegivel = pagamentos.some(
    p => (isSplit && Number.isNaN(p.valor)) || (p.metodo === "dinheiro" && Number.isNaN(p.recebido))
  );

  const podeConfirmar = !contaIlegivel && !ajusteAplicadoErro && !valorIlegivel && itensVisiveis.length > 0 && (isSplit
    ? pagamentos.every(p => !!p.metodo) && Math.abs(faltaAlocar) < 0.005
    : !!singleMetodo) && !dinheiroInsuficiente && (!usaFiado || !!clienteFiado) && !tefOffline;

  const updatePagamento = (idx, patch) =>
    setPagamentos(prev => prev.map((p, i) => i === idx ? { ...p, ...patch } : p));

  const removePagamento = (idx) =>
    setPagamentos(prev => prev.filter((_, i) => i !== idx));

  const addPagamento = () => {
    setPagamentos(prev => {
      const soma = prev.reduce((s, p) => s + (p.valor || 0), 0);
      const restante = parseFloat(Math.max(0, total - soma).toFixed(2));
      return [...prev, { metodo: null, valor: restante, recebido: 0, uid: novoUid() }];
    });
  };

  const dividirPagamento = (n) => {
    const totalCents = Math.round(total * 100);
    const base = Math.floor(totalCents / n);
    const resto = totalCents - base * n;
    const valores = Array.from({ length: n }, (_, i) => parseFloat(((i < resto ? base + 1 : base) / 100).toFixed(2)));
    setPagamentos(valores.map(v => ({ metodo: null, valor: v, recebido: 0, uid: novoUid() })));
    setShowDivisor(false);
  };

  const voltarParaUnico = () => {
    setPagamentos(prev => [{ metodo: prev[0]?.metodo ?? null, valor: total, recebido: 0, uid: prev[0]?.uid ?? novoUid() }]);
    setShowDivisor(false);
  };

  const abrirAjuste = () => {
    setAjusteValor(ajusteAplicado?.valor ?? "");
    setAjusteTipo(ajusteAplicado?.tipo ?? "desconto");
    setAjusteMode(ajusteAplicado?.mode ?? "percentual");
    setAjusteSenha("");
    setAjusteSenhaErro("");
    setAjusteSenhaVis(false);
    setShowAjuste(true);
  };

  // A senha não fica guardada em memória depois que o popup fecha.
  const fecharAjuste = () => {
    setShowAjuste(false);
    setAjusteSenha("");
    setAjusteSenhaErro("");
    setAjusteSenhaVis(false);
  };

  // Aplica o desconto/acréscimo. No desconto, a senha é conferida ANTES —
  // se não confere, o popup continua aberto com o motivo e nada é aplicado.
  // TD036, quarta parte (rodada 210): a senha vai para o banco, que registra a
  // autorização ligada ao id desta venda e devolve o dono da senha. Sem a
  // autorização registrada, o banco recusa a venda com desconto.
  const aplicarAjuste = async () => {
    if (!podeConfirmarAjuste) return;
    const ajuste = { tipo: ajusteTipo, mode: ajusteMode, valor: ajusteValor };

    if (!ajusteExigeAutorizacao) {
      setAjusteAplicado(ajuste);
      fecharAjuste();
      return;
    }

    setAplicandoAjuste(true);
    setAjusteSenhaErro("");
    try {
      const resposta = await autorizarDescontoNoBanco(vendaId, {
        modo: ajusteMode,
        valor: Number.parseFloat(ajusteValor),
        base: baseComTaxa,
        senha: ajusteSenha,
      });
      // Banco ainda sem a migration 20270213: a senha é conferida à parte,
      // como antes, e não há dono da senha para mostrar.
      if (funcaoAindaNaoExiste(resposta.error)) {
        const { ok, erro } = await verificarSenhaAdmin(ajusteSenha);
        if (!ok) {
          setAjusteSenhaErro(erro || "Senha incorreta. Apenas admin ou gerente pode dar desconto.");
          return;
        }
        setAjusteAplicado(ajuste);
        fecharAjuste();
        return;
      }
      const recusa = recusaDoDesconto(resposta);
      if (recusa) {
        setAjusteSenhaErro(recusa.message);
        return;
      }
      setAjusteAplicado({ ...ajuste, autorizadoPor: resposta.data?.autorizado_por ?? null });
      fecharAjuste();
    } finally {
      setAplicandoAjuste(false);
    }
  };

  // Leva 15.1 — abre o popup de remoção para um item agrupado da lista
  const abrirRemocao = (item) => {
    setRemocao({ item, qtySel: 1, motivo: "" });
    setRemSenha("");
    setRemSenhaErro("");
    setRemSenhaVis(false);
    setRemErro("");
  };

  // TD036 (rodada 207): a senha vai junto e o banco confere no mesmo passo em
  // que cancela. Recusa da senha fica no campo da senha; sem internet e as
  // outras recusas, na janela; o item que mudou em outro aparelho fecha a
  // janela (a conta é atualizada e o aviso sai pela tela do PDV).
  const confirmarRemocao = async () => {
    if (!remocao || removendo) return;
    if (!remocao.motivo.trim() || !remSenha.trim()) return;
    setRemovendo(true);
    setRemErro("");
    try {
      const { error } = await onRemoverItem(
        remocao.item,
        remocao.qtySel,
        remocao.motivo.trim(),
        remSenha,
      );
      if (error) {
        if (RECUSAS_DA_SENHA.includes(error.code)) { setRemSenhaErro(error.message); return; }
        if (error.code === "item_mudou" || error.code === "comanda_fechada") { setRemocao(null); return; }
        setRemErro(error.code && error.message ? error.message : "Não foi possível remover o item. Tente novamente.");
        return;
      }
      // Removeu tudo que estava na lista? Sai do modo de remoção.
      const removeuTudo = itensVisiveis.length === 1 && remocao.qtySel >= remocao.qtyMax;
      if (removeuTudo) setModoRemocao(false);
      setRemocao(null);
    } finally {
      setRemovendo(false);
    }
  };

  const buildPayloadPagamentos = () => isSplit
    ? pagamentos.map(p => linhaDePagamento(p))
    : [linhaDePagamento({ metodo: singleMetodo, valor: total, recebido: singleRecebido })];

  // Finaliza de fato a venda. `dest` é o destinatário fiscal (CPF/CNPJ na nota)
  // resolvido na etapa "CPF na nota": objeto = documento informado, null = nota
  // anônima. `undefined` (venda sem NFC-e) deixa o hook puxar o documento do
  // cliente vinculado automaticamente, como antes.
  const finalizar = async (dest) => {
    if (confirmando) return;
    setConfirmando(true);
    setErroConfirmar("");
    const payloadPagamentos = buildPayloadPagamentos();
    // Congela a venda ANTES de confirmar: o comprovante pós-venda tem que
    // refletir exatamente o que foi cobrado, mesmo que o carrinho mude depois.
    const vendaCongelada = montarVendaParaImpressao();
    try {
      // clienteId = vínculo persistido da venda (Financeiro/fiado); cliente =
      // o objeto completo, usado só para puxar o CPF/CNPJ do destinatário da
      // NFC-e automaticamente (destDoCliente). Quando não há cliente, ambos
      // ficam nulos e a nota sai anônima, como antes.
      const resultado = await onConfirm({ vendaId, pagamentos: payloadPagamentos, total, taxaServico: aplicarTaxa, valorTaxa, ajuste: ajusteAplicado, valorAjuste, clienteId: clienteFiado?.id ?? null, cliente: clienteFiado ?? null, dest });
      if (resultado?.error && recusaPorClienteExcluido(resultado.error)) {
        // Rodada 313: o cliente foi excluído em outro aparelho com a conta
        // aberta, e o banco recusou a venda (GMK03). Ele sai da venda: no fiado,
        // o seletor pede outro cliente; nas outras formas, o próximo Receber vai
        // sem cliente, com o mesmo id da venda. Ajuste 1 da revisão: a frase do
        // banco ("Escolha outro cliente") fica para o fiado, onde o seletor
        // aparece; sem fiado, a tela diz que o cliente saiu e o que fazer.
        setClienteFiado(null);
        setErroConfirmar(usaFiado ? mensagemDoClienteExcluido(resultado.error) : CLIENTE_EXCLUIDO_SAIU_DA_VENDA);
      } else if (resultado?.error) {
        // O banco recusou o desconto sem autorização ou a conta que não fecha:
        // a frase diz o que fazer (rodada 210).
        setErroConfirmar(falhaAoConfirmarVenda(resultado.error)
          ?? mensagemDeFalha(resultado.error, "Não foi possível registrar o pagamento. Tente novamente."));
      } else {
        setVendaConcluida(vendaCongelada);
      }
    } catch (err) {
      setErroConfirmar(mensagemDeFalha(err, "Não foi possível registrar o pagamento. Tente novamente."));
    } finally {
      // Sucesso navega para fora do checkout (setState pós-desmonte é no-op
      // no React 18); em falha o botão volta a ficar clicável em vez de
      // travar em "Processando..." para sempre.
      setConfirmando(false);
    }
  };

  const handleConfirm = async () => {
    if (!podeConfirmar || confirmando || cpfNotaAberto || conferindoNotaRef.current) return;
    setErroConfirmar("");
    // Toda venda com nota passa pela etapa "CPF na nota" antes de emitir,
    // inclusive cartão/TEF. O operador informa o documento do cliente ou deixa
    // em branco (nota anônima); só então a venda é finalizada.
    // T-18: sem valor a pagar não sai nota, então não há CPF a perguntar.
    // T-2 e decisão 054: a pergunta só aparece com a emissão ligada.
    if (total > 0) {
      conferindoNotaRef.current = true;
      let ligada;
      try {
        ligada = await emissaoFiscalLigada();
      } finally {
        conferindoNotaRef.current = false;
      }
      if (ligada) {
        setCpfNotaAberto(true);
        return;
      }
    }
    // Sem NFC-e: finaliza direto (fluxo idêntico a antes desta etapa existir).
    finalizar(undefined);
  };

  // Etapa "CPF na nota" concluída: fecha a etapa e finaliza com o dest resolvido
  // (documento informado ou null para nota anônima).
  const confirmarCpfNota = (dest) => {
    setCpfNotaAberto(false);
    finalizar(dest);
  };

  const buildPrintPagamentos = () => {
    if (isSplit) {
      return pagamentos.map(p => linhaDePagamento(p));
    }
    return [linhaDePagamento({ metodo: singleMetodo, valor: total, recebido: singleRecebido })];
  };

  // F015 — dados para os templates de impressão (comprovante/pré-nota).
  const montarVendaParaImpressao = () => ({
    comanda: comanda?.comanda,
    items: itensDoPapel(items),
    valorTaxa,
    ajuste: ajusteAplicado,
    valorAjuste,
    total,
    pagamentos: buildPrintPagamentos(),
  });

  const imprimirComprovanteConcluido = async () => {
    if (statusImpressao === "imprimindo" || !vendaConcluida) return;
    setStatusImpressao("imprimindo");
    setErroImpressao("");
    try {
      const { data: configImpressao } = await buscarConfigImpressao();
      const dados = montarComprovantePagamento({ venda: vendaConcluida, tenant, configImpressao });
      const { error } = await imprimirDocumento(dados, configImpressao?.perfilImpressora);
      if (error) {
        setErroImpressao(mensagemDeFalha(error, "Não foi possível imprimir agora. Confira se a impressora está ligada."));
        setStatusImpressao("erro");
        return;
      }
      setStatusImpressao("sucesso");
      setTimeout(() => setStatusImpressao((s) => (s === "sucesso" ? null : s)), 2500);
    } catch (err) {
      setErroImpressao(mensagemDeFalha(err, "Não foi possível imprimir agora. Confira se a impressora está ligada."));
      setStatusImpressao("erro");
    }
  };

  const concluir = () => (onConcluir ?? onBack)?.();

  const isMob = sz.checkoutResumo === 0;

  return {
    pagamentos, setPagamentos, showDivisor, setShowDivisor, nPessoas, setNPessoas, confirmando,
    setConfirmando, erroConfirmar, setErroConfirmar, aplicarTaxa, setAplicarTaxa, clienteFiado,
    setClienteFiado, cpfNotaAberto, setCpfNotaAberto, width, currentUser, addonHabilitado,
    redeOnline, meiosPagamento, metodosCustom, taxaServico, percentualTaxa, metodosTef, showAjuste,
    setShowAjuste, ajusteTipo, setAjusteTipo, ajusteMode, setAjusteMode, ajusteValor,
    setAjusteValor, ajusteAplicado, setAjusteAplicado, ajusteSenha, setAjusteSenha,
    ajusteSenhaErro, setAjusteSenhaErro, ajusteSenhaVis, setAjusteSenhaVis, aplicandoAjuste,
    setAplicandoAjuste, modoRemocao, setModoRemocao, remocao, setRemocao, remSenha, setRemSenha,
    remSenhaErro, setRemSenhaErro, remSenhaVis, setRemSenhaVis, remErro, setRemErro, removendo,
    setRemovendo, sz, catalogCompleto, ativos, METODOS, itensVisiveis, round2,
    subtotal, valorTaxa, baseComTaxa, calcAjuste, valorAjuste, total, ajusteValidacao,
    podeAplicarAjuste, ajusteErroVisivel, ajusteExigeAutorizacao, podeConfirmarAjuste, isSplit,
    singleMetodo, singleRecebido, singleTroco, somaValores, faltaAlocar, usaFiado,
    metodoIndisponivelOffline, tefOffline, dinheiroInsuficiente, faltaEmDinheiro, podeConfirmar, ajusteAplicadoErro, valorIlegivel, contaIlegivel,
    updatePagamento, removePagamento, addPagamento, dividirPagamento, voltarParaUnico,
    abrirAjuste, fecharAjuste, aplicarAjuste, abrirRemocao, confirmarRemocao,
    buildPayloadPagamentos, finalizar, handleConfirm, confirmarCpfNota, buildPrintPagamentos,
    montarVendaParaImpressao, vendaConcluida, statusImpressao, erroImpressao,
    imprimirComprovanteConcluido, concluir, isMob, comanda, items, onConfirm, onBack, onRemoverItem,
    vendaId,
  };
}
