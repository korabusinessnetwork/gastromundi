import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { OfflineContext } from "./OfflineContext";
import { useSessao } from "./SessaoContext";
import { useFuncaoEstavel } from "@/hooks/useFuncaoEstavel";
import { useStatusRede } from "@/hooks/useStatusRede";
import { filaOffline, contarPendenciasFiscais, assinarFilaOffline } from "@/lib/offline/filaApp";
import { vendasGuardadasDaFila, uidsParaLiberar, contarOpsGuardadas } from "@/features/caixa/regras/descontoNoBanco";
import { trocarClienteNaFila } from "@/features/caixa/regras/clienteDaVendaGuardada";
import { resumoDaEspera, pendenciasDaSessao, cargoQueOBancoLe, ENTRAR_DE_NOVO_NESTE_APARELHO } from "@/features/caixa/regras/esperaDaFila";
import { estabelecimentoDoToken } from "@/lib/tokenSessao";
import { lerCargoDoTokenLocal, lerContaDoTokenLocal, lerTokenAuthLocal, tokenDeOutraConta, tokenLocalDoEstabelecimento } from "@/utils/session";

/**
 * Dono do estado offline (tarefa 2.9 do plano de refatoração): se há rede, se
 * a última carga abriu sem internet, quantas operações esperam na fila local,
 * as notas fiscais pendentes, e a porta para enfileirar.
 *
 * Fica por fora de todos os outros provedores: catálogo, comandas e caixa
 * enfileiram por `useOffline()`. A DRENAGEM da fila não mora aqui, porque ela
 * reenvia operações de todos os assuntos; ela fica na coordenação do
 * `AppProvider`, que atualiza o contador pelo canal interno `useOfflineCarga()`.
 *
 * "Recarregar os dados" é a carga da coordenação: chega por `recarregarRef`.
 *
 * Rodada 235: este provedor é montado de novo a cada saída, mas a fila não mora
 * aqui (mora em `@/lib/offline/filaApp`) e nada dela se perde. O que ainda estava
 * a caminho quando a pessoa saiu termina no provedor antigo: ele enfileira com o
 * estabelecimento DELE, e pede a releitura ao que está na tela (`relerFilaRef`).
 */
const OfflineCargaContext = createContext(null);

export function useOfflineCarga() {
  const ctx = useContext(OfflineCargaContext);
  if (!ctx) throw new Error("useOfflineCarga deve ser usado dentro de <OfflineProvider>");
  return ctx;
}

