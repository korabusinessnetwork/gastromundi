import { useCallback, useEffect, useState } from "react";
import { etapaInicial, etapaAnterior, proximaEtapa } from "../regras/cadastro";
import {
  sessaoDoCadastro,
  situacaoDoCadastro,
  criarConta,
  entrar,
  pagarPacote,
  confirmarPagamento,
} from "../dados/cadastro";

/**
 * Estado do cadastro sozinho (`/comecar`): em que etapa a pessoa está, o que
 * ela já preencheu e o que o servidor respondeu.
 *
 * Ao abrir, se já existe conta de cadastro neste navegador, pergunta ao
 * servidor em que ponto está e abre na etapa certa: quem fechou a aba depois
 * de pagar cai no "Pronto", não no começo.
 *
 * `vendaOnline` diz se a tela pode oferecer o pagamento. Vem de
 * `VITE_PAGAMENTO_PROVEDOR`, só para a etapa mostrar a mensagem certa sem ida
 * ao servidor; quem decide de verdade é a Edge Function, que responde
 * `venda_fechada` quando não há provedor do lado dela.
 */
export function useCadastro({ vendaOnline }) {
  const [carregando, setCarregando] = useState(true);
  const [etapa, setEtapa] = useState("conta");
  const [responsavel, setResponsavel] = useState("");
  const [negocio, setNegocio] = useState({ estabelecimento: "", endereco: "" });
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [erroEndereco, setErroEndereco] = useState(null);
  const [confirmarEmail, setConfirmarEmail] = useState(null);
  const [aguardandoPagamento, setAguardandoPagamento] = useState(null);
  const [vendaFechada, setVendaFechada] = useState(!vendaOnline);
  const [pronto, setPronto] = useState(null);
  // Veio do link de confirmação do e-mail (?confirmado=1) sem estar logado:
  // a etapa 1 mostra "Entrar" em vez de "Crie sua conta".
  const [modoEntrar, setModoEntrar] = useState(
    () => typeof window !== "undefined" && new URLSearchParams(window.location.search).has("confirmado"),
  );

  const aplicarSituacao = useCallback((resposta) => {
    if (resposta.estabelecimento) {
      setNegocio({ estabelecimento: resposta.estabelecimento, endereco: resposta.enderecoDesejado ?? "" });
    }
    if (resposta.situacao === "pronto") {
      setPronto({ endereco: resposta.endereco, usuario: resposta.usuario });
      setEtapa("pronto");
      return;
    }
    if (resposta.situacao === "aguardando_pagamento") {
      setAguardandoPagamento({ urlPagamento: resposta.urlPagamento ?? null, forma: resposta.forma ?? null, meses: resposta.meses ?? 1 });
    }
    if (resposta.situacao === "pagamento_recusado") {
      setErro("O pagamento não foi aprovado. Confira os dados e tente de novo.");
    }
  }, []);

  const carregar = useCallback(async () => {
    const sessao = await sessaoDoCadastro();
    if (!sessao) {
      setEtapa("conta");
      return;
    }
    setResponsavel(sessao.user?.user_metadata?.name ?? "");
    const resposta = await situacaoDoCadastro();
    setEtapa(etapaInicial({ temSessao: true, situacao: resposta.ok ? resposta.situacao : null }));
    if (resposta.ok) aplicarSituacao(resposta);
  }, [aplicarSituacao]);

  useEffect(() => {
    let vivo = true;
    carregar().finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [carregar]);

  const aoCriarConta = useCallback(async (dados) => {
    setEnviando(true);
    setErro("");
    const resposta = await criarConta(dados);
    setEnviando(false);
    if (resposta.ok) {
      setResponsavel(String(dados.nome).trim());
      setConfirmarEmail(null);
      await carregar();
      return { ok: true };
    }
    if (resposta.confirmarEmail) {
      setResponsavel(String(dados.nome).trim());
      setConfirmarEmail({ email: String(dados.email).trim(), senha: dados.senha });
      return { ok: false };
    }
    return resposta;
  }, [carregar]);

  const aoJaConfirmei = useCallback(async () => {
    if (!confirmarEmail) return;
    setEnviando(true);
    setErro("");
    const resposta = await entrar(confirmarEmail);
    setEnviando(false);
    if (!resposta.ok) {
      setErro("Ainda não deu para entrar. Abra o link que mandamos no seu e-mail e tente de novo.");
      return;
    }
    setConfirmarEmail(null);
    await carregar();
  }, [carregar, confirmarEmail]);

  // Entrar numa conta já criada (depois de confirmar o e-mail, ou de volta
  // outro dia): segue de onde parou, pela situação do cadastro no servidor.
  const aoEntrar = useCallback(async ({ email, senha }) => {
    setEnviando(true);
    setErro("");
    const resposta = await entrar({ email, senha });
    setEnviando(false);
    if (!resposta.ok) {
      setErro(resposta.erro);
      return;
    }
    setModoEntrar(false);
    setConfirmarEmail(null);
    await carregar();
  }, [carregar]);

  const aoDefinirNegocio = useCallback((dados) => {
    setNegocio(dados);
    setErroEndereco(null);
    setEtapa("pacote");
  }, []);

  const avancar = useCallback(() => {
    setErro("");
    setEtapa((atual) => proximaEtapa(atual) ?? atual);
  }, []);

  const voltar = useCallback(() => {
    setErro("");
    setEtapa((atual) => etapaAnterior(atual) ?? atual);
  }, []);

  const tratarRespostaDoPagamento = useCallback((resposta) => {
    if (resposta.ok) {
      aplicarSituacao(resposta);
      return;
    }
    if (resposta.campo === "endereco" || resposta.campo === "documento") {
      // O endereço foi ocupado entre a etapa 2 e o pagamento, ou o servidor
      // recusou o documento: volta lá, com o recado no campo certo.
      setErroEndereco({ campo: resposta.campo, mensagem: resposta.erro, sugestao: resposta.sugestao });
      setEtapa("estabelecimento");
      return;
    }
    if (resposta.codigo === "venda_fechada") {
      setVendaFechada(true);
      return;
    }
    setErro(resposta.erro);
  }, [aplicarSituacao]);

  const aoPagar = useCallback(async (forma, meses = 1) => {
    setEnviando(true);
    setErro("");
    const resposta = await pagarPacote({ responsavel, ...negocio, forma, meses });
    setEnviando(false);
    tratarRespostaDoPagamento(resposta);
  }, [negocio, responsavel, tratarRespostaDoPagamento]);

  const aoConferirPagamento = useCallback(async () => {
    setEnviando(true);
    setErro("");
    const resposta = await confirmarPagamento();
    setEnviando(false);
    tratarRespostaDoPagamento(resposta);
  }, [tratarRespostaDoPagamento]);

  // Trocar a forma de pagamento: volta à escolha; o servidor cancela a
  // cobrança anterior quando a forma nova for outra.
  const aoTrocarForma = useCallback(() => {
    setErro("");
    setAguardandoPagamento(null);
  }, []);

  return {
    carregando, etapa, responsavel, negocio, enviando, erro, erroEndereco,
    confirmarEmail, aguardandoPagamento, vendaFechada, pronto, modoEntrar,
    aoCriarConta, aoJaConfirmei, aoEntrar, setModoEntrar, aoDefinirNegocio, avancar, voltar,
    aoPagar, aoConferirPagamento, aoTrocarForma,
  };
}
