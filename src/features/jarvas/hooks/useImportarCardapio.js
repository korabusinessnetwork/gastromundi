// ──────────────────────────────────────────────────────────────────
// A conversa do Jarvas para cadastrar o cardápio a partir de um PDF
// (rodada 218). O gancho conduz as etapas; as regras são puras (importacao
// e jarvas/regras) e a gravação é do banco (cardapioPeloJarvas).
//
// Etapas: carregando → inicio → lendo → (leitura-ruim → confirmar-jarvas)
// → metodo → secao → parecidos → gravando → resumo → (confirmar-desfazer →
// desfazendo → desfeita). E as de parada: sem-acesso, indisponivel, erro,
// nada-a-fazer.
//
// Leitura grátis primeiro (decisão do dono): o texto do PDF no aparelho;
// sem texto, o OCR no aparelho, sozinho; confusa ou vazia, a pessoa escolhe
// a leitura grátis do Google ou pedir ao Jarvas (Claude), que só lê depois de
// ela confirmar que conta uma pergunta do dia.
// ──────────────────────────────────────────────────────────────────

import { useEffect, useMemo, useRef, useState } from "react";
import { acessoAoCadastroDeCardapio } from "../regras/acessoAoCardapio";
import { categoriasNovas } from "../regras/conversaDoCardapio";
import { novaChaveDeImportacao } from "../regras/chaveDaImportacao";
import { lerCardapioPeloJarvas, MAX_BYTES_PDF_JARVAS } from "../dados/leituraPeloJarvas";
import { extrairItensDoCardapio, itensDaLeituraIA, avaliarLeitura } from "@/features/importacao/regras/leituraDoCardapio";
import {
  metodoValido,
  categoriasDoCadastro,
  perguntasDoMetodo,
  secoesParaPerguntar,
  opcoesDeCategoria,
  aplicarMetodo,
  compararComCadastro,
  novaConversa,
  responder,
  montarGravacao,
  exemploDeTamanho,
} from "@/features/importacao/regras/planoDoCardapio";
import { chaveDoNome } from "@/features/importacao/regras/semelhanca";
import {
  buscarMetodoDoCardapio,
  salvarMetodoDoCardapio,
  gravarImportacaoDoCardapio,
  desfazerImportacaoDoCardapio,
  buscarUltimaImportacaoDoCardapio,
  buscarCadastroParaComparar,
} from "@/features/importacao/dados/cardapioPeloJarvas";

/** O teto do PDF no aparelho: o mesmo da aba Importar e Exportar. */
export const MAX_BYTES_PDF = 10 * 1024 * 1024;

const ROTULO_FASE = {
  render: "Preparando as páginas",
  ocr: "Lendo as páginas aqui no aparelho",
  ia: "A leitura grátis do Google está lendo o cardápio",
};
const SEM_CADASTRO = "Não consegui ler os produtos que você já tem. Confira a internet e tente de novo.";
const PDF_NAO_ABRE = "Não consegui abrir esse PDF. Confira se o arquivo abre no computador e tente de novo.";

const ehPdf = (arquivo) => /\.pdf$/i.test(arquivo?.name ?? "") || arquivo?.type === "application/pdf";

/**
 * @param {{ usuario: object|null, moduloHabilitado: (m: string) => boolean, aoMudarCadastro?: () => void }} opcoes
 */