export function OfflineProvider({ tenantIdRef, recarregarRef, relerFilaRef, children }) {
  const redeOnline = useStatusRede();
  // Quem está logado. O estabelecimento da sessão é o do token (`tenantIdRef`),
  // o mesmo com que a fila carimba cada op e o reenvio filtra; o login e o
  // logout gravam o ref junto com o `currentUser`, e é a troca do
  // `currentUser` que redesenha este provedor e o lê de novo. O `tenant` da
  // sessão não serve aqui: ele vem da carga e continua o do estabelecimento
  // anterior até a carga do novo terminar.
  const { currentUser } = useSessao();
  const tenantDaSessao = currentUser ? (tenantIdRef.current ?? null) : null;
  // O estabelecimento de quem usou ESTE provedor. A venda cuja gravação falha
  // depois da saída ainda é dele: com o ref do app, ela sairia sem carimbo (e
  // nunca subiria) ou com o carimbo de quem entrou em seguida, e a venda paga de
  // um estabelecimento entraria no caixa do outro.
  const montadoRef = useRef(true);
  useEffect(() => {
    montadoRef.current = true;
    return () => { montadoRef.current = false; };
  }, []);
  const ultimoTenantRef = useRef(null);
  if (tenantDaSessao) ultimoTenantRef.current = tenantDaSessao;
  const ultimaContaRef = useRef(null);
  if (currentUser?.auth_id) ultimaContaRef.current = currentUser.auth_id;
  // Ajuste final: o estabelecimento do token guardado, lido na hora. Enquanto a
  // abertura não responde (ou se ela falha), o `tenantIdRef` é desconhecido sem
  // ninguém ter saído: vale o do token, se a conta dele é a de quem está aqui.
  const viuTokenRef = useRef(false);
  const estabelecimentoNoNavegador = () => {
    const doToken = estabelecimentoDoToken(lerTokenAuthLocal());
    if (!doToken) return null;
    viuTokenRef.current = true;
    if (!ultimoTenantRef.current && ultimaContaRef.current && lerContaDoTokenLocal() === ultimaContaRef.current) {
      ultimoTenantRef.current = doToken;
    }
    return doToken;
  };
  estabelecimentoNoNavegador();
  const carimbo = () => {
    estabelecimentoNoNavegador();
    return (montadoRef.current ? tenantIdRef.current : null) ?? ultimoTenantRef.current;
  };
  // Ajuste 1 da rodada 235: o evento do Jarvas e a atividade vão com o login
  // guardado na hora. Quem os grava depois de esperar o banco pergunta antes se
  // esse login ainda é do estabelecimento deste provedor: a venda de quem saiu,
  // confirmada só agora, não é registrada no de quem entrou.
  // Sem token, a resposta depende de já ter havido um: se havia e sumiu, alguém saiu
  // por outra aba, e a gravação iria como visitante. O navegador que nunca deixou
  // lê-lo segue como sempre foi. Já o token desta mesma conta sem estabelecimento é
  // o servidor tirando o acesso (o cadastro foi desativado): a gravação vai ao banco,
  // que a recusa na hora. Na fila, ela subiria com o login do próximo a entrar.
  const aindaNesteEstabelecimento = () => {
    const doNavegador = estabelecimentoNoNavegador();
    if (doNavegador) return doNavegador === carimbo();
    const conta = lerContaDoTokenLocal();
    return montadoRef.current && (!viuTokenRef.current || (conta !== null && conta === ultimaContaRef.current));
  };
  // Ajuste da revisão: quem vai GRAVAR (dinheiro, estoque, a planilha importada)
  // depois de qualquer espera pergunta isto antes. Depois da saída, o login
  // guardado tem de ser o de quem pediu: o de outro estabelecimento gravaria no
  // caixa dele, e o do garçom que entrou depois do caixa teria a venda já paga
  // recusada pelo banco. Com outra pessoa aqui, a venda vai para a fila, que
  // espera quem possa gravá-la.
  const aindaComQuemPediu = () => {
    if (!aindaNesteEstabelecimento()) return false;
    const doNavegador = lerContaDoTokenLocal();
    return montadoRef.current || !doNavegador || !ultimaContaRef.current || doNavegador === ultimaContaRef.current;
  };
  // A última carga de dados não alcançou o banco e o app seguiu com o que
  // estava salvo neste computador (o snapshot). É um sinal DIFERENTE do
  // `redeOnline`: `navigator.onLine` só sabe se a placa de rede deste aparelho
  // está de pé, e o caso comum do restaurante é justamente o outro, roteador
  // ligado e link do provedor caído. Aí o navegador continua se dizendo online
  // enquanto nenhuma leitura chega ao Supabase. Quem precisa separar "o ajuste
  // ainda vem" de "o ajuste não vem mais" (a aba Pedidos sem Internet) tem de
  // olhar os dois sinais, não só o do navegador.
  //
  // Ele se apaga de duas formas: no começo de cada nova carga (bootstrap) e
  // quando este computador reconecta (efeito do evento `online`, mais abaixo).
  const [abriuSemInternet, setAbriuSemInternet] = useState(false);
  const [pendenciasOffline, setPendenciasOffline] = useState(() => filaOffline.tamanho());
  // Notas fiscais que ficaram na fila: a venda saiu, a nota não. Fica visível
  // para o admin/contador em "Notas emitidas": pendência fiscal não pode
  // existir em silêncio.
  const pendenciasFiscais = useMemo(
    () => contarPendenciasFiscais(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pendenciasOffline],
  );
  // Rodada 210 (TD036, quarta parte): vendas que o banco recusou por um motivo
  // que só uma pessoa resolve (o desconto sem autorização, da aba aberta antes
  // da atualização). Ficam guardadas na fila, deste estabelecimento, com o
  // aviso no caixa. A lista é relida depois de cada passada do reenvio, ao
  // liberar uma delas, e quando o login ou o estabelecimento da sessão muda.
  const lerVendasGuardadas = () => vendasGuardadasDaFila(filaOffline.listar(), tenantIdRef.current);
  const [vendasGuardadas, setVendasGuardadas] = useState(lerVendasGuardadas);
  // A-01 da revisão de segurança da rodada 210: o caixa de A sai e alguém de B
  // entra na mesma aba. Nem o logout nem o login reliam a lista, e o reenvio
  // só roda depois da carga: durante a carga de B, o aviso mostrava a venda
  // guardada de A e deixava digitar a senha. Agora são três camadas: a lista
  // exposta mostra só as do estabelecimento da sessão (conferido a cada
  // desenho, sem esperar releitura), a lista é relida quando o login ou o
  // estabelecimento muda, e o liberar recusa a venda de outro estabelecimento.
  const logado = Boolean(currentUser);
  const vendasDaSessao = useMemo(
    () => (logado ? vendasGuardadas.filter((v) => (v.tenant ?? null) === tenantDaSessao) : []),
    [vendasGuardadas, tenantDaSessao, logado],
  );
  // Tudo o que está guardado (a venda e o que espera por ela), para o
  // indicador "Enviando pedidos guardados" não contar o que não está saindo.
  const [opsGuardadas, setOpsGuardadas] = useState(() => contarOpsGuardadas(filaOffline.listar()));
  // Rodada 212 (TD050): a fila como estava na última releitura, para contar o
  // que espera (a mensalidade, ou alguém que grave a venda) com o cargo e o
  // estabelecimento de quem está logado agora.
  const [opsDaFila, setOpsDaFila] = useState(() => filaOffline.listar());
  const atualizarVendasGuardadas = () => {
    const ops = filaOffline.listar();
    setVendasGuardadas(lerVendasGuardadas());
    setOpsGuardadas(contarOpsGuardadas(ops));
    setOpsDaFila(ops);
  };
  const relerFila = () => {
    setPendenciasOffline(filaOffline.tamanho());
    atualizarVendasGuardadas();
  };
  // O provedor que está na tela é quem relê a fila, mesmo quando quem mexeu nela
  // foi um envio que começou no anterior.
  const relerFilaDaquiRef = useRef(relerFila);
  const relerRef = relerFilaRef ?? relerFilaDaquiRef;
  useLayoutEffect(() => { relerRef.current = relerFila; });
  // O estabelecimento que o reenvio achou bloqueado pela mensalidade (o banco
  // disse), ou null. Vale só para a sessão do mesmo estabelecimento: quem entra
  // de outro não vê o aviso, e a próxima passada confere de novo.
  const [mensalidadeBloqueadaDe, setMensalidadeBloqueadaDe] = useState(null);
  // O cargo que o banco lê, o do token guardado (ajuste 1 da revisão), com o da
  // aba de reserva: o mesmo com que o reenvio decide o que espera. Só o do token
  // do estabelecimento da sessão (ajuste 2). Exposto para o aviso das vendas
  // guardadas decidir pelo mesmo cargo que a fila.
  const cargoDaSessao = cargoQueOBancoLe(lerCargoDoTokenLocal(tenantDaSessao), currentUser?.role);
  // O login guardado neste navegador é o do estabelecimento da sessão? Sem ele a
  // fila não envia nada (ajuste 2 da revisão): o indicador diz que tudo espera
  // alguém deste estabelecimento entrar de novo, e o aviso das vendas guardadas
  // não oferece ação que a fila não faria (integração da rodada 212).
  const loginDaSessao = logado && tokenLocalDoEstabelecimento(tenantDaSessao);
  const esperaDaFila = useMemo(
    () => (logado
      ? resumoDaEspera(opsDaFila, {
        tenant: tenantDaSessao,
        cargo: cargoDaSessao,
        mensalidadeBloqueada: mensalidadeBloqueadaDe !== null && mensalidadeBloqueadaDe === tenantDaSessao,
        loginDaSessao,
      })
      : resumoDaEspera([], {})),
    [opsDaFila, tenantDaSessao, cargoDaSessao, mensalidadeBloqueadaDe, logado, loginDaSessao],
  );
  // O que a sessão tem para mandar (ajuste 1 da revisão): só o do estabelecimento
  // dela e não guardado. A op de outro estabelecimento, ou sem carimbo, não sai
  // nesta sessão e não pode aparecer como "enviando" nem esconder o aviso.
  const pendenciasDaSessaoAtual = useMemo(
    () => (logado ? pendenciasDaSessao(opsDaFila, tenantDaSessao) : 0),
    [opsDaFila, tenantDaSessao, logado],
  );
  // A fila mora no IndexedDB (F021 fatia 2), que responde depois do primeiro
  // render: o `useState` acima leu o espelho ainda vazio. Quando a hidratação
  // traz o que ficou da sessão anterior, o número chega por aqui.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => assinarFilaOffline(() => relerFila()), []);

  // Trocou quem está logado ou o estabelecimento da sessão (inclusive no
  // logout, que zera os dois): a lista é relida com o estabelecimento novo, e a
  // marca da mensalidade cai (ajuste 1 da revisão): a pergunta é refeita na
  // primeira passada que tiver o que mandar, e até lá o indicador não afirma
  // uma mensalidade que pode já estar paga, escondendo, por exemplo, que falta
  // o caixa entrar.
  // A comparação é feita a cada desenho confirmado, com a última chave
  // guardada aqui, e não por lista de dependências: o estabelecimento vem de
  // um ref, e ao restaurar a sessão o ref muda num desenho que o React pode
  // descartar, guardando as dependências novas sem rodar o efeito. Era o que
  // deixava a venda guardada fora do aviso ao recarregar sem internet.
  const chaveDaSessaoRef = useRef(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- sem lista de propósito (acima); o estado só muda quando a chave muda, então não há ciclo
  useEffect(() => {
    const chave = `${currentUser?.id ?? ""}|${tenantDaSessao ?? ""}`;
    if (chaveDaSessaoRef.current === chave) return;
    chaveDaSessaoRef.current = chave;
    setMensalidadeBloqueadaDe(null);
    relerFila();
  });

  // O carimbo conta o que aconteceu na ÚLTIMA carga, e nada relê os dados
  // sozinho depois. Se ele nunca se apagasse, a tela seguiria afirmando no
  // presente que o estabelecimento está sem internet com a conexão já de
  // volta, e escondendo o botão "Recarregar a tela", que nessa hora é
  // justamente o que resolve. Quando este computador reconecta, o navegador
  // avisa (mesmo evento que o `redeOnline` já escuta) e o carimbo cai.
  //
  // O aviso só existe quando é ESTE aparelho que perde e recupera a rede.
  // Link do provedor que volta sem o computador ter caído não emite evento
  // nenhum: nesse caso quem apaga o carimbo é uma pessoa, pedindo a carga de
  // novo pela tela (`recarregarDadosDoEstabelecimento`). Nada aqui tenta
  // sozinho de tempos em tempos.
  useEffect(() => {
    const aoVoltarAConexao = () => setAbriuSemInternet(false);
    window.addEventListener("online", aoVoltarAConexao);
    return () => window.removeEventListener("online", aoVoltarAConexao);
  }, []);

  // Enfileira uma operação para reenvio quando a internet voltar e atualiza o
  // contador do badge. Carimba a op com o tenant da sessão (JWT). No dreno,
  // ops de outro tenant são puladas e preservadas (isolamento em origem
  // compartilhada). Ver fila.js.
  const enfileirarOffline = (op) => {
    const tamanho = filaOffline.enfileirar({ ...op, __tenant: carimbo() });
    if (!montadoRef.current) { relerRef.current(); return; }
    setPendenciasOffline(tamanho);
    // A contagem da sessão e da espera vem desta cópia da fila.
    setOpsDaFila(filaOffline.listar());
  };

  // A venda guardada que um gerente autorizou volta a subir na próxima passada
  // do reenvio (quem chama dispara a passada), e com ela a receita e a nota que
  // esperavam por ela (ajuste 1 da revisão). Venda de outro estabelecimento não
  // sai da guarda por esta sessão (A-01 da revisão de segurança).
  const liberarVendaGuardada = (uid) => {
    for (const u of uidsParaLiberar(filaOffline.listar(), uid, tenantIdRef.current)) filaOffline.atualizarPorUid(u, { retida: null });
    atualizarVendasGuardadas();
  };

  // Rodada 317: a venda parada porque o cliente dela foi excluído volta a subir sem
  // ele, ou, no fiado, com o cliente escolhido no aviso. A troca fica gravada na fila
  // antes de qualquer envio, numa gravação só: se a internet cair, a venda sobe
  // sozinha depois, com o mesmo id. O toque repetido e a outra aba não acham mais a
  // venda guardada e não mudam nada. É uma decisão de quem está aqui: com o login
  // deste navegador trocado, por outro estabelecimento ou por outra pessoa, nada muda.
  // Ajuste da revisão: a busca de cliente do quadro pergunta o mesmo, na hora. Ela vai
  // com o login do navegador, e o de outro estabelecimento listaria os clientes dele.
  const loginEhODaTela = () => montadoRef.current && Boolean(currentUser)
    && tokenLocalDoEstabelecimento(tenantIdRef.current) && !tokenDeOutraConta();
  const trocarClienteDaVendaGuardada = (uid, clienteId = null) => {
    if (!loginEhODaTela()) return { error: ENTRAR_DE_NOVO_NESTE_APARELHO };
    const mudancas = trocarClienteNaFila(filaOffline.listar(), uid, tenantIdRef.current, {
      clienteId, quem: { usuario: currentUser.username, nome: currentUser.name },
    });
    if (mudancas) filaOffline.atualizarVarios(mudancas);
    atualizarVendasGuardadas();
    return { error: null };
  };

  const enfileirarOfflineEstavel = useFuncaoEstavel(enfileirarOffline);
  const recarregarDadosEstavel   = useFuncaoEstavel(() => recarregarRef.current());
  const liberarVendaGuardadaEstavel = useFuncaoEstavel(liberarVendaGuardada);
  const trocarClienteDaVendaGuardadaEstavel = useFuncaoEstavel(trocarClienteDaVendaGuardada);
  const loginEhODaTelaEstavel = useFuncaoEstavel(loginEhODaTela);
  const aindaNesteEstabelecimentoEstavel = useFuncaoEstavel(aindaNesteEstabelecimento);
  const aindaComQuemPediuEstavel = useFuncaoEstavel(aindaComQuemPediu);
  const estabelecimentoDaquiEstavel = useFuncaoEstavel(carimbo);

  const valorOffline = useMemo(() => ({
    redeOnline, abriuSemInternet, pendenciasOffline, pendenciasFiscais, vendasGuardadas: vendasDaSessao, opsGuardadas,
    esperaDaFila, pendenciasDaSessao: pendenciasDaSessaoAtual, cargoDaSessao, loginDaSessao,
    enfileirarOffline: enfileirarOfflineEstavel,
    recarregarDadosDoEstabelecimento: recarregarDadosEstavel,
    liberarVendaGuardada: liberarVendaGuardadaEstavel,
    trocarClienteDaVendaGuardada: trocarClienteDaVendaGuardadaEstavel,
    loginEhODaTela: loginEhODaTelaEstavel,
    aindaNesteEstabelecimento: aindaNesteEstabelecimentoEstavel,
    aindaComQuemPediu: aindaComQuemPediuEstavel,
    // De quem é o trabalho deste provedor, mesmo depois de a pessoa sair.
    estabelecimentoDaqui: estabelecimentoDaquiEstavel,
  }), [redeOnline, abriuSemInternet, pendenciasOffline, pendenciasFiscais, vendasDaSessao, opsGuardadas, esperaDaFila,
    pendenciasDaSessaoAtual, cargoDaSessao, loginDaSessao, enfileirarOfflineEstavel, recarregarDadosEstavel, liberarVendaGuardadaEstavel, trocarClienteDaVendaGuardadaEstavel, loginEhODaTelaEstavel, aindaNesteEstabelecimentoEstavel, aindaComQuemPediuEstavel, estabelecimentoDaquiEstavel]);

  // ── Carga e dreno (só o AppProvider chama) ──────────────────────
  const valorCarga = useMemo(() => ({
    definirAbriuSemInternet: setAbriuSemInternet,
    // O fim de uma passada do reenvio, que pode ser a de quem já saiu: quem
    // atualiza o contador e o aviso é o provedor que está na tela.
    definirPendencias: () => relerRef.current(),
    definirMensalidadeBloqueada: setMensalidadeBloqueadaDe,
  }), [relerRef]);

  return (
    <OfflineCargaContext.Provider value={valorCarga}>
      <OfflineContext.Provider value={valorOffline}>
        {children}
      </OfflineContext.Provider>
    </OfflineCargaContext.Provider>
  );
}
