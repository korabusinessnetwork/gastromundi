// Estado da conversa do Jarvas (rodada 217): o menu de perguntas prontas, o
// texto livre que procura antes de perguntar ao Jarvas e a pergunta paga só
// depois de confirmar. Não lê contexto nenhum: quem monta (o painel do
// computador hoje, o celular depois) passa a pessoa, o plano e o que o app já
// carregou. As contas e as frases são das regras puras; o banco, da camada de
// dados.
//
// Por que é assim:
// - Uma leitura do retrato por abertura do menu ou troca de período, nunca por
//   pergunta: o retrato já traz todos os períodos.
// - O período e o dia vêm do retrato (fuso do estabelecimento), nunca do
//   relógio do aparelho.
// - A conversa é da pessoa: o computador do restaurante é compartilhado, então
//   trocar de pessoa (ou sair) limpa tudo na mesma hora, e a resposta que
//   chegar depois é jogada fora.
// - Só a pergunta confirmada vai à IA. O histórico mandado leva só as falas
//   que foram e voltaram da IA, nunca as respostas do menu nem os erros.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { lerRetratoDoNegocio, lerPerguntasRestantes, contarUsoDoPainel } from "../dados/painelDoJarvas";
import { perguntarAoJarvas } from "../dados/jarvasAssistente";
import { CATALOGO, ASSUNTO_DOS_TUTORIAIS, perguntaDoCatalogo, rotuloDaPergunta } from "../regras/catalogoPerguntas";
import { perguntasVisiveis, assuntosVisiveis, motivoDaPerguntaFechada } from "../regras/acessoAoJarvas";
import { reconhecerPergunta, lerContinuacao } from "../regras/reconhecerPergunta";
import { decidirSaida } from "../regras/saidaDaPergunta";
import { montarResposta, precisaDoRetrato, fraseDaPerguntaFechada } from "../regras/respostasProntas";
import { periodoDoMenu, PERIODOS_DO_MENU } from "../regras/periodosDoMenu";
import {
  historicoParaIA, podeTentarDeNovo, textoDaConfirmacao, fraseDoLimite, recusaDoPlanoSemPerguntas,
  FRASE_RECUSA_LOCAL, FRASE_SEM_PALAVRAS, frasesDoCumprimento,
} from "../regras/conversaDoPainel";
import { novoUid } from "@/lib/uidLista";

const COTA_INICIAL = Object.freeze({ estado: "desconhecido", liberado: true, limite: null, restantes: null, motivo: null });
const RETRATO_INICIAL = Object.freeze({ estado: "parado", dados: null });
const MOTIVO_PADRAO_DO_BLOQUEIO = "O Jarvas não está liberado para perguntas livres agora.";

/**
 * @param {{
 *   usuario: { id: any, permissions?: Record<string, boolean> }|null,
 *   tenantId?: string|null,
 *   moduloHabilitado?: (m: string) => boolean,
 *   produtos?: Array<{id: any, name: string}>,   // cadastro já carregado, para achar o produto citado
 *   insights?: object[],                          // avisos que o painel já carregou
 *   comandas?: object[],                          // comandas que o app já carregou
 *   ativo: boolean,                               // a conversa está na tela
 *   veAvisos?: boolean,                           // false para caixa e garçom: sem a pergunta dos avisos (20270227)
 * }} opcoes
 */
