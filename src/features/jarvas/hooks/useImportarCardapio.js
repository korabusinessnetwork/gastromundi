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
//
// A CONVERSA VIVA (ajuste 3 da revisão): fechar o painel, ou desmontar o
// componente, encerra a conversa. Cada passo que vem depois de esperar
// alguma coisa (a leitura, o OCR, o Jarvas, o banco) confere `vivo` antes de
// seguir, comparar, gravar ou guardar o jeito de cadastrar, e o resultado que
// chega depois é descartado. A gravação que já saiu não tem como voltar: ela
// termina no banco, a tela diz isso enquanto grava, e o catálogo é
// recarregado mesmo com o painel fechado (o cadastro mudou de verdade).
// ──────────────────────────────────────────────────────────────────

import { useEffect, useMemo, useRef, useState } from "react";
import { acessoAoCadastroDeCardapio } from "../regras/acessoAoCardapio";
import { categoriasNovas, podeDesfazer, contagemParaDesfazer, LEITURA_USOU_A_PERGUNTA } from "../regras/conversaDoCardapio";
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
  buscarDesligadosPeloDesfazer,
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
  const [agora, setAgora] = useState(() => Date.now());

  // A conversa está aberta? Fica falso ao fechar e ao desmontar.
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    return () => { vivo.current = false; };
  }, []);
  const encerrada = () => !vivo.current;

  // O que a conversa vai juntando entre uma etapa e outra. Fica num ref
  // porque cada passo encadeia o próximo antes de a tela redesenhar.
  const t = useRef({
    arquivo: null, existentes: [], categorias: [], itens: [], melhor: [], metodoSalvo: { secoes: {} },
    metodo: { secoes: {} }, metodoMudou: false, refazer: false, filaMetodo: [], filaSecoes: [],
    plano: null, comparacao: null, conversa: null, gravacao: null, chave: null, ultimaRuim: null, desfeitos: [],
  }).current;

  function mostrarErro(mensagem, repetir) {
    setErro({ mensagem, repetir: repetir ?? null });
    setEtapa("erro");
  }

  async function carregar() {
    setEtapa("carregando");
    const [m, u] = await Promise.all([buscarMetodoDoCardapio(), buscarUltimaImportacaoDoCardapio()]);
    if (encerrada()) return;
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

  // O Desfazer some da tela quando o prazo vence com ela aberta (ajuste 3 da
  // revisão): um relógio acorda a tela no fim do prazo mais próximo.
  const fimDoPrazo = useMemo(() => {
    const prazos = [ultima?.desfazer_ate, resumo?.desfazerAte]
      .map((iso) => new Date(iso).getTime())
      .filter((ms) => Number.isFinite(ms) && ms > agora);
    return prazos.length ? Math.min(...prazos) : null;
  }, [ultima, resumo, agora]);
  useEffect(() => {
    if (fimDoPrazo === null) return undefined;
    const relogio = setTimeout(() => setAgora(Date.now()), Math.max(0, fimDoPrazo - Date.now()) + 50);
    return () => clearTimeout(relogio);
  }, [fimDoPrazo]);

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
      // cadastraria como novo o que já existe. Junto, os produtos que um
      // Desfazer desligou, que voltam sem pergunta (ajuste 3).
      const [{ pdfParaLinhas }, cadastro, desfeitos] = await Promise.all([
        import("@/features/importacao/regras/pdfExtrator"),
        buscarCadastroParaComparar(),
        buscarDesligadosPeloDesfazer(),
      ]);
      if (encerrada()) return;
      if (!cadastro || cadastro.error || !desfeitos || desfeitos.erro) { mostrarErro(SEM_CADASTRO, () => escolherArquivo(arquivo)); return; }
      t.existentes = cadastro.data ?? [];
      t.desfeitos = desfeitos.ids ?? [];
      t.categorias = categoriasDoCadastro(t.existentes);

      const linhas = await pdfParaLinhas(await arquivo.arrayBuffer());
      if (encerrada()) return;
      const { itens } = extrairItensDoCardapio(linhas);
      const nota = avaliarLeitura(itens, linhas);
      guardarMelhor(itens);
      if (nota === "boa") { await seguir(itens); return; }
      if (nota === "confusa") { mostrarLeituraRuim({ nota, quantos: itens.length, fonte: "texto" }); return; }
    } catch {
      if (encerrada()) return;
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
      linhas = await pdfParaLinhasOCR(await t.arquivo.arrayBuffer(), aoProgredir, encerrada);
    } catch {
      linhas = null;
    }
    if (encerrada()) return;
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
    if (encerrada()) return;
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
    if (encerrada()) return;
    if (r.falhou) {
      // A leitura que a IA respondeu já contou a pergunta (ajuste 3): com o
      // mesmo arquivo daria o mesmo resultado, então o botão do Jarvas some.
      // A que não chegou (limite do dia, conexão) não gastou, e ele continua.
      if (r.perguntaGasta) setTentadas((x) => ({ ...x, jarvas: true }));
      mostrarLeituraRuim({
        ...(t.ultimaRuim ?? { nota: "vazia", quantos: t.melhor.length, fonte: "aparelho" }),
        mensagem: r.avisos?.[0]?.mensagem ?? "",
        motivo: r.motivo ?? null,
      });
      return;
    }
    setTentadas((x) => ({ ...x, jarvas: true }));
    const itens = itensDaLeituraIA(r.produtos);
    if (itens.length) { await seguir(itens); return; }
    // A IA respondeu, então a pergunta do dia foi usada, mesmo sem itens
    // (ajuste 5 da revisão): a tela diz isso, como na leitura cobrada que falha.
    mostrarLeituraRuim({
      nota: t.melhor.length ? "confusa" : "vazia", quantos: t.melhor.length, fonte: "jarvas", mensagem: LEITURA_USOU_A_PERGUNTA,
    });
  }

  async function seguirComOQueEntendi() {
    await seguir(t.melhor);
  }

  // ── O jeito de cadastrar ──────────────────────────────────────
  async function seguir(itens) {
    if (encerrada()) return;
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
    if (!t.metodoMudou || encerrada()) return;
    t.metodoMudou = false;
    const r = await salvarMetodoDoCardapio(t.metodo);
    if (encerrada()) return;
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
    if (encerrada()) return;
    t.plano = aplicarMetodo({ itens: t.itens, metodo: t.metodo, categoriasExistentes: t.categorias });
    t.comparacao = compararComCadastro(t.plano.produtos, t.existentes, t.desfeitos);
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
    if (encerrada()) return;
    t.gravacao = montarGravacao({ ...t.comparacao, respostas: t.conversa?.respostas ?? {}, grupos: t.plano.grupos });
    // Uma chave por importação; o "Tentar de novo" (enviarGravacao) manda a mesma.
    t.chave = novaChaveDeImportacao();
    await enviarGravacao();
  }

  async function enviarGravacao() {
    if (encerrada()) return;
    const g = t.gravacao;
    const contagem = {
      criados: g.criar.length,
      atualizados: g.atualizar.length - g.voltaram - g.religados,
      voltaram: g.voltaram,
      religados: g.religados,
      mantidos: g.mantidos,
      iguais: g.iguais,
    };
    if (!g.criar.length && !g.atualizar.length) {
      setResumo({ ...contagem, criar: [], atualizar: [] });
      setEtapa("nada-a-fazer");
      return;
    }
    setProgresso({ rotulo: "Cadastrando os produtos", feito: 0, total: 0 });
    setEtapa("gravando");
    const arquivo = t.arquivo?.name ?? "";
    const { resultado, erro: falha, definitiva } = await gravarImportacaoDoCardapio({ arquivo, chave: t.chave, ...g });
    // A gravação que saiu termina no banco mesmo com o painel fechado: o
    // catálogo é recarregado, e a tela não é mais mexida.
    if (!falha) aoMudarCadastro?.();
    if (encerrada()) return;
    // Recusa de vez (já desfeita em outro aparelho, produto apagado no meio
    // da conversa, lista recusada, acesso que caiu): tentar de novo daria a
    // mesma recusa, e o caminho é voltar ao começo (ajuste 5 da revisão).
    if (falha) { mostrarErro(falha, definitiva ? null : enviarGravacao); return; }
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

  // Os que voltaram ao cardápio com a importação são contados à parte: o
  // Desfazer os tira de novo do caixa e do delivery (ajuste 4 da revisão).
  function pedirDesfazer(origem) {
    if (origem === "resumo" && resumo?.id) {
      setADesfazer({ id: resumo.id, ...contagemParaDesfazer(resumo.criar, resumo.atualizar), voltar: "resumo" });
    } else if (ultima?.id) {
      setADesfazer({ id: ultima.id, ...contagemParaDesfazer(ultima.criados, ultima.atualizados), voltar: "inicio" });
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
    const { resultado, erro: falha, definitiva } = await desfazerImportacaoDoCardapio(aDesfazer.id);
    if (!falha) aoMudarCadastro?.();
    if (encerrada()) return;
    // Já desfeita, prazo vencido ou não encontrada: tentar de novo daria a
    // mesma recusa (ajuste 3), e o caminho é voltar ao começo.
    if (falha) { mostrarErro(falha, definitiva ? null : confirmarDesfazer); return; }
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

  /** Fechar o painel encerra a conversa: o que chegar depois é descartado. */
  function encerrar() {
    vivo.current = false;
  }

  return {
    acesso,
    etapa,
    jarvasCabe: (t.arquivo?.size ?? 0) <= MAX_BYTES_PDF_JARVAS,
    metodoSalvo,
    refazerJeito,
    ultima,
    ultimaPodeDesfazer: podeDesfazer(ultima, agora),
    resumoPodeDesfazer: podeDesfazer(resumo ? { id: resumo.id, desfazer_ate: resumo.desfazerAte } : null, agora),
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
    encerrar,
  };
}