export function useImportarCardapio({ usuario, moduloHabilitado, aoMudarCadastro }) {
  const acesso = useMemo(() => acessoAoCadastroDeCardapio(usuario, moduloHabilitado), [usuario, moduloHabilitado]);

  const [etapa, setEtapa] = useState("carregando");
  const [metodoSalvo, setMetodoSalvo] = useState({ secoes: {} });
  const [ultima, setUltima] = useState(null);
  const [avisoArquivo, setAvisoArquivo] = useState("");
  const [erro, setErro] = useState({ mensagem: "", repetir: null });
  const [progresso, setProgresso] = useState({ rotulo: "", feito: 0, total: 0 });
  const [leituraRuim, setLeituraRuim] = useState(null);
  const [tentadas, setTentadas] = useState({ google: false, jarvas: false });
  const [perguntaMetodo, setPerguntaMetodo] = useState(null);
  const [secaoDaVez, setSecaoDaVez] = useState(null);
  const [conversa, setConversa] = useState(null);
  const [resumo, setResumo] = useState(null);
  const [aDesfazer, setADesfazer] = useState(null);
  const [desfeita, setDesfeita] = useState(null);
  const [avisoMetodo, setAvisoMetodo] = useState("");
  const [refazerJeito, setRefazerJeito] = useState(false);

  // O que a conversa vai juntando entre uma etapa e outra. Fica num ref
  // porque cada passo encadeia o próximo antes de a tela redesenhar.
  const t = useRef({
    arquivo: null, existentes: [], categorias: [], itens: [], melhor: [], metodoSalvo: { secoes: {} },
    metodo: { secoes: {} }, metodoMudou: false, refazer: false, filaMetodo: [], filaSecoes: [],
    plano: null, comparacao: null, conversa: null, gravacao: null, chave: null, ultimaRuim: null,
  }).current;

  function mostrarErro(mensagem, repetir) {
    setErro({ mensagem, repetir: repetir ?? null });
    setEtapa("erro");
  }

  async function carregar() {
    setEtapa("carregando");
    const [m, u] = await Promise.all([buscarMetodoDoCardapio(), buscarUltimaImportacaoDoCardapio()]);
    if (m.indisponivel) { setEtapa("indisponivel"); return; }
    // Falha de leitura não é "primeira vez": seguir perguntaria o jeito de
    // novo e trocaria o guardado, e esconderia o Desfazer da última.
    if (m.erro || u.erro) { mostrarErro(m.erro || u.erro, carregar); return; }
    t.metodoSalvo = m.metodo;
    setMetodoSalvo(m.metodo);
    setUltima(u.importacao ?? null);
    setEtapa("inicio");
  }

  useEffect(() => {
    if (!acesso.pode) { setEtapa("sem-acesso"); return; }
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- carrega de novo só quando o acesso muda, não a cada redesenho
  }, [acesso.pode]);

  function iniciarLeitura(rotulo) {
    setLeituraRuim(null);
    setProgresso({ rotulo, feito: 0, total: 0 });
    setEtapa("lendo");
  }
  const aoProgredir = (fase, feito, total) => setProgresso({ rotulo: ROTULO_FASE[fase] ?? "Lendo o PDF", feito, total });

  function guardarMelhor(itens) {
    if (itens.length > t.melhor.length) t.melhor = itens;
  }

  function mostrarLeituraRuim(leitura) {
    t.ultimaRuim = leitura;
    setLeituraRuim(leitura);
    setEtapa("leitura-ruim");
  }

  async function escolherArquivo(arquivo) {
    setAvisoArquivo("");
    if (!arquivo) return;
    if (!ehPdf(arquivo)) { setAvisoArquivo("Esse arquivo não é um PDF. Mande o cardápio em PDF."); return; }
    if (arquivo.size > MAX_BYTES_PDF) { setAvisoArquivo("O PDF passa de 10 MB. Envie só as páginas do cardápio."); return; }

    t.arquivo = arquivo;
    t.melhor = [];
    setTentadas({ google: false, jarvas: false });
    iniciarLeitura("Lendo o PDF");
    try {
      // O cadastro é lido de novo a cada PDF, inteiro e em páginas: a
      // comparação precisa do que existe agora, e uma leitura pela metade
      // cadastraria como novo o que já existe.
      const [{ pdfParaLinhas }, cadastro] = await Promise.all([
        import("@/features/importacao/regras/pdfExtrator"),
        buscarCadastroParaComparar(),
      ]);
      if (!cadastro || cadastro.error) { mostrarErro(SEM_CADASTRO, () => escolherArquivo(arquivo)); return; }
      t.existentes = cadastro.data ?? [];
      t.categorias = categoriasDoCadastro(t.existentes);

      const linhas = await pdfParaLinhas(await arquivo.arrayBuffer());
      const { itens } = extrairItensDoCardapio(linhas);
      const nota = avaliarLeitura(itens, linhas);
      guardarMelhor(itens);
      if (nota === "boa") { await seguir(itens); return; }
      if (nota === "confusa") { mostrarLeituraRuim({ nota, quantos: itens.length, fonte: "texto" }); return; }
    } catch {
      mostrarErro(PDF_NAO_ABRE, () => escolherArquivo(arquivo));
      return;
    }
    // Sem texto no PDF (foto ou escaneado): o OCR no aparelho, sozinho e grátis.
    await lerNoAparelho();
  }

  async function lerNoAparelho() {
    iniciarLeitura(ROTULO_FASE.ocr);
    let linhas = null;
    try {
      const { pdfParaLinhasOCR } = await import("@/features/importacao/regras/ocrTesseract");
      linhas = await pdfParaLinhasOCR(await t.arquivo.arrayBuffer(), aoProgredir);
    } catch {
      linhas = null;
    }
    const { itens } = extrairItensDoCardapio(linhas ?? []);
    const nota = avaliarLeitura(itens, linhas ?? []);
    guardarMelhor(itens);
    if (nota === "boa") { await seguir(itens); return; }
    mostrarLeituraRuim({ nota: t.melhor.length ? "confusa" : "vazia", quantos: t.melhor.length, fonte: "aparelho" });
  }

  async function lerComGoogle() {
    setTentadas((x) => ({ ...x, google: true }));
    iniciarLeitura(ROTULO_FASE.ia);
    let resultado = { produtos: [], avisos: [] };
    try {
      const { lerCardapioComIA } = await import("@/features/importacao/dados/iaCardapio");
      resultado = await lerCardapioComIA(await t.arquivo.arrayBuffer(), aoProgredir);
    } catch {
      resultado = { produtos: [], avisos: [{ mensagem: "A leitura grátis do Google não respondeu agora." }] };
    }
    const itens = itensDaLeituraIA(resultado.produtos);
    const nota = avaliarLeitura(itens);
    guardarMelhor(itens);
    if (nota === "boa") { await seguir(itens); return; }
    mostrarLeituraRuim({
      nota: t.melhor.length ? "confusa" : "vazia",
      quantos: t.melhor.length,
      fonte: "google",
      mensagem: itens.length ? "" : resultado.avisos?.[0]?.mensagem ?? "",
    });
  }

  function pedirJarvas() { setEtapa("confirmar-jarvas"); }
  function cancelarJarvas() { setEtapa("leitura-ruim"); }

  async function confirmarJarvas() {
    iniciarLeitura("O Jarvas está lendo o cardápio");
    const r = await lerCardapioPeloJarvas(t.arquivo);
    if (r.falhou) {
      // A pergunta volta no servidor: o botão do Jarvas continua.
      mostrarLeituraRuim({ ...(t.ultimaRuim ?? { nota: "vazia", quantos: t.melhor.length, fonte: "aparelho" }), mensagem: r.avisos?.[0]?.mensagem ?? "" });
      return;
    }
    setTentadas((x) => ({ ...x, jarvas: true }));
    const itens = itensDaLeituraIA(r.produtos);
    if (itens.length) { await seguir(itens); return; }
    mostrarLeituraRuim({ nota: t.melhor.length ? "confusa" : "vazia", quantos: t.melhor.length, fonte: "jarvas" });
  }

  async function seguirComOQueEntendi() {
    await seguir(t.melhor);
  }

  // ── O jeito de cadastrar ──────────────────────────────────────
  async function seguir(itens) {
    t.itens = itens;
    t.metodo = t.refazer ? metodoValido(null) : metodoValido(t.metodoSalvo);
    t.metodoMudou = false;
    t.filaMetodo = perguntasDoMetodo({ itens, metodo: t.metodo, categoriasExistentes: t.categorias });
    await proximaDoMetodo();
  }

  async function proximaDoMetodo() {
    const tipo = t.filaMetodo.shift();
    if (tipo) {
      setPerguntaMetodo({ tipo, exemplo: tipo === "tamanhos" ? exemploDeTamanho(t.itens) : "" });
      setEtapa("metodo");
      return;
    }
    await guardarMetodoSeMudou();
    t.filaSecoes = secoesParaPerguntar({ itens: t.itens, metodo: t.metodo, categoriasExistentes: t.categorias });
    await proximaSecao();
  }

  async function responderMetodo(valor) {
    if (!perguntaMetodo) return;
    t.metodo = { ...t.metodo, [perguntaMetodo.tipo]: valor };
    t.metodoMudou = true;
    await proximaDoMetodo();
  }

  async function proximaSecao() {
    const secao = t.filaSecoes.shift();
    if (secao) {
      setSecaoDaVez({ secao, opcoes: opcoesDeCategoria(secao, t.categorias) });
      setEtapa("secao");
      return;
    }
    await guardarMetodoSeMudou();
    await comparar();
  }

  async function escolherCategoriaDaSecao(categoria) {
    if (!secaoDaVez) return;
    t.metodo = { ...t.metodo, secoes: { ...t.metodo.secoes, [chaveDoNome(secaoDaVez.secao)]: categoria } };
    t.metodoMudou = true;
    await proximaSecao();
  }

  async function guardarMetodoSeMudou() {
    if (!t.metodoMudou) return;
    t.metodoMudou = false;
    const r = await salvarMetodoDoCardapio(t.metodo);
    if (r.erro) {
      setAvisoMetodo("Não consegui guardar o jeito de cadastrar. Na próxima importação eu pergunto de novo.");
      return;
    }
    t.metodoSalvo = r.metodo;
    t.refazer = false;
    setMetodoSalvo(r.metodo);
    setRefazerJeito(false);
  }

  function mudarJeito() {
    t.refazer = true;
    setRefazerJeito(true);
  }

  // ── Comparar e conversar sobre os iguais e parecidos ──────────
  async function comparar() {
    t.plano = aplicarMetodo({ itens: t.itens, metodo: t.metodo, categoriasExistentes: t.categorias });
    t.comparacao = compararComCadastro(t.plano.produtos, t.existentes);
    t.conversa = novaConversa(t.comparacao.perguntas);
    if (t.comparacao.perguntas.length) {
      setConversa(t.conversa);
      setEtapa("parecidos");
      return;
    }
    await gravar();
  }

  async function responderParecido(resposta, fazerIgual = false) {
    if (!t.conversa) return;
    t.conversa = responder(t.conversa, resposta, fazerIgual);
    setConversa(t.conversa);
    if (t.conversa.atual >= t.conversa.perguntas.length) await gravar();
  }

  // ── Gravar e desfazer ─────────────────────────────────────────
  async function gravar() {
    t.gravacao = montarGravacao({ ...t.comparacao, respostas: t.conversa?.respostas ?? {}, grupos: t.plano.grupos });
    // Uma chave por importação; o "Tentar de novo" (enviarGravacao) manda a mesma.
    t.chave = novaChaveDeImportacao();
    await enviarGravacao();
  }

  async function enviarGravacao() {
    const g = t.gravacao;
    const contagem = { criados: g.criar.length, atualizados: g.atualizar.length, mantidos: g.mantidos, iguais: g.iguais };
    if (!g.criar.length && !g.atualizar.length) {
      setResumo({ ...contagem, criar: [], atualizar: [] });
      setEtapa("nada-a-fazer");
      return;
    }
    setProgresso({ rotulo: "Cadastrando os produtos", feito: 0, total: 0 });
    setEtapa("gravando");
    const arquivo = t.arquivo?.name ?? "";
    const { resultado, erro: falha, jaDesfeita } = await gravarImportacaoDoCardapio({ arquivo, chave: t.chave, ...g });
    // Já desfeita em outro aparelho: tentar de novo daria a mesma recusa, e o
    // caminho é mandar o PDF de novo (Voltar ao começo).
    if (falha) { mostrarErro(falha, jaDesfeita ? null : enviarGravacao); return; }
    aoMudarCadastro?.();
    setResumo({
      ...contagem,
      id: resultado.id,
      desfazerAte: resultado.desfazer_ate,
      criar: g.criar,
      atualizar: g.atualizar,
      grupos: g.grupos.length,
      repetidos: t.plano.repetidos,
      categoriasNovas: categoriasNovas(g.criar, t.categorias),
    });
    setUltima({
      id: resultado.id, arquivo, criados: resultado.ids ?? [], atualizados: g.atualizar,
      desfazer_ate: resultado.desfazer_ate, desfeita_em: null,
    });
    setEtapa("resumo");
  }

  function pedirDesfazer(origem) {
    if (origem === "resumo" && resumo?.id) {
      setADesfazer({ id: resumo.id, criados: resumo.criar.length, atualizados: resumo.atualizar.length, voltar: "resumo" });
    } else if (ultima?.id) {
      setADesfazer({ id: ultima.id, criados: (ultima.criados ?? []).length, atualizados: (ultima.atualizados ?? []).length, voltar: "inicio" });
    } else {
      return;
    }
    setEtapa("confirmar-desfazer");
  }

  function cancelarDesfazer() {
    setEtapa(aDesfazer?.voltar ?? "inicio");
  }

  async function confirmarDesfazer() {
    if (!aDesfazer) return;
    setEtapa("desfazendo");
    const { resultado, erro: falha } = await desfazerImportacaoDoCardapio(aDesfazer.id);
    if (falha) { mostrarErro(falha, confirmarDesfazer); return; }
    aoMudarCadastro?.();
    setUltima(null);
    setDesfeita(resultado);
    setEtapa("desfeita");
  }

  async function tentarDeNovo() {
    if (erro.repetir) await erro.repetir();
  }

  async function recomecar() {
    setAvisoArquivo("");
    setResumo(null);
    setDesfeita(null);
    setConversa(null);
    await carregar();
  }

  return {
    acesso,
    etapa,
    jarvasCabe: (t.arquivo?.size ?? 0) <= MAX_BYTES_PDF_JARVAS,
    metodoSalvo,
    refazerJeito,
    ultima,
    avisoArquivo,
    erro: erro.mensagem,
    podeRepetir: Boolean(erro.repetir),
    progresso,
    leituraRuim,
    tentadas,
    perguntaMetodo,
    secaoDaVez,
    conversa,
    resumo,
    aDesfazer,
    desfeita,
    avisoMetodo,
    escolherArquivo,
    lerComGoogle,
    pedirJarvas,
    cancelarJarvas,
    confirmarJarvas,
    seguirComOQueEntendi,
    responderMetodo,
    escolherCategoriaDaSecao,
    mudarJeito,
    responderParecido,
    pedirDesfazer,
    cancelarDesfazer,
    confirmarDesfazer,
    tentarDeNovo,
    recomecar,
  };
}