export function useConversaDoJarvas({ usuario, tenantId = null, moduloHabilitado, produtos = [], insights = [], comandas = [], ativo, veAvisos = true }) {
  const pessoa = `${tenantId ?? ""}:${usuario?.id ?? ""}`;

  const [periodo, setPeriodo] = useState("hoje");
  const [assunto, setAssunto] = useState(null);
  const [retrato, setRetrato] = useState(RETRATO_INICIAL);
  const [cota, setCota] = useState(COTA_INICIAL);
  // A recusa da função pelo limite (429) trava o botão de perguntar. Guarda o
  // limite que a frase dela diz (0 quando o plano não inclui perguntas), para a
  // trava não contradizer o balão da recusa (ajuste 2 da revisão).
  const [recusaPeloLimite, setRecusaPeloLimite] = useState(null);
  const [mensagens, setMensagens] = useState([]);
  const [perguntando, setPerguntando] = useState(false);
  const [ultima, setUltima] = useState(null);

  // Para jogar fora a leitura do retrato que chegar depois de outra começar
  // ou de a pessoa mudar.
  const leituraDoRetrato = useRef(0);
  // Quantas recusas pelo limite (429) já chegaram: a leitura das perguntas
  // restantes que começou antes da última não destrava (ajuste 2 da revisão).
  const recusasPeloLimite = useRef(0);

  // A conversa é da pessoa: trocar de pessoa limpa tudo já neste desenho, sem
  // mostrar a conversa da anterior nem por um instante. A leitura do retrato
  // em voo também fica para trás (ajuste 1 da revisão): sem isso, o retrato de
  // quem saiu caía no estado de quem entrou, com as permissões dele.
  const [dono, setDono] = useState(pessoa);
  if (dono !== pessoa) {
    setDono(pessoa);
    leituraDoRetrato.current += 1;
    setPeriodo("hoje");
    setAssunto(null);
    setRetrato(RETRATO_INICIAL);
    setCota(COTA_INICIAL);
    setRecusaPeloLimite(null);
    setMensagens([]);
    setPerguntando(false);
    setUltima(null);
  }
  // Para jogar fora o que chegar depois de a pessoa mudar.
  const pessoaAtual = useRef(pessoa);
  useEffect(() => {
    pessoaAtual.current = pessoa;
  }, [pessoa]);

  const carregarRetrato = useCallback(async () => {
    const minha = ++leituraDoRetrato.current;
    setRetrato((r) => ({ estado: "carregando", dados: r.dados }));
    const r = await lerRetratoDoNegocio();
    if (minha !== leituraDoRetrato.current) return;
    setRetrato(r.estado === "ok" ? { estado: "ok", dados: r.retrato } : { estado: r.estado, dados: null });
  }, []);

  // Uma leitura por abertura do menu e por troca de período.
  useEffect(() => {
    if (ativo) carregarRetrato();
  }, [ativo, periodo, pessoa, carregarRetrato]);

  // Quantas perguntas livres restam: só lê, ao abrir a conversa. Quando o banco
  // responde, o número dele decide, e a trava do 429 sai (ajuste 1 da revisão):
  // virou o dia ou o limite subiu sem a pessoa precisar sair e entrar. Sem o
  // número, a trava fica, porque não se adivinha que liberou. A leitura que
  // começou antes do último 429 também não tira a trava (ajuste 2): ela pode
  // trazer o número de antes da recusa.
  useEffect(() => {
    if (!ativo) return undefined;
    let vivo = true;
    const recusasNoComeco = recusasPeloLimite.current;
    lerPerguntasRestantes().then((r) => {
      if (!vivo) return;
      if (r.estado === "ok" && recusasNoComeco === recusasPeloLimite.current) setRecusaPeloLimite(null);
      setCota(r.estado === "ok" ? { estado: "ok", liberado: r.liberado, limite: r.limite, restantes: r.restantes, motivo: r.motivo } : COTA_INICIAL);
    });
    return () => {
      vivo = false;
    };
  }, [ativo, pessoa]);

  const visiveis = useMemo(
    () => perguntasVisiveis(CATALOGO, { permissoes: usuario?.permissions, moduloHabilitado, permissoesDoRetrato: retrato.dados?.permissoes ?? null, veAvisos }),
    [usuario?.permissions, moduloHabilitado, retrato.dados, veAvisos],
  );
  // Os assuntos que a pessoa vê, com Como usar (a frase do que o Jarvas sabe
  // fazer cita todos), e os do menu da conversa, sem ele: Como usar mora na
  // aba Tutoriais (pedido do dono, 2026-12-22).
  const todosOsAssuntos = useMemo(() => assuntosVisiveis(visiveis), [visiveis]);
  const assuntos = useMemo(() => todosOsAssuntos.filter((a) => a.id !== ASSUNTO_DOS_TUTORIAIS), [todosOsAssuntos]);
  // A aba Tutoriais: o passo a passo de cada tela que a pessoa pode abrir, com
  // os que antes só a busca achava. O texto é o mesmo da resposta na conversa.
  const tutoriais = useMemo(
    () => visiveis
      .filter((c) => c.assunto === ASSUNTO_DOS_TUTORIAIS)
      .map((c) => ({ id: c.id, rotulo: c.rotulo, texto: montarResposta(c, { assuntos: todosOsAssuntos }).texto })),
    [visiveis, todosOsAssuntos],
  );
  const assuntoAtivo = assuntos.some((a) => a.id === assunto) ? assunto : assuntos[0]?.id ?? null;
  const doAssunto = visiveis.filter((c) => c.menu && c.assunto === assuntoAtivo);
  const buscandoNumeros = retrato.estado === "parado" || retrato.estado === "carregando";
  const chaveNoMenu = (item) => (item.periodos.includes(periodo) ? periodo : item.periodos[0]);
  const perguntasDoMenu = doAssunto.map((c) => ({
    id: c.id,
    rotulo: rotuloDaPergunta(c, c.periodo === "usa" ? periodoDoMenu(chaveNoMenu(c), retrato.dados) : null),
    esperando: precisaDoRetrato(c.id) && buscandoNumeros,
  }));

  const semLiberacao = cota.estado === "ok" && !cota.liberado;
  const travado = recusaPeloLimite !== null || semLiberacao || (cota.estado === "ok" && cota.restantes === 0);
  const fraseDaTrava = semLiberacao ? cota.motivo ?? MOTIVO_PADRAO_DO_BLOQUEIO : fraseDoLimite(recusaPeloLimite?.limite ?? cota.limite);

  const adicionar = (...novas) => setMensagens((prev) => [...prev, ...novas.map((m) => ({ uid: novoUid(), ...m }))]);
  const resolver = (uid, extra = {}) => setMensagens((prev) => prev.map((m) => (m.uid === uid ? { ...m, resolvida: true, ...extra } : m)));

  /** Responde uma pergunta pronta, tocada no menu ou escolhida no Você quis dizer. */
  function responder({ id, chavePeriodo = null, produto = null }, rotulo) {
    const item = perguntaDoCatalogo(id);
    // Pergunta da tela que a pessoa não abre nunca é respondida, venha de onde vier.
    if (!item || !visiveis.some((c) => c.id === id)) return;
    const r = montarResposta(item, {
      retrato: retrato.dados,
      leituraDoRetrato: retrato.estado === "parado" ? "carregando" : retrato.estado,
      chavePeriodo,
      insights,
      comandas,
      assuntos: todosOsAssuntos,
    });
    adicionar({ papel: "usuario", texto: rotulo }, { papel: "jarvas", tipo: "resposta", texto: r.texto, destino: r.destino, perguntaId: id });
    setUltima({ id, chavePeriodo, produto });
    void contarUsoDoPainel("menu", id);
  }

  /** Abrir um tutorial conta como pergunta pronta tocada, sem gastar nada. */
  function abrirTutorial(id) {
    if (tutoriais.some((t) => t.id === id)) void contarUsoDoPainel("menu", id);
  }

  function tocarPergunta(id) {
    const opcao = perguntasDoMenu.find((p) => p.id === id);
    const item = perguntaDoCatalogo(id);
    if (!opcao || !item || opcao.esperando) return;
    responder({ id, chavePeriodo: item.periodo === "usa" ? chaveNoMenu(item) : null }, opcao.rotulo);
  }

  function escolherSugestao(uid, opcao) {
    const item = perguntaDoCatalogo(opcao?.id);
    if (!item) return;
    // A opção pode ter deixado de ser liberada depois de oferecida (o retrato
    // chegou com a tela desligada, por exemplo). Confere antes de resolver a
    // fala (ajuste 2 da revisão): em vez de apagar os botões sem responder, diz
    // por quê, sem gastar, e as outras opções liberadas continuam. Sem nenhuma
    // sobrando, a fala fecha como fecha depois de qualquer escolha: um "Nenhuma
    // destas" sozinho não diria de quais.
    if (!visiveis.some((c) => c.id === item.id)) {
      const motivo = motivoDaPerguntaFechada(item, {
        permissoes: usuario?.permissions, moduloHabilitado, permissoesDoRetrato: retrato.dados?.permissoes ?? null, veAvisos,
      }) ?? "permissao";
      setMensagens((prev) => prev.map((m) => {
        if (m.uid !== uid) return m;
        const sugestoes = (m.sugestoes ?? []).filter((s) => visiveis.some((c) => c.id === s.id));
        return sugestoes.length > 0 ? { ...m, sugestoes } : { ...m, sugestoes, resolvida: true };
      }));
      adicionar({ papel: "usuario", texto: opcao.rotulo }, { papel: "jarvas", tipo: "resposta", texto: fraseDaPerguntaFechada(item, motivo), destino: null, perguntaId: item.id });
      return;
    }
    resolver(uid);
    responder(opcao, opcao.rotulo);
  }

  /** O texto digitado procura primeiro nas perguntas prontas; a IA só depois de confirmar. */
  function enviarTexto(texto) {
    const t = String(texto ?? "").trim();
    if (!t) return;
    const contexto = { catalogo: visiveis, produtos, hoje: retrato.dados?.hoje ?? null };
    const continuacao = lerContinuacao(t, ultima, contexto);
    const saida = continuacao
      ? decidirSaida({ faixa: "responder", resposta: continuacao, sugestoes: [continuacao] })
      : decidirSaida(reconhecerPergunta(t, contexto));
    adicionar({ papel: "usuario", texto: t });
    if (saida.tipo === "nada") {
      // Sobrou nada para ler (só emoji, pontuação ou outra escrita): o campo já
      // limpou, então a tela diz o que fazer, sem gastar (ajuste 1 da revisão).
      adicionar({ papel: "jarvas", tipo: "sem_palavras", texto: FRASE_SEM_PALAVRAS });
    } else if (saida.tipo === "cumprimento") {
      adicionar({ papel: "jarvas", tipo: "cumprimento", texto: frasesDoCumprimento[saida.variante] ?? frasesDoCumprimento.saudacao });
    } else if (saida.tipo === "sugestoes") {
      adicionar({ papel: "jarvas", tipo: "sugestoes", sugestoes: saida.sugestoes, pergunta: t });
      void contarUsoDoPainel("sugestao", saida.sugestoes[0].id);
    } else if (saida.tipo === "entendi") {
      // Resposta direta (desligada nesta rodada): mostra o que entendeu e guarda
      // as outras opções para o "Não era isso?".
      const item = perguntaDoCatalogo(saida.resposta.id);
      const r = montarResposta(item, { retrato: retrato.dados, leituraDoRetrato: retrato.estado === "parado" ? "carregando" : retrato.estado, chavePeriodo: saida.resposta.chavePeriodo, insights, comandas, assuntos: todosOsAssuntos });
      adicionar({ papel: "jarvas", tipo: "entendi", entendido: saida.resposta.rotulo, texto: r.texto, destino: r.destino, alternativas: saida.alternativas, pergunta: t });
      setUltima({ id: saida.resposta.id, chavePeriodo: saida.resposta.chavePeriodo, produto: saida.resposta.produto ?? null });
    } else if (saida.tipo === "recusa") {
      adicionar({ papel: "jarvas", tipo: "recusa", texto: FRASE_RECUSA_LOCAL, pergunta: t });
      void contarUsoDoPainel("recusa");
    } else {
      adicionar({ papel: "jarvas", tipo: "confirmacao", pergunta: t });
    }
  }

  /** "Não era isso?" da resposta direta: mostra as outras opções. */
  function naoEraIsso(uid, mensagem) {
    resolver(uid);
    adicionar({ papel: "jarvas", tipo: "sugestoes", sugestoes: mensagem.alternativas ?? [], pergunta: mensagem.pergunta });
  }

  /** "Nenhuma destas" e "Era sobre o seu negócio?": pede a confirmação antes de gastar. */
  function oferecerIA(uid, pergunta) {
    if (travado) return;
    resolver(uid);
    adicionar({ papel: "jarvas", tipo: "confirmacao", pergunta });
  }

  function desistirDaIA(uid) {
    resolver(uid, { cancelada: true });
  }

  async function perguntarIA(pergunta) {
    if (travado || perguntando) return;
    const doPedido = pessoaAtual.current;
    setPerguntando(true);
    const r = await perguntarAoJarvas(pergunta, historicoParaIA(mensagens));
    if (pessoaAtual.current !== doPedido) return;
    setPerguntando(false);
    if (r.error) {
      if (r.status === 429) {
        recusasPeloLimite.current += 1;
        setRecusaPeloLimite({ limite: recusaDoPlanoSemPerguntas(r.error) ? 0 : null });
      }
      adicionar({ papel: "jarvas", tipo: "erro", texto: r.error, pergunta, podeTentar: podeTentarDeNovo({ status: r.status, mensagem: r.error }) });
      return;
    }
    adicionar({ papel: "jarvas", tipo: "ia", texto: r.resposta ?? "Não consegui responder agora.", pergunta });
    // O número da função vale; sem ele, não se inventa um.
    setCota((c) => (r.restantes === null || r.restantes === undefined
      ? { ...c, estado: c.estado === "ok" ? "desconhecido" : c.estado, restantes: null }
      : { ...c, estado: "ok", liberado: true, restantes: r.restantes }));
  }

  function confirmarIA(uid, pergunta) {
    if (travado || perguntando) return;
    resolver(uid);
    perguntarIA(pergunta);
  }

  function tentarDeNovo(uid, pergunta) {
    if (travado || perguntando) return;
    resolver(uid);
    perguntarIA(pergunta);
  }

  function escolherPeriodo(id) {
    if (PERIODOS_DO_MENU.some((p) => p.id === id) && id !== periodo) setPeriodo(id);
  }

  return {
    // menu
    assuntos,
    assunto: assuntoAtivo,
    escolherAssunto: setAssunto,
    periodos: PERIODOS_DO_MENU,
    periodo,
    escolherPeriodo,
    usaPeriodo: doAssunto.some((c) => c.periodo === "usa"),
    perguntasDoMenu,
    estadoDosNumeros: retrato.estado,
    recarregarNumeros: carregarRetrato,
    tocarPergunta,
    // tutoriais
    tutoriais,
    abrirTutorial,
    // conversa
    mensagens,
    perguntando,
    enviarTexto,
    escolherSugestao,
    naoEraIsso,
    oferecerIA,
    desistirDaIA,
    confirmarIA,
    tentarDeNovo,
    // pergunta paga
    travado,
    fraseDaTrava,
    textoDaConfirmacao: textoDaConfirmacao(cota.estado === "ok" ? cota : null),
  };
}
