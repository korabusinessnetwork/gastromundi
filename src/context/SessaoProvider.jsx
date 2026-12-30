import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { SessaoContext } from "./SessaoContext";
import { comPermissoesDoCargo, getPermissions, mesclarPermissoes, montarMapaCargos, ROLES } from "@/constants/roles";
import { useIsMobile } from "@/utils/hooks";
import { obterSessaoAuth, entrarComSenha, sairDoAuth, aoMudarSessaoAuth, naoPedirComoVisitante } from "@/features/sessao/dados/auth";
import { useInatividade } from "@/features/sessao/hooks/useInatividade";
import {
  buscarUsuarioAtivoPorAuth, criarUsuario, atualizarUsuario, excluirUsuario, salvarPermissoesDoCargo, listarPermissoesDosCargos
} from "@/features/sessao/dados/usuarios";
import { recusadaPorPermissao } from "@/features/sessao/regras/recusaDePermissao";
import { cadastroRelidoSemMatriz } from "@/features/sessao/regras/meuCadastroRelido";
import { moduloHabilitado, addonHabilitado } from "@/features/tenant/dados/tenant";
import { emailDoLogin } from "@/lib/tenantSlug";
import { estabelecimentoDoToken } from "@/lib/tokenSessao";
import { consultarBloqueio, registrarFalha, registrarSucesso } from "@/features/sessao/dados/loginTentativas";
import { ehConsoleHost } from "@/features/console/regras/consoleHost";
import { ehApexInstitucional } from "@/features/apex/regras/apex";
import { paginaSemLogin } from "@/features/sessao/regras/paginaSemLogin";
import { servidorNaoRespondeu } from "@/features/sessao/regras/servidorNaoRespondeu";
import { gerarVariaveisTema, aplicarVariaveisTema, limparVariaveisTema, aplicarTituloDocumento, nomeExibicaoTenant, logoUrlTenant } from "@/lib/tema";
import { layoutDoTema, varianteDoHorario, temTrocaAutomatica, variaveisDoLayout, msAteProximaTroca } from "@/layouts";
import { salvarBrandingCache } from "@/lib/brandingCache";
import { logAction } from "@/features/auditoria/dados/logger";
import { vaiParaOHistorico } from "@/features/auditoria/regras/historicoDoOperador";
import { sanitizeInput } from "@/utils/crypto";
import { isErroDeRede } from "@/lib/offline/rede";
import { reportarInconsistencia, setTenantObservabilidade } from "@/lib/observabilidade";
import { separarCampos, COLUNAS_ESCRITA_USERS } from "@/lib/camposPermitidos";
import AvisoSessao from "@/components/shared/AvisoSessao";
import AvisoAcessoMudado from "@/features/usuarios/componentes/AvisoAcessoMudado";
import { avisoDoAcessoMudado, ACESSO_DESLIGADO } from "@/features/usuarios/regras/acessoMudado";
import { guardarAvisoDeAcesso, avisoDeAcessoQueVolta, esquecerAvisoDeAcesso } from "@/features/usuarios/regras/avisoDeAcessoGuardado";
import {
  saveSession, loadSession, clearSession, lerSessao, tokenDeOutraConta, atualizarUsuarioSessao, msRestantesDaSessao, esquecerTokenAuthLocal, lerTokenAuthLocal, lerContaDoTokenLocal, tokenLocalDoEstabelecimento, marcarSaida, esquecerSaida, saidaPelaMetade, aoSairEmOutraAba, perfilInativoConfirmado, outraAbaEmUso, esquecerAtividade, getAttempts, setAttempts, clearAttempts, MAX_ATTEMPTS, LOCKOUT_MS, AVISO_INATIVIDADE_MS
} from "@/utils/session";
import { useFuncaoEstavel } from "@/hooks/useFuncaoEstavel";
import { tokenDoCaptcha } from "@/lib/captcha";
import { limparCopiaAoSair, lerSnapshot } from "@/lib/offline/snapshot";
import { pausarTempoReal, retomarTempoReal } from "@/lib/dados/tempoReal";
import { filaOffline, prontoOffline } from "@/lib/offline/filaApp";
import { CHAVE_COPIA_GRUPOS_DE_ESCOLHA } from "@/features/cardapio/dados/copiaDosGruposDeEscolha";
import { CHAVE_COPIA_CHAVE_PIX } from "@/features/caixa/dados/chavePix";
import { definirFusoDoEstabelecimento } from "@/utils/datas";
import { esquecerEmissaoFiscal } from "@/features/fiscal/dados/fiscal";

const SEM_SERVIDOR = "Não conseguimos falar com o servidor. Confira a internet e tente de novo.";
const ERRO_CAPTCHA = "Não conseguimos confirmar que você não é um robô. Tente de novo.";
const SAIU_DURANTE_O_LOGIN = "A sessão foi encerrada em outra aba. Entre de novo.";
const CADASTRO_NAO_LIDO = "Não conseguimos ler o seu cadastro agora. Confira a internet e tente de novo.";
// A edição de usuário que não pode ir ao banco (ajuste da revisão da rodada 297).
const LOGIN_NAO_MUDA = { code: "login_nao_muda", message: "O login não muda depois de criado. Para outro login, crie outro usuário." };
const NADA_A_GRAVAR = { code: "nada_a_gravar", message: "Nada para gravar nesta edição." };
const SEM_CONTA_DE_ACESSO = {
  code: "sessao_mudou",
  message: "O funcionário foi cadastrado sem a conta de acesso, porque a sessão mudou. Exclua o cadastro e faça de novo.",
};

// Zerar sem trocar o que já está vazio: a página pública e a tela de login
// passam por aqui sem ninguém logado, e não têm por que ser redesenhadas.
const semLinhas = (atual) => (atual.length > 0 ? [] : atual);
const semChaves = (atual) => (Object.keys(atual).length > 0 ? {} : atual);

/**
 * Dono da sessão (tarefa 2.9 do plano de refatoração): quem está logado, a
 * equipe, o estabelecimento (tenant, plano, assinatura, tema), as permissões
 * por cargo, o login, o logout, a inatividade e o teto de 8 horas, e o
 * cadastro de usuários.
 *
 * Fica por fora de todos os outros provedores: catálogo, comandas e caixa
 * leem o usuário logado por `useSessao()`. A CARGA dos dados do
 * estabelecimento não mora aqui, mora na coordenação do `AppProvider`; o
 * login e a restauração da sessão a disparam por `carregarRef`, e ela devolve
 * equipe, estabelecimento e permissões pelo canal interno `useSessaoCarga()`.
 *
 * Toda saída passa por `encerrarSessao` (rodada 235): ela zera o que mora aqui,
 * invalida as respostas que ainda estão a caminho (`acompanharSessao`) e muda
 * `saidas`, a chave com que o `AppProvider` monta do zero os outros provedores.
 */

// O cardápio público e o site da Kora não usam o login do estabelecimento.
const semLoginAqui = () => !ehConsoleHost() && paginaSemLogin(window.location.pathname, ehApexInstitucional());

/** Colunas de `users` que o app lê. A carga e as escritas de usuário usam as mesmas. */
export const COLUNAS_USERS = "id,name,username,role,auth_id,active";

const SessaoCargaContext = createContext(null);

export function useSessaoCarga() {
  const ctx = useContext(SessaoCargaContext);
  if (!ctx) throw new Error("useSessaoCarga deve ser usado dentro de <SessaoProvider>");
  return ctx;
}

// O que a releitura do próprio cadastro pode mudar em quem está logado (rodada 297).
const CAMPOS_DO_MEU_CADASTRO = ["name", "username", "role", "permissoesOverride", "permissions"];

// A edição de um usuário grava o que a criação grava, menos o login: ele não muda
// depois de criado (rodada 297, g16). Mudar só users.username deixava o e-mail da
// conta de acesso no login antigo, e o login novo, mostrado na lista, não entrava
// (ajuste 1 da revisão: a trava fica também aqui, e não só na tela).
const COLUNAS_EDICAO_USERS = COLUNAS_ESCRITA_USERS.filter((coluna) => coluna !== "username");

export function SessaoProvider({ tenantIdRef, carregarRef, permsColunaIndisponivelRef, children }) {
  const [users,       setUsersLocal]       = useState([]);
  const [tenant,          setTenantLocal]         = useState(null); // Fase 1 — camada de comercialização (ADR-005)
  const [rolePermissions, setRolePermissionsLocal] = useState({});
  const [loading,       setLoading]          = useState(true);
  // A matriz por cargo já carregada, para a releitura do próprio cadastro: a
  // escuta da autenticação é montada uma vez e leria a matriz da primeira
  // pintura (ajuste 1 da revisão da rodada 297).
  // `rolePermissions` vazio quer dizer que a matriz do estabelecimento ainda não
  // foi lida: a leitura que dá certo sempre traz todos os cargos
  // (`montarMapaCargos`), e a que falha não vira mais o padrão de fábrica (ajuste
  // da revisão da rodada 297). A tela de Usuários trava a edição da matriz nesse caso.
  // Quem guarda a matriz lida e quem a esquece na saída acertam a referência na
  // hora (`guardarMatriz` e `esquecerMatriz`); o efeito cobre as outras trocas.
  const matrizCarregadaRef = useRef(rolePermissions);
  useLayoutEffect(() => { matrizCarregadaRef.current = rolePermissions; }, [rolePermissions]);
  // A matriz lida junto com o cadastro de quem entra (login e F5) passa a ser a
  // conhecida na hora, e não só na próxima pintura: a carga, logo em seguida, usa
  // esta quando não consegue ler a dela (ajuste da revisão da rodada 297).
  const guardarMatriz = (mapa) => {
    matrizCarregadaRef.current = mapa;
    setRolePermissionsLocal(mapa);
  };
  // A saída esquece a matriz também na hora. Entrar com outra sessão em uso sai
  // dela e carrega o estabelecimento novo sem pintura no meio: a carga que não
  // lesse a matriz dele montaria a lista de usuários com a do anterior (segunda
  // volta do ajuste da revisão da rodada 297).
  const esquecerMatriz = () => {
    matrizCarregadaRef.current = semChaves(matrizCarregadaRef.current);
    setRolePermissionsLocal(semChaves);
  };

  // ── Auth ─────────────────────────────────────────────────────
  // `lerSessao` em vez de `loadSession` porque um inicializador de estado não
  // deve ter efeito colateral: quem apaga a sessão vencida é o efeito de
  // restauração abaixo, que também precisa SABER que ela venceu para derrubar
  // a sessão do Supabase Auth junto. Com uma saída pela metade neste navegador
  // ninguém está logado, nem na primeira pintura. O cardápio público e o site da
  // Kora não abrem a sessão: dividem o token com quem trabalha em outra aba.
  // A guardada por uma versão anterior passa pela regra do cargo (rodada 318).
  const [semLogin] = useState(semLoginAqui);
  const [currentUser,  setCurrentUser]  = useState(() => (semLogin || saidaPelaMetade() ? null : comPermissoesDoCargo(lerSessao().user)));
  // Quem está na tela, e não a sessão guardada na aba: ela vence 8 horas depois do
  // login pelo relógio, e o cronômetro que tira a pessoa daqui não anda com o aparelho
  // dormindo. De layout, para valer antes do primeiro pedido das telas.
  const naTelaRef = useRef(null);
  useLayoutEffect(() => { naTelaRef.current = currentUser; }, [currentUser]);
  useLayoutEffect(() => naoPedirComoVisitante(() => Boolean(naTelaRef.current)), []);

  // ── Saída (rodada 235) ───────────────────────────────────────
  // Muda a cada saída de quem chegou a usar o app. É a chave dos provedores de
  // dado do estabelecimento, no AppContext.
  const [saidas, setSaidas] = useState(0);
  // Muda em toda saída. Quem espera uma resposta guarda o número do começo e
  // confere na volta: a resposta de quem já saiu não é de quem entrou depois.
  const numeroDaSessaoRef = useRef(0);
  const acompanharSessao = useCallback(() => {
    const numero = numeroDaSessaoRef.current;
    return () => numeroDaSessaoRef.current === numero;
  }, []);
  // Quem está usando o app nesta aba. O efeito do provedor roda depois dos
  // efeitos das telas na mesma pintura: a conta que a própria tela de login
  // recusa (a da plataforma no endereço do estabelecimento, a do
  // estabelecimento no Console) já saiu quando ele roda, o número da sessão
  // mudou, e ela não chega a entrar aqui. Ela não usou nada, e remontar ali
  // apagaria da tela o motivo da recusa.
  const usuarioEmUsoRef = useRef(null);
  const sessaoDoDesenho = numeroDaSessaoRef.current;
  useEffect(() => {
    if (sessaoDoDesenho === numeroDaSessaoRef.current) usuarioEmUsoRef.current = currentUser;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só quando muda quem está logado; o número é o do desenho em que ele mudou
  }, [currentUser]);
  // A fila mora no IndexedDB. Antes de ele responder não dá para saber se há
  // venda esperando, e a cópia offline não é apagada às cegas.
  const filaLidaRef = useRef(false);
  useEffect(() => { prontoOffline.then(() => { filaLidaRef.current = true; }); }, []);
  // A saída no servidor que ainda não terminou: ela apaga o token guardado, e o
  // login seguinte espera por ela para não ter o dele apagado junto.
  const saidaNoServidorRef = useRef(null);
  // O token com que o app abriu pela cópia do aparelho, sem o servidor renovar o
  // login. Quando vier o renovado, a tela oferece recarregar (CoordenacaoDaCarga).
  const abriuComTokenRef = useRef(null);
  // A abertura sem internet não leu o cadastro: a sessão seguiu com as permissões
  // guardadas na aba, que podem ser de antes de o administrador mudar o cargo ou a
  // matriz. Quando este aparelho reconecta, o cadastro é relido (ajuste da revisão
  // da rodada 297).
  const cadastroNaoLidoRef = useRef(false);
  const [internetVoltou, setInternetVoltou] = useState(false);
  // A saída automática de outra conta, sem internet, apagou o login que esta aba
  // usava. Ela segue vendendo para a fila, e o indicador diz para entrar de novo.
  const [loginSumiu, setLoginSumiu] = useState(false);
  // tenant_id do JWT da sessão atual — fonte confiável e disponível offline
  // (o `currentUser` de `users` NÃO traz tenant_id). Usado para carimbar e
  // validar os caches locais (snapshot/fila), isolando estabelecimentos que
  // porventura dividam a mesma origem de navegador (preview/IP/apex).

  const isMobile = useIsMobile();

  // Os dois cronômetros de segurança abaixo precisam de um callback com
  // identidade ESTÁVEL: quando ela troca, o efeito remonta e a contagem volta
  // ao zero. O callback antigo dependia de `currentUser`, que troca de
  // identidade a cada refresh da lista de usuários (efeito [users]) — então num
  // turno movimentado os 30 minutos de inatividade nunca chegavam ao fim.
  // O ref sempre aponta para o `logout` da última renderização.
  const logoutRef = useRef(null);
  const logoutCallback = useCallback(() => { logoutRef.current?.(); }, []);
  const sairPeloTetoRef = useRef(null);
  // Aviso 2 minutos antes de a inatividade derrubar a sessão. O callback é
  // estável pela mesma razão do `logoutCallback`: se mudar de identidade, o
  // cronômetro reinicia e ninguém nunca chega aos 30 minutos.
  const [avisoSessaoVisivel, setAvisoSessaoVisivel] = useState(false);
  const aoAvisarSessao = useCallback((visivel) => setAvisoSessaoVisivel(visivel), []);
  // Rodada 300: a frase de quando a releitura do próprio cadastro muda o cargo ou
  // as telas de quem está logado, ou acha o cadastro desligado. A rota tira a
  // pessoa da tela na hora, e a frase de erro da tela que saiu some com ela: o
  // aviso mora aqui, por fora das rotas, e fica até a pessoa tocar em Entendi.
  // Ajuste da revisão: todo fim de sessão o apaga (`encerrarSessao`, com alguém
  // em uso), e não só o Sair e o login: a frase de quem saiu por outra aba ficava
  // na tela de login de quem vem depois. A do cadastro desligado é posta depois
  // do fim da sessão, que é justamente o que ela explica, e fica até o próximo login.
  // Reteste 3 pela tela: o aviso de cargo mudado também fica guardado na aba
  // (avisoDeAcessoGuardado.js), porque o F5 o apagava sem ninguém tocar em Entendi.
  // Volta só para a mesma conta, no mesmo estabelecimento, com o mesmo cargo. O do
  // cadastro desligado não é guardado: a sessão já terminou, e a tela de login é de
  // quem vier depois.
  // Ajuste da revisão do reteste 3, ponto 1: só o aviso que muda o cargo é guardado.
  // O de telas mudadas sem mudar o cargo fica só na tela, como antes: guardado, ele
  // voltava depois do F5 mesmo com o administrador tendo desfeito a mudança, com o
  // menu já inteiro, e só o cargo não diz se a frase ainda é verdade. Ele também tira
  // da aba o de cargo que estava ali: a aba guarda só o aviso de cargo que está na
  // tela, e a renovação seguinte não troca a frase da tela pela de antes.
  // Segundo ajuste da revisão do reteste 3: a aba guarda só a conta, o estabelecimento
  // e o cargo, sem a frase. O que volta dela depois do F5 é só a frase do cargo,
  // montada pelo cargo guardado: a parte do menu vinha da comparação com a tela de
  // antes do F5, e o administrador pode ter mudado as telas antes do F5 (sonda R1).
  const [avisoDeAcesso, setAvisoDeAcesso] = useState(null);
  const mostrarAvisoDeAcesso = (mensagem, quem, { mudouOCargo }) => {
    setAvisoDeAcesso(mensagem);
    if (mudouOCargo) guardarAvisoDeAcesso(quem);
    else esquecerAvisoDeAcesso();
  };
  // O Entendi, o Sair e o login.
  const apagarAvisoDeAcesso = () => {
    setAvisoDeAcesso(null);
    esquecerAvisoDeAcesso();
  };
  // A releitura do cadastro confirma o aviso guardado: o mesmo cargo o traz de
  // volta (ou o deixa como está); outro cargo, outra conta ou outro estabelecimento
  // o tiram da aba. Volta só a frase do cargo, e só para a tela sem frase (a do F5):
  // a frase que já está na tela é a mesma do aviso guardado, e antes do F5 é a inteira,
  // que a renovação sem mudança não troca pela do cargo sozinha.
  const retomarAvisoGuardado = (quem) => {
    const doCargo = avisoDeAcessoQueVolta(quem);
    if (doCargo) setAvisoDeAcesso((naTela) => naTela ?? doCargo);
  };
  // Ajuste da revisão do reteste 3, ponto 2: a abertura sem internet não relê o
  // cadastro, e a sessão segue com a conta e o cargo guardados na aba (kora_session).
  // O aviso guardado volta já na abertura se for dessa conta, desse cargo e do
  // estabelecimento do login: é o cargo com que a tela já está, então nenhuma frase de
  // cargo antigo pisca. Esperar a releitura o escondia por até uma hora com o link do
  // provedor caído, que volta sem o evento "online". A releitura que vier depois troca
  // ou tira o aviso, como em qualquer releitura.
  const retomarAvisoDaSessaoDaAba = () => {
    const { user } = lerSessao();
    if (user) retomarAvisoGuardado({ conta: user.auth_id, estabelecimento: tenantIdRef.current, cargo: user.role });
  };
  useInatividade(currentUser ? (currentUser.id ?? currentUser.username) : null, logoutCallback, aoAvisarSessao);

  // Teto absoluto da sessão: 8 horas contadas do login. O `lerSessao` só é
  // consultado ao carregar a página, então numa aba aberta o turno inteiro — o
  // caso normal do PDV — o teto nunca chegava a valer. Aqui ele corre em
  // memória e desloga na hora. Depende do `id`, não do objeto, para que o
  // refresh da lista de usuários não reagende nada.
  useEffect(() => {
    if (!currentUser) return;
    const restante = msRestantesDaSessao();
    if (restante === null) return;
    if (restante === 0) { sairPeloTetoRef.current?.(); return; }
    const t = setTimeout(() => sairPeloTetoRef.current?.(), restante);
    return () => clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- o prazo da sessão recomeça só quando muda quem está logado, não a cada atualização dos dados do mesmo usuário
  }, [currentUser?.id]);

  // D-19: a cópia offline do estabelecimento sai junto, se a fila estiver vazia.
  // Rodada 195: a cópia das opções de escolha do celular segue a mesma regra, e
  // a da chave Pix também (ajuste da revisão da rodada 235).
  // Rodada 235: quando a saída é porque outra aba entrou em outro
  // estabelecimento, a cópia que está no navegador já pode ser a dele, e fica.
  const apagarCopias = (fica) => {
    if (!filaLidaRef.current) return;
    for (const chave of [undefined, CHAVE_COPIA_GRUPOS_DE_ESCOLHA, CHAVE_COPIA_CHAVE_PIX]) {
      try {
        if (fica(chave)) continue;
        limparCopiaAoSair(window.localStorage, filaOffline.tamanho(), chave);
      } catch { /* sem storage: nada a apagar */ }
    }
  };
  const limparCopiasOffline = (deQuemSaiu) => {
    const doNavegador = estabelecimentoDoToken(lerTokenAuthLocal());
    apagarCopias((chave) => doNavegador && doNavegador !== deQuemSaiu && lerSnapshot(window.localStorage, doNavegador, chave));
  };
  // Enquanto o servidor não responde, o token de quem saiu continua guardado, e a
  // leitura que já estava a caminho (a chave Pix, em Configurações) guarda a cópia
  // de novo. No fim da saída, só a dele sai (segundo ajuste da revisão).
  const apagarCopiasQueVoltaram = (deQuemSaiu) =>
    apagarCopias((chave) => !lerSnapshot(window.localStorage, deQuemSaiu, chave));

  // O token guardado é de outra conta, e alguém usou o sistema com ela, em outra aba,
  // nos últimos 30 minutos.
  const outraContaEmUso = () => tokenDeOutraConta() && outraAbaEmUso(lerContaDoTokenLocal());

  // O caminho único da saída: o botão Sair, a inatividade, o teto de 8 horas,
  // o SIGNED_OUT e a saída feita em outra aba, e a sessão que a abertura do app
  // descobre morta. Só mexe neste navegador; avisar o servidor é do `logout`.
  // `outraAbaSegue`: a da mesma conta continua trabalhando. A cópia do aparelho fica
  // para ela, e também para a outra conta do mesmo estabelecimento que entrou em outra aba.
  const encerrarSessao = ({ outraAbaSegue = false } = {}) => {
    const emUso = Boolean(usuarioEmUsoRef.current);
    const deQuemSaiu = tenantIdRef.current;
    const copiaFica = outraAbaSegue || (outraContaEmUso() && tokenLocalDoEstabelecimento(deQuemSaiu));
    usuarioEmUsoRef.current = null;
    numeroDaSessaoRef.current += 1;
    // Rodada 193 (C9): o estabelecimento da sessão sai aqui, e não só no
    // SIGNED_OUT. Sem internet o `signOut` falha antes de avisar SIGNED_OUT, e
    // o ref ficava com o estabelecimento de quem saiu: na tela de login, o
    // dreno da fila não pulava nada e mandava tudo sem token.
    tenantIdRef.current = null;
    abriuComTokenRef.current = null;
    cadastroNaoLidoRef.current = false;
    setInternetVoltou(false);
    setLoginSumiu(false);
    naTelaRef.current = null;
    setCurrentUser(null);
    clearSession();
    // O aviso guardado é da sessão que terminou, com ou sem alguém em uso.
    esquecerAvisoDeAcesso();
    esquecerAtividade();
    setUsersLocal(semLinhas);
    setTenantLocal(null);
    esquecerMatriz();
    setAvisoSessaoVisivel(false);
    // O aviso de acesso mudado era de quem saiu (ajuste da revisão da rodada 300).
    // Sem ninguém em uso a sessão já tinha terminado: o SIGNED_OUT da saída do
    // cadastro desligado chega depois do aviso dele, e não o apaga.
    if (emUso) setAvisoDeAcesso(null);
    // A carga de quem saiu não desliga mais o loading (a resposta dela é
    // descartada), e a tela de login não pode ficar em "Conectando...".
    setLoading(false);
    // O que é do estabelecimento e mora fora do React. O que é do aparelho (a
    // impressora, o Kora Printer, o id do aparelho) fica.
    definirFusoDoEstabelecimento(null);
    setTenantObservabilidade(null);
    esquecerEmissaoFiscal();
    // Antes de montar do zero: o token de quem saiu ainda pode estar guardado
    // (o servidor não confirmou), e os provedores novos abririam os canais dele.
    const chegouAoVivo = pausarTempoReal();
    if (emUso && !copiaFica) limparCopiasOffline(deQuemSaiu);
    // Sem ninguém em uso não há o que limpar, e montar de novo apagaria o motivo
    // da recusa na tela de login. A não ser que algo já tenha chegado ao vivo.
    if (emUso || chegouAoVivo) setSaidas((n) => n + 1);
  };

  // O que autoriza qualquer leitura no banco é o token do Supabase, no
  // localStorage deste navegador. Sem internet ou com o servidor fora, o
  // `signOut` devolve { error } e sai ANTES de apagar o token: o próximo
  // carregamento usaria o refresh token para religar a sessão sem pedir
  // senha, e num PDV compartilhado isso é o próximo turno entrando como o
  // anterior. Então, se o servidor não confirmou, apagamos na mão.
  // E enquanto ele não responde, a marca de saída garante o mesmo para quem
  // recarregar ou fechar a página: a abertura que a encontra apaga o token.
  const sairNoServidor = (deQuemSaiu = null, { automaticaDe = null, soEsteNavegador = false } = {}) => {
    marcarSaida({ automaticaDe });
    const saida = sairDoAuth({ soEsteNavegador }).catch((error) => ({ error })).then(({ error }) => {
      if (error) esquecerTokenAuthLocal();
      esquecerSaida();
      if (deQuemSaiu) apagarCopiasQueVoltaram(deQuemSaiu);
      return { error: error ?? null };
    });
    saidaNoServidorRef.current = saida;
    return saida;
  };

  // O teto de 8 horas é desta aba, e ninguém clicou em Sair: com outra aba da mesma
  // conta em uso, só esta sai. Apagar o token levaria a outra ao login no meio do
  // trabalho, e sem internet não dá para entrar de novo (segundo ajuste da revisão da
  // rodada 235). A inatividade não precisa disto: ela só vence quando nenhuma aba foi
  // usada (`useInatividade`).
  const soEstaAbaSai = () => {
    if (!outraAbaEmUso()) return false;
    encerrarSessao({ outraAbaSegue: true });
    return true;
  };

  // O login com que o app abriu pela cópia foi renovado: o banco já responde a quem
  // está aqui, e a tela pode estar atrás do que os outros aparelhos fizeram.
  const conferirRenovacao = () => {
    const guardado = lerTokenAuthLocal();
    if (!abriuComTokenRef.current || !guardado || guardado === abriuComTokenRef.current || tokenDeOutraConta()) return;
    abriuComTokenRef.current = null;
    setInternetVoltou(true);
  };

  // O cadastro relido de quem está logado (rodada 297, g21) entra na sessão, na
  // linha dele na lista de usuários (senão a próxima mudança da lista traria o
  // cargo antigo de volta, pelo efeito [users]) e na sessão guardada da aba.
  // Sem mudança nenhuma (o normal a cada renovação do token, de hora em hora),
  // nada é trocado: a sessão, a lista e as telas ficam como estão.
  const aplicarMeuCadastro = (usuario) => {
    const naTela = naTelaRef.current;
    if (naTela?.id === usuario.id
      && CAMPOS_DO_MEU_CADASTRO.every((campo) => JSON.stringify(naTela[campo]) === JSON.stringify(usuario[campo]))) return;
    setCurrentUser((atual) => (atual?.id === usuario.id ? { ...atual, ...usuario } : atual));
    setUsersLocal((lista) => (lista.some((u) => u.id === usuario.id)
      ? lista.map((u) => (u.id === usuario.id ? { ...u, ...usuario } : u))
      : lista));
    if (naTelaRef.current?.id === usuario.id) atualizarUsuarioSessao({ ...naTelaRef.current, ...usuario });
  };

  // Relê o próprio cadastro: cargo, permissões (com a matriz do estabelecimento)
  // e se continua ativo. Roda na renovação do token e quando uma gravação volta
  // recusada por permissão (rodada 297, g21): quem perdeu o cargo de
  // administrador em outro aparelho deixa de ver as telas de administrador sem
  // recarregar, e o cadastro desligado leva ao login, como antes. A leitura que
  // falha (rede) não muda nada. A resposta de quem já saiu é descartada.
  // A matriz por cargo que não pôde ser lida não vira o padrão do cargo (ajuste
  // 1 da revisão): a base é a matriz já carregada, ou as permissões da tela
  // (`cadastroRelidoSemMatriz`).
  // Fora do aviso do supabase-js: um pedido feito de dentro dele esperaria por ele.
  // Só com o token desta conta (ajuste da revisão da rodada 297): o token é um só
  // para todas as abas, e outra pode ter entrado com outra conta do mesmo
  // estabelecimento, com esta aba seguindo com quem estava nela (rodada 235). A
  // leitura iria com o token da outra conta, que a RLS de users não deixa ver esta
  // linha, e o "sem linha" virava cadastro desligado: a saída derrubava a outra
  // conta em todos os aparelhos dela. Nada a concluir; a gravação recusada só
  // mostra o erro, como antes da rodada. O mesmo vale se o token mudar durante a leitura.
  const conferirMeuCadastro = (conta = usuarioEmUsoRef.current?.auth_id, estabelecimento = tenantIdRef.current) => {
    const doTokenGuardado = () => lerContaDoTokenLocal() === conta;
    if (!conta || !doTokenGuardado()) return;
    const mesmaSessao = acompanharSessao();
    setTimeout(async () => {
      const { usuario, erro, matrizLida } = await buscarDadosUsuario(conta);
      if (!mesmaSessao() || !doTokenGuardado()) return;
      if (usuario) {
        cadastroNaoLidoRef.current = false;
        const naTela = naTelaRef.current?.id === usuario.id ? naTelaRef.current : null;
        const relido = matrizLida
          ? usuario
          : cadastroRelidoSemMatriz({ relido: usuario, naTela, matrizCarregada: matrizCarregadaRef.current });
        // Rodada 300: o cargo ou as telas mudaram, e a tela seguinte diz por quê.
        // Só o aviso que muda o cargo fica guardado na aba (ajuste da revisão do
        // reteste 3). Sem mudança, o aviso guardado fica (ou volta) se o cargo relido
        // for o dele; se não for, sai da aba.
        const aviso = avisoDoAcessoMudado(naTela, relido);
        aplicarMeuCadastro(relido);
        const quem = { conta, estabelecimento, cargo: relido.role };
        if (aviso) mostrarAvisoDeAcesso(aviso, quem, { mudouOCargo: naTela.role !== relido.role });
        else retomarAvisoGuardado(quem);
        return;
      }
      if (!perfilInativoConfirmado(erro)) return;
      encerrarSessao();
      setAvisoDeAcesso(ACESSO_DESLIGADO);
      await sairNoServidor(estabelecimento);
    }, 0);
  };

  // A gravação recusada por permissão: o cadastro de quem está logado pode ter
  // mudado. Devolve o próprio erro, para quem chama seguir como antes.
  const reconferirSeRecusada = (error) => {
    if (recusadaPorPermissao(error)) conferirMeuCadastro();
    return error;
  };

  // A abertura sem internet não leu o cadastro (`cadastroNaoLidoRef`). Quando este
  // aparelho reconecta, o navegador avisa, e o cadastro é relido na hora, sem
  // esperar a renovação do token, que pode levar até uma hora (ajuste da revisão
  // da rodada 297). O link do provedor que volta sem o aparelho ter caído não
  // avisa nada: aí a releitura vem com a renovação, a gravação recusada ou o F5.
  useEffect(() => {
    const aoVoltarAConexao = () => { if (cadastroNaoLidoRef.current) conferirMeuCadastro(); };
    window.addEventListener("online", aoVoltarAConexao);
    return () => window.removeEventListener("online", aoVoltarAConexao);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- montado uma vez, como a escuta da autenticação: a releitura só usa referências e funções de troca de estado
  }, []);

  // ── Restaura sessão do Supabase Auth ao carregar ─────────────
  useEffect(() => {
    // Quem sai enquanto a abertura ainda espera uma resposta já saiu: nada do
    // que chegar depois pode religar a sessão.
    const mesmaSessao = acompanharSessao();
    // O ao vivo começa desligado, e só liga com alguém em uso nesta aba.
    const ligarAoVivoSeHaAlguem = () => { if (lerSessao().user) retomarTempoReal(); };
    const restaurar = async ({ data: { session }, error: erroDaSessao }) => {
      if (!mesmaSessao()) return;
      // O token é um só para todas as abas: outra pode ter entrado com outra
      // conta. A sessão guardada nesta aba não vale mais, senão a pessoa daqui
      // abriria os dados da outra (sem internet, a cópia do estabelecimento
      // dela). Só esta aba sai: o login da outra continua de pé.
      if (tokenDeOutraConta(session?.user?.id)) {
        encerrarSessao();
        return;
      }
      if (session && lerSessao().estado === "expirada") {
        // Teto de 8 horas vencido. O refresh token do Supabase vive muito mais
        // que isso, então sem este ramo bastava dar F5 para o `saveSession`
        // logo abaixo carimbar um `at` novo e o teto nunca valer nada. Derruba
        // a sessão do Auth também, senão o próximo carregamento reabre tudo.
        if (soEstaAbaSai()) return;
        encerrarSessao();
        await sairNoServidor(null, { automaticaDe: lerContaDoTokenLocal() });
        return;
      }
      if (session) {
        // O tenant vive só no token (custom_access_token_hook), não em session.user.
        tenantIdRef.current = estabelecimentoDoToken(session.access_token);
        const { usuario: userData, erro: erroPerfil, matriz } = await buscarDadosUsuario(session.user.id);
        if (!mesmaSessao()) return;
        if (userData) {
          if (matriz) guardarMatriz(matriz);
          setCurrentUser(userData);
          // Preserva o relógio quando esta aba já tem sessão; só carimba um
          // `at` novo quando é aba nova (aí é começo de sessão de verdade).
          if (!atualizarUsuarioSessao(userData)) saveSession(userData);
          // O F5 com o aviso de cargo mudado à vista: ele volta, se o cargo relido
          // for o mesmo (reteste 3 pela tela da rodada 300), só com a frase do cargo
          // (segundo ajuste da revisão do reteste 3).
          retomarAvisoGuardado({ conta: session.user.id, estabelecimento: tenantIdRef.current, cargo: userData.role });
          retomarTempoReal();
          await carregarRef.current();
        } else if (loadSession() && (isErroDeRede(erroPerfil) || (typeof navigator !== "undefined" && navigator.onLine === false))) {
          // Sem internet a busca do usuário falha mesmo com sessão válida.
          // A sessão local basta para operar: o bootstrap hidrata do
          // snapshot e o app segue offline em vez de travar no login.
          //
          // São dois sinais porque só o do navegador não pega o caso mais
          // comum do restaurante: roteador de pé e link do provedor caído. Aí
          // `navigator.onLine` continua `true` e quem denuncia a queda é o
          // próprio erro desta leitura, que saiu pelo mesmo caminho de rede
          // que todas as outras. Sem isso o app parava aqui, o bootstrap nunca
          // rodava e nada carimbava "abriu sem internet".
          //
          // Erro que NÃO é de rede (o banco respondeu, só não achou usuário
          // ativo) segue caindo nos ramos de baixo: este ramo nunca decide
          // conta desativada, e falha de rede nunca vira logout.
          cadastroNaoLidoRef.current = true;
          retomarAvisoDaSessaoDaAba();
          retomarTempoReal();
          await carregarRef.current();
        } else if (perfilInativoConfirmado(erroPerfil)) {
          // O JWT ainda vale, mas o banco respondeu com CERTEZA que não há
          // usuário ativo para ele: a conta foi desativada (ou apagada) desde
          // o login. Antes este ramo só fazia `setLoading(false)` — e como o
          // `currentUser` é semeado do sessionStorage lá em cima, a pessoa
          // desativada seguia com a tela montada e as permissões antigas até
          // fechar a aba (o PrivateRoute só olha `currentUser`). Derrubar o
          // token junto é o que impede o F5 de reabrir tudo.
          encerrarSessao();
          await sairNoServidor();
        } else {
          // Não deu para ler o perfil (rede/servidor). Não dá para afirmar que
          // a conta caiu, então a sessão fica de pé — derrubar aqui viraria
          // logout aleatório no meio do turno.
          ligarAoVivoSeHaAlguem();
          setLoading(false);
        }
      } else if (loadSession() && ((typeof navigator !== "undefined" && navigator.onLine === false) || (servidorNaoRespondeu(erroDaSessao) && lerTokenAuthLocal()))) {
        // Offline: o getSession pode devolver null só porque não conseguiu
        // renovar o token. A sessão local é justamente o que mantém o PDV
        // operando do snapshot, então ela fica e o bootstrap hidrata do cache.
        // São dois sinais, como na leitura do perfil: com o roteador de pé e o
        // link do provedor caído, quem denuncia a queda é o erro da renovação. O
        // token que o servidor recusou o supabase-js já apagou, e aí é login.
        // D-08: o estabelecimento sai do token guardado, mesmo vencido, para a
        // cópia offline ser aceita e o trabalho novo sair carimbado.
        const vencido = lerTokenAuthLocal();
        tenantIdRef.current = estabelecimentoDoToken(vencido);
        // O aviso de cargo mudado também volta aqui, como na abertura sem internet de
        // cima (ajuste da revisão do reteste 3); a releitura vem com o login renovado.
        retomarAvisoDaSessaoDaAba();
        // O canal abre quando a internet voltar e o token for renovado.
        retomarTempoReal();
        // Nenhum pedido sai sem o login renovado (`naoPedirComoVisitante`), mesmo com
        // o banco no ar: a carga falha como sem internet e abre pela cópia, que fica.
        await carregarRef.current();
        if (!mesmaSessao()) return;
        abriuComTokenRef.current = vencido;
        conferirRenovacao(); // pode ter sido renovado com a carga a caminho
      } else {
        // Sem sessão no Supabase Auth e com rede: o `currentUser` semeado do
        // sessionStorage (linha 119, para a tela abrir sem piscar) está morto.
        // Sem JWT nenhuma leitura passa pela RLS, então o app renderizava
        // "logado" com tudo vazio — e ninguém limpava esse estado, porque num
        // carregamento sem sessão o supabase-js emite `INITIAL_SESSION`, e o
        // onAuthStateChange abaixo só reage a `SIGNED_OUT`. Limpar aqui joga
        // a pessoa de volta ao login, que é o estado verdadeiro.
        encerrarSessao();
      }
    };
    const abrir = async () => {
      if (semLogin) { setLoading(false); return; }
      // Alguém clicou em Sair, e a página foi recarregada ou fechada antes de o
      // servidor responder: o token que sobrou é de quem já saiu. A marca fica até
      // o próximo login, para o token não voltar a valer se ainda for renovado.
      if (saidaPelaMetade()) {
        esquecerTokenAuthLocal();
        encerrarSessao();
        return;
      }
      // Conferido já, e não só com a resposta, que pode levar 25 segundos: até lá a
      // pessoa daqui trabalharia com o login da outra.
      if (tokenDeOutraConta()) { encerrarSessao(); return; }
      await restaurar(await obterSessaoAuth());
    };
    abrir().catch((err) => {
      // Restaurar a sessão pode rejeitar (refresh de token expirado, falha de
      // rede no getSession, throw dentro do bootstrap). Sem este catch a
      // rejeição escapa como `unhandledrejection` global (Sentry KORA-2) na
      // porta de entrada. Degrada para deslogado: a tela de login segue
      // funcionando e a autenticação real continua protegida por Auth + RLS.
      console.error("[auth] falha ao restaurar sessão:", err?.message ?? err);
      if (!mesmaSessao()) return;
      if (tokenDeOutraConta()) { encerrarSessao(); return; }
      // Quem estava na aba segue nela: a fila precisa saber de quem é o trabalho.
      if (lerSessao().user) tenantIdRef.current ??= estabelecimentoDoToken(lerTokenAuthLocal());
      ligarAoVivoSeHaAlguem();
      setLoading(false);
    });

    const { data: { subscription } } = aoMudarSessaoAuth(async (event, session) => {
      if (event === "SIGNED_OUT") {
        encerrarSessao();
        return;
      }
      conferirRenovacao();
      // Outra aba da mesma origem entrou em OUTRO estabelecimento (a saída de lá
      // pode ter sido sem internet, que não avisa ninguém). O token é um só para
      // todas as abas: daqui em diante esta aba leria e mostraria os dados dele
      // na tela de quem está logado aqui. Também é uma saída, sem avisar o
      // servidor, porque o token guardado já é o do outro login. Só com outra
      // conta: a renovação do token de quem está aqui nunca derruba ninguém.
      const daqui = tenantIdRef.current;
      const emUso = usuarioEmUsoRef.current;
      if (session?.access_token) setLoginSumiu(false);
      if (!daqui || !emUso?.auth_id || !session?.access_token) return;
      if (session.user?.id === emUso.auth_id) {
        // A renovação sozinha nunca derruba ninguém. Mas o login que volta sem o
        // estabelecimento é o de um cadastro desativado: o servidor não aceita mais
        // nada daqui, e nem sempre com erro (a comanda alterada volta como se tivesse
        // dado certo). Quem confirma é a leitura do cadastro, como ao recarregar.
        // Rodada 297 (g21): na renovação o cadastro é relido sempre. O cargo e as
        // permissões podem ter mudado em outro aparelho, e a tela seguia com os de
        // quando a pessoa entrou.
        if (event === "TOKEN_REFRESHED" || !estabelecimentoDoToken(session.access_token)) conferirMeuCadastro(emUso.auth_id, daqui);
        return;
      }
      if (estabelecimentoDoToken(session.access_token) !== daqui) encerrarSessao();
    });

    // Quem sai em uma aba sai em todas, e na hora: o token é um só. O supabase-js só
    // avisa as outras abas quando é ele quem apaga o token.
    const pararDeOuvirAsOutrasAbas = aoSairEmOutraAba(
      () => encerrarSessao(),
      () => { if (naTelaRef.current) setLoginSumiu(true); },
    );

    // Sem este provedor não há ninguém em uso: o ao vivo volta a ficar desligado.
    return () => { subscription.unsubscribe(); pararDeOuvirAsOutrasAbas(); pausarTempoReal(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a escuta da autenticação é montada uma vez; ela lê o estado atual pelas referências (`carregarRef`, `tenantIdRef`), e `encerrarSessao` só usa referências e funções de troca de estado
  }, []);

  // A matriz "Permissões por cargo" do estabelecimento, lida junto com o
  // cadastro (rodada 297). Qualquer erro (tabela ausente antes da migration,
  // rede) resolve para null, a matriz não lida: quem abre a sessão (login, F5)
  // fica com o padrão do roles.js, a mesma escolha da carga do estabelecimento
  // (buscarRolePermissions, em CoordenacaoDaCarga); a releitura do próprio
  // cadastro não troca a matriz conhecida por ele (ajuste 1 da revisão).
  async function lerMatrizDosCargos() {
    try {
      const { data, error } = await listarPermissoesDosCargos();
      return error ? null : (data ?? []);
    } catch {
      return null;
    }
  }

  // Busca nome, role e permissions do usuário pelo auth_id.
  // Rodada 297 (g17): a matriz do estabelecimento é lida junto, em paralelo, e
  // a base das permissões é o cargo DESTE estabelecimento. Antes a base era o
  // padrão do roles.js, e a matriz só chegava com a carga: no F5, a sessão
  // perdia o que a matriz dava (o caixa com Cadastro de produtos voltava para a
  // Frente de Caixa no Delivery) e ganhava o que a matriz tirava, até a carga
  // terminar. O override do funcionário (users.permissions) é mesclado por cima.
  // Resiliente à coluna ausente (migration 20260828 não aplicada, erro 42703):
  // repete o select sem ela e desliga o override.
  // `matrizLida` diz se as permissões saíram da matriz do estabelecimento ou,
  // com a leitura dela falhando, do padrão do cargo (ajuste 1 da revisão), e
  // `matriz` é o mapa dos cargos lido, ou null (ajuste da revisão da rodada 297).
  // Devolve `{ usuario, erro }` em vez de só o usuário: sem o erro, quem chama
  // não consegue separar "não existe usuário ativo com este auth_id" (conta
  // desativada → derrubar a sessão) de "a leitura falhou" (rede instável →
  // manter). Ver `perfilInativoConfirmado`.
  async function buscarDadosUsuario(authId) {
    const selecionar = (cols) =>
      buscarUsuarioAtivoPorAuth(authId, cols);
    const matriz = lerMatrizDosCargos();
    let { data, error } = await selecionar("id,name,username,role,auth_id,permissions");
    if (error?.code === "42703") {
      permsColunaIndisponivelRef.current = true;
      ({ data, error } = await selecionar("id,name,username,role,auth_id"));
    }
    if (!data) return { usuario: null, erro: error ?? null, matrizLida: false, matriz: null };
    const override = data.permissions ?? null;
    const linhasDaMatriz = await matriz;
    const mapa = linhasDaMatriz === null ? null : montarMapaCargos(linhasDaMatriz);
    const doCargo = mapa?.[data.role] || getPermissions(data.role);
    return {
      usuario: {
        ...data,
        permissoesOverride: override,
        permissions: mesclarPermissoes(doCargo, override, data.role),
      },
      erro: null,
      matrizLida: mapa !== null,
      matriz: mapa,
    };
  }

  // Mapa de permissões de um cargo, ciente do tenant. Fallback total no
  // roles.js quando a matriz ainda não carregou (login) ou o cargo não foi
  // customizado neste estabelecimento.
  const mapaDoCargo = (role) => rolePermissions[role] || getPermissions(role);

  // Colunas de retorno das ESCRITAS em `users`. `.select()` sem argumento é
  // `select *`, que o CLAUDE.md proíbe em tabela sensível: trazia de volta
  // tudo que a linha tiver, incluindo o que a tela nem usa (hoje `tenant_id`,
  // amanhã o que a próxima migration acrescentar). `permissions` entra só
  // quando a migration 20260828 já rodou, mesmo critério de `buscarUsers`.
  const colunasRetornoUsers = () =>
    permsColunaIndisponivelRef.current ? COLUNAS_USERS : `${COLUNAS_USERS},permissions`;

  // ── Atualiza currentUser quando a lista de usuários muda ──────
  // A linha em `users` já traz o mapa EFETIVO (cargo do tenant ⊕ override do
  // funcionário), calculado ao montar a lista. Preserva esse `permissions` —
  // recomputar pelo roles.js aqui apagaria a matriz do tenant e o override.
  useEffect(() => {
    if (!currentUser) return;
    const updated = users.find(u => u.id === currentUser.id);
    if (updated) {
      // Só atualiza quem ainda está: a tela de login pode ter recusado a conta
      // nesta mesma pintura, e ela voltaria a ficar logada.
      setCurrentUser((atual) => (atual?.id === updated.id ? updated : atual));
      // Atualiza os dados SEM tocar no relógio: com `saveSession` aqui, todo
      // refresh da lista de usuários renovava a sessão e o teto de 8 horas
      // nunca vencia numa aba aberta o dia inteiro.
      atualizarUsuarioSessao(updated);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- reflete a lista de usuários recarregada no usuário logado; depender de `currentUser` faria o efeito rodar de novo a cada troca que ele mesmo faz
  }, [users]);

  // ── Fase 6 — camada de comercialização (ADR-007): aplica o tema do
  //    tenant (--gm-*) assim que `tenant.tema` é conhecido, em camadas:
  //    defaults do tema.css → variante do layout (`tema.layout`,
  //    src/layouts) → overrides finos do tenant por cima. Sem layout e
  //    sem tema custom, nada é sobrescrito — aparência atual intacta.
  const [varianteLayout, setVarianteLayout] = useState(() => varianteDoHorario(new Date().getHours()));

  useEffect(() => {
    // Antes do tenant carregar, quem manda é a pintura anti-flash (cache do
    // index.html / LoginPage) — limpar aqui apagaria essa pintura e faria a
    // tela piscar o visual default até o bootstrap responder.
    if (!tenant) return;
    // No host do Console (plataforma), a marca é SEMPRE neutra da KORA: nunca
    // aplicar tema/título/cache de tenant aqui — senão a marca de um
    // estabelecimento (ex.: "GASTROMUNDI by Kora") vaza na aba/visual do
    // console. Limpa qualquer token --gm-* órfão e fixa o título neutro.
    if (ehConsoleHost()) {
      limparVariaveisTema();
      if (typeof document !== "undefined") document.title = "KORA · Console";
      return;
    }
    const codigoLayout = layoutDoTema(tenant.tema);
    const variaveis = {
      ...variaveisDoLayout(codigoLayout, varianteLayout),
      ...gerarVariaveisTema(tenant.tema),
    };
    // Limpa o que a aplicação anterior setou (troca de layout/variante
    // não pode herdar tokens órfãos) e aplica o merge da vez.
    limparVariaveisTema();
    aplicarVariaveisTema(variaveis);
    // Aba do navegador com a marca do tenant (white-label).
    const nome = nomeExibicaoTenant(tenant.tema, tenant.nome);
    aplicarTituloDocumento(nome);
    // Cache por origem (anti-flash): a próxima abertura deste endereço
    // já pinta com esta marca antes do bootstrap (script do index.html).
    salvarBrandingCache({ nome, logo: logoUrlTenant(tenant.tema), variaveis });
  // eslint-disable-next-line react-hooks/exhaustive-deps -- só o tema e o layout mudam a marca na tela; o resto do estabelecimento não pede repintar
  }, [tenant?.tema, varianteLayout]);

  // ── Timer dia/noite dos layouts adaptativos (marca, casa): arma um
  //    despertar para a próxima fronteira (06:00/19:00). Ao disparar, a
  //    variante muda, o efeito acima repinta e este efeito re-arma a
  //    fronteira seguinte. Layout fixo não arma nada.
  useEffect(() => {
    if (!temTrocaAutomatica(layoutDoTema(tenant?.tema))) return;
    const timer = setTimeout(() => {
      setVarianteLayout(varianteDoHorario(new Date().getHours()));
    }, msAteProximaTroca(new Date()));
    return () => clearTimeout(timer);
  }, [tenant?.tema, varianteLayout]);

  // ── Actions: Auth ─────────────────────────────────────────────
  const login = async (username, password) => {
    const clean = sanitizeInput(username);
    const att   = getAttempts(clean);

    // O contador local responde na hora e não custa viagem, então ele continua
    // sendo a primeira parada. Ele não é mais a barreira, é o eco da última
    // resposta do servidor: quem limpar o storage passa daqui e esbarra na
    // consulta abaixo, que é a que decide de verdade (TD008).
    if (att.lockedUntil && att.lockedUntil > Date.now()) {
      const secs = Math.ceil((att.lockedUntil - Date.now()) / 1000);
      return { error: `Conta bloqueada. Aguarde ${secs}s.` };
    }

    // Supabase Auth valida a senha no servidor — sem hash no cliente.
    // E-mail com namespace por tenant (slug do subdomínio) para permitir o
    // mesmo username em tenants diferentes. Fallback 'gastromundi' quando
    // não há subdomínio (dev/preview/domínio nu) — inerte por design.
    const email = emailDoLogin(clean);
    // Endereço de acesso que não forma um namespace válido (subdomínio com
    // caractere estranho, fallback mal configurado): não é erro de senha, então
    // não consome tentativa nem vai à rede — e a mensagem fala do endereço, não
    // da credencial.
    if (!email) return { error: "Endereço de acesso inválido. Confira o link do estabelecimento." };

    // Quem saiu há um instante ainda pode estar saindo no servidor, e o fim
    // dessa saída apaga o token guardado: sem esperar, apagaria o deste login.
    // Dura no máximo o prazo de rede do app (redeTimeout.js).
    await saidaNoServidorRef.current;

    // A barreira de verdade: o contador do banco, que o navegador não alcança.
    // Vem antes do `signInWithPassword` para bloqueio não gastar viagem à rede
    // de auth. Se a RPC não responder, `disponivel` vem false e o login segue
    // pelo contador local, como era antes (falha aberta, decisão do spec).
    const bloqueio = await consultarBloqueio(email);
    if (bloqueio.disponivel && bloqueio.bloqueado) {
      setAttempts(clean, { count: MAX_ATTEMPTS, lockedUntil: Date.now() + bloqueio.segundos * 1000 });
      return { error: `Conta bloqueada. Aguarde ${bloqueio.segundos}s.` };
    }

    // I-10: com o captcha ligado, um token novo por tentativa. Falha do
    // captcha não é senha errada: não vai ao Auth e não conta tentativa.
    let captchaToken = null;
    try {
      captchaToken = await tokenDoCaptcha();
    } catch {
      return { error: ERRO_CAPTCHA };
    }

    const { data: authData, error: authError } = await entrarComSenha(email, sanitizeInput(password, 100), captchaToken);

    if (authError && /captcha/i.test(authError.message ?? "")) {
      return { error: ERRO_CAPTCHA };
    }

    // Ajuste final da rodada 235: a senha nem chegou a ser conferida. Não conta
    // tentativa, nem aqui nem no servidor, e a frase fala da internet.
    if (servidorNaoRespondeu(authError)) return { error: SEM_SERVIDOR };

    if (authError) {
      // Quem conta é o servidor; o local só guarda o que ele respondeu, para os
      // pips da tela terem o número certo antes da próxima ida ao banco.
      const servidor = await registrarFalha(email);
      const count = servidor.disponivel && servidor.restantes !== null
        ? MAX_ATTEMPTS - servidor.restantes
        : (att.count || 0) + 1;
      const lockedUntil = servidor.disponivel
        ? (servidor.bloqueado ? Date.now() + servidor.segundos * 1000 : null)
        : (count >= MAX_ATTEMPTS ? Date.now() + LOCKOUT_MS : null);

      setAttempts(clean, { count, lockedUntil });
      if (lockedUntil) return { error: "Muitas tentativas. Bloqueado por 2 minutos." };
      return { error: `Usuário ou senha incorretos. ${Math.max(MAX_ATTEMPTS - count, 0)} tentativa(s) restante(s).` };
    }

    // Senha certa: zera o contador do servidor. Só agora dá para chamar, porque
    // a função tira a identidade do token da sessão que acabou de nascer.
    registrarSucesso();
    // O token guardado agora é o deste login, e não o de quem saiu.
    esquecerSaida();

    // Entrar com outra sessão ainda em uso nesta aba também é uma saída dela.
    // Sem sessão marcada em uso (a marca só nasce depois da pintura), a matriz
    // de um login anterior no mesmo ato ainda pode estar guardada: esquecer
    // também aqui, para a matriz de um estabelecimento nunca valer em outro
    // (integração da rodada 297). No caminho normal é nada, porque sem ninguém
    // em uso a matriz já está vazia.
    if (usuarioEmUsoRef.current) encerrarSessao();
    else esquecerMatriz();
    const mesmaSessao = acompanharSessao();
    const { usuario: userData, erro: erroPerfil, matriz } = await buscarDadosUsuario(authData.user.id);
    if (!mesmaSessao()) return { error: SAIU_DURANTE_O_LOGIN };
    if (!userData) {
      // O token já está guardado, e sem internet o servidor não o apaga: quem
      // recarregasse entraria sem senha. E só o banco pode dizer que a conta não
      // existe: a leitura que falhou não é culpa de quem digitou.
      await sairNoServidor();
      return { error: perfilInativoConfirmado(erroPerfil) ? "Usuário não encontrado ou inativo." : CADASTRO_NAO_LIDO };
    }

    clearAttempts(clean);
    tenantIdRef.current = estabelecimentoDoToken(authData.session?.access_token);
    if (matriz) guardarMatriz(matriz);
    // O aviso de acesso mudado era de quem saiu (rodada 300), na tela e na aba.
    apagarAvisoDeAcesso();
    setCurrentUser(userData);
    saveSession(userData);
    retomarTempoReal();
    // Rodada 297 (g28): a conta da plataforma não tem estabelecimento, e o banco
    // recusa a linha do histórico sem ele (403).
    if (vaiParaOHistorico({ role: userData.role, estabelecimento: tenantIdRef.current })) {
      logAction(userData.username, "auth:login", { msg: `Login realizado · ${userData.role}`, name: userData.name, role: userData.role });
    }
    await carregarRef.current();
    return { ok: true };
  };

  // `automatica`: a falta de uso e o teto de 8 horas. Ninguém clicou em Sair.
  const sair = async ({ automatica }) => {
    // Quem tocou em Sair (ou saiu pela inatividade) já não precisa do aviso de
    // acesso mudado: a tela de login é de quem vem depois (rodada 300). O guardado
    // na aba sai junto (reteste 3 pela tela).
    apagarAvisoDeAcesso();
    // Outra aba entrou com outra conta, e o token guardado já é o dela. Com alguém
    // trabalhando lá, só esta aba sai: avisar o servidor encerraria a outra. Sem
    // ninguém (a aba foi fechada sem Sair), poupar o token deixaria o próximo entrar
    // com o cargo dela sem senha: o aparelho é trancado como em qualquer saída.
    if (outraContaEmUso()) {
      encerrarSessao();
      return { error: null };
    }
    // Com o token de outra conta, a atividade iria com o nome dela, e a saída no
    // servidor é só deste navegador: ela pode estar trabalhando em outro aparelho.
    const soEsteNavegador = tokenDeOutraConta();
    if (currentUser && !soEsteNavegador && vaiParaOHistorico({ role: currentUser.role, estabelecimento: tenantIdRef.current })) {
      logAction(currentUser.username, "auth:logout", { msg: "Sessão encerrada", name: currentUser.name, role: currentUser.role });
    }
    // A tela volta para o login na hora — quem clicou em "Sair" não deve
    // esperar a rede para ver que saiu.
    const deQuemSaiu = usuarioEmUsoRef.current ? tenantIdRef.current : null;
    const automaticaDe = automatica ? lerContaDoTokenLocal() : null;
    encerrarSessao();
    return sairNoServidor(deQuemSaiu, { automaticaDe, soEsteNavegador });
  };
  const logout = () => sair({ automatica: false });
  // É por aqui que os cronômetros de inatividade e do teto de 8h chamam a
  // saída: eles guardam um callback estável e leem sempre a versão atual.
  logoutRef.current = () => sair({ automatica: true });
  sairPeloTetoRef.current = () => soEstaAbaSai() || sair({ automatica: true });

  // ── Actions: Users ────────────────────────────────────────────
  const addUser = async (user) => {
    // omite id (gerado pelo banco). `permissions` agora É persistido: é o
    // OVERRIDE do funcionário (parcial; null = segue o cargo). Se a coluna
    // ainda não existe (migration 20260828 pendente), some do payload
    // (fail-open) e o usuário nasce seguindo o cargo.
    // A allowlist substitui o `const { id: _ignored, ...payload }` que havia
    // aqui: tirar só o `id` deixava passar qualquer outra chave que o objeto
    // trouxesse, `tenant_id` inclusive. Ver src/lib/camposPermitidos.js.
    const { campos: payload, ignorados } = separarCampos(user, COLUNAS_ESCRITA_USERS);
    if (ignorados.length > 0) {
      reportarInconsistencia("escrita com coluna fora da allowlist", { acao: "addUser", tabela: "users", ignorados });
    }
    if (permsColunaIndisponivelRef.current) delete payload.permissions;
    const mesmaSessao = acompanharSessao();
    const contaDeQuemPediu = lerContaDoTokenLocal();
    const { data, error } = await criarUsuario(payload, colunasRetornoUsers());
    if (error) reconferirSeRecusada(error);
    if (data && mesmaSessao()) setUsersLocal(prev => [...prev, {
      ...data,
      permissoesOverride: data.permissions ?? null,
      permissions: mesclarPermissoes(mapaDoCargo(data.role), data.permissions, data.role),
    }]);
    // Sem erro, a tela cria em seguida a conta de acesso, com a senha digitada e o
    // login guardado na hora. Se já é o de outra pessoa, a conta seria pedida no
    // estabelecimento dela (segundo ajuste da revisão da rodada 235).
    if (data && lerContaDoTokenLocal() !== contaDeQuemPediu) return { data, error: SEM_CONTA_DE_ACESSO };
    return { data, error };
  };

  const updateUser = async (id, changes) => {
    // `permissions` (override do funcionário) É persistido — a menos que a
    // coluna ainda não exista no banco (fail-open, migration pendente).
    // `username` não: o login não muda depois de criado (COLUNAS_EDICAO_USERS).
    // Quem manda o login recebe o motivo, e nada vai ao banco: tirar o campo sem
    // avisar gravava o resto como se o login tivesse mudado, e só com ele o pedido
    // ia vazio e voltava como sucesso (ajuste da revisão da rodada 297).
    if (changes && Object.prototype.hasOwnProperty.call(changes, "username")) return { error: LOGIN_NAO_MUDA };
    const { campos: payload, ignorados } = separarCampos(changes, COLUNAS_EDICAO_USERS);
    if (ignorados.length > 0) {
      reportarInconsistencia("escrita com coluna fora da allowlist", { acao: "updateUser", tabela: "users", id, ignorados });
    }
    if (permsColunaIndisponivelRef.current) delete payload.permissions;
    if (Object.keys(payload).length === 0) return { error: NADA_A_GRAVAR };
    // .select() após o update: PostgREST retorna sucesso HTTP com 0 linhas
    // quando a RLS filtra tudo (ex.: editor aberto para gerente, mas a
    // policy users_update exige admin) OU quando o id não bate. Sem checar
    // as linhas retornadas, a UI "atualizava" o estado local e fingia
    // sucesso sem nada persistir no banco.
    const { data, error } = await atualizarUsuario(id, payload, colunasRetornoUsers());
    if (error) return { error: reconferirSeRecusada(error) };
    if (!data || data.length === 0) {
      reportarInconsistencia("write afetou 0 linhas", { acao: "updateUser", tabela: "users", id });
      return {
        error: reconferirSeRecusada({
          code: "no_rows_updated",
          message: "Nenhuma linha atualizada, sem permissão (apenas admin edita usuários) ou usuário inexistente.",
        }),
      };
    }
    setUsersLocal(prev => prev.map(u => {
      if (u.id !== id) return u;
      // Espelha o que FOI ao banco (payload), não o que o chamador pediu
      // (changes): com a allowlist, os dois podem diferir, e a tela mostrando
      // campo que não foi gravado é o "sucesso falso" que o resto desta
      // função existe para evitar.
      const merged = { ...u, ...payload };
      // Se o override veio nesta edição, adota-o (null = volta a seguir o
      // cargo); senão, preserva o override que o usuário já tinha.
      const override = Object.prototype.hasOwnProperty.call(payload, "permissions")
        ? (payload.permissions ?? null)
        : u.permissoesOverride;
      return {
        ...merged,
        permissoesOverride: override,
        permissions: mesclarPermissoes(mapaDoCargo(merged.role), override, merged.role),
      };
    }));
    return { error: null, data };
  };

  const removeUser = async (id) => {
    // .select() após o delete: 0 linhas removidas (RLS filtra — apenas admin
    // remove usuários — ou id inexistente) resolve { error: null } no
    // supabase-js. Checar as linhas evita sucesso falso (mesmo padrão do
    // updateUser/cancelarVendaFechada).
    const { data, error } = await excluirUsuario(id);
    if (error) return { error: reconferirSeRecusada(error) };
    if (!data || data.length === 0) {
      reportarInconsistencia("write afetou 0 linhas", { acao: "removeUser", tabela: "users", id });
      return { error: reconferirSeRecusada({ code: "no_rows_deleted", message: "Nenhuma linha removida, sem permissão (apenas admin remove usuários) ou usuário inexistente." }) };
    }
    setUsersLocal(prev => prev.filter(u => u.id !== id));
    return { error: null };
  };

  // Grava a matriz de permissões de UM cargo para este estabelecimento
  // (upsert por tenant_id+role). `permissoesCompletas` é o mapa inteiro do
  // cargo (todas as chaves booleanas). tenant_id explícito do tenant
  // carregado; a RLS exige tenant_id = tenant_atual_id() (só admin, só o
  // próprio tenant). Recalcula as permissões efetivas de todos os usuários
  // daquele cargo (cargo ⊕ override de cada um) para refletir na hora.
  const salvarPermissoesCargo = async (role, permissoesCompletas) => {
    if (!ROLES[role]) return { error: { message: "Cargo inválido." } };
    if (!tenant?.id) return { error: { message: "Estabelecimento ainda carregando, tente de novo." } };
    const payload = {
      tenant_id: tenant.id,
      role,
      permissions: permissoesCompletas,
      updated_at: new Date().toISOString(),
    };
    const mesmaSessao = acompanharSessao();
    const { data, error } = await salvarPermissoesDoCargo(payload);
    if (error) return { error: reconferirSeRecusada(error) };
    if (!data || data.length === 0) {
      reportarInconsistencia("write afetou 0 linhas", { acao: "salvarPermissoesCargo", tabela: "role_permissions", role });
      return { error: reconferirSeRecusada({ code: "no_rows_updated", message: "Nenhuma linha gravada, só um administrador edita permissões de cargo." }) };
    }
    // Gravou, mas quem pediu já saiu: a matriz é a do estabelecimento dele.
    if (!mesmaSessao()) return { error: null };
    const efetivoCargo = mesclarPermissoes(getPermissions(role), permissoesCompletas, role);
    const novoMapa = { ...rolePermissions, [role]: efetivoCargo };
    setRolePermissionsLocal(novoMapa);
    setUsersLocal(prev => prev.map(u => (
      u.role !== role ? u : { ...u, permissions: mesclarPermissoes(efetivoCargo, u.permissoesOverride, u.role) }
    )));
    return { error: null };
  };

  // Fase 2 — camada de comercialização (ADR-005): única fonte de gating por
  // plano no front. Sidebar/rotas/telas novas devem checar por aqui, nunca
  // comparar tenant.planoCodigo diretamente.
  //
  // Enquanto o plano NÃO é conhecido (`tenant` ainda null: bootstrap em voo,
  // erro ao ler `tenants`/RLS, ou abertura sem internet — o snapshot offline
  // não guarda o plano) a resposta é "pode". Responder "não" aqui mentia para
  // quem paga: toda rota com `requiredModulo` virava "não está no seu plano",
  // a Sidebar escondia os módulos e o hub do Palm perdia os cartões — inclusive
  // a Cozinha, justo no cenário offline que o app promete atender. É a mesma
  // escolha já feita para a assinatura (PrivateRoute só bloqueia quando ela
  // está carregada). Com o plano em mãos, o gating volta a valer normalmente.
  const moduloHabilitadoNoPlano = (modulo) =>
    tenant ? moduloHabilitado(tenant.modulosDisponiveis, modulo) : true;
  // Fase 3 — add-ons pagos (decisão 019): equivalente para NF-e/TEF, que não
  // dependem de plano. Hooks de add-on devem checar por aqui, nunca ler
  // tenant.addonsAtivos diretamente. Add-on segue fail-CLOSED sem tenant: ao
  // contrário de um módulo, emitir NF-e/passar TEF depende do servidor de
  // qualquer jeito, e liberar por engano geraria documento fiscal indevido.
  const addonHabilitadoNoTenant = (addon) => addonHabilitado(tenant?.addonsAtivos, addon);

  // Aplica a identidade recém-salva sem refazer o bootstrap (S1-3).
  // Mescla SÓ `tema`: a linha crua que a RPC devolve não tem o que o
  // `buscarBootstrapTenant` enriquece (assinatura, módulos do plano,
  // add-ons). Trocar o objeto inteiro apagaria isso e derrubaria o gating
  // de módulo e a aba "Minha assinatura" até o próximo F5.
  const aplicarTenantSalvo = useCallback((linhaDoTenant) => {
    if (!linhaDoTenant || typeof linhaDoTenant !== "object") return;
    setTenantLocal((anterior) => {
      if (!anterior) return anterior;
      // A gravação terminou depois de trocar de login: a marca é a do outro.
      if (linhaDoTenant.id && anterior.id && linhaDoTenant.id !== anterior.id) return anterior;
      return { ...anterior, tema: linhaDoTenant.tema ?? null };
    });
  }, []);

  // ── Valor memorizado (ver a tarefa 2.2) ─────────────────────────
  // Valor memorizado: só muda quando muda um DADO da sessão. As ações têm
  // identidade fixa (useFuncaoEstavel) e chamam sempre a versão atual.
  const loginEstavel                 = useFuncaoEstavel(login);
  const logoutEstavel                = useFuncaoEstavel(logout);
  const addUserEstavel               = useFuncaoEstavel(addUser);
  const updateUserEstavel            = useFuncaoEstavel(updateUser);
  const removeUserEstavel            = useFuncaoEstavel(removeUser);
  const salvarPermissoesCargoEstavel = useFuncaoEstavel(salvarPermissoesCargo);
  // Sem argumento: a tela só pede a releitura de quem está logado (rodada 297).
  const conferirMeuCadastroEstavel   = useFuncaoEstavel(() => conferirMeuCadastro());
  const guardarMatrizEstavel         = useFuncaoEstavel(guardarMatriz);
  const moduloHabilitadoEstavel      = useFuncaoEstavel(moduloHabilitadoNoPlano);
  const addonHabilitadoEstavel       = useFuncaoEstavel(addonHabilitadoNoTenant);
  const valorSessao = useMemo(() => ({
    // `loading` é a carga do estabelecimento depois do login; `isMobile`, a
    // largura da tela. Os dois valem para o app inteiro e mudam raramente.
    loading, isMobile,
    currentUser, users, tenant,
    assinatura: tenant?.assinatura ?? null,
    rolePermissions,
    // Mudam junto com `tenant`, que está nas dependências: quem consulta o
    // plano é redesenhado quando o plano muda.
    moduloHabilitado: moduloHabilitadoEstavel,
    addonHabilitado: addonHabilitadoEstavel,
    aplicarTenantSalvo,
    login: loginEstavel, logout: logoutEstavel,
    addUser: addUserEstavel, updateUser: updateUserEstavel, removeUser: removeUserEstavel,
    salvarPermissoesCargo: salvarPermissoesCargoEstavel,
    conferirMeuCadastro: conferirMeuCadastroEstavel,
  }), [loading, isMobile, currentUser, users, tenant, rolePermissions, aplicarTenantSalvo,
    moduloHabilitadoEstavel, addonHabilitadoEstavel, loginEstavel, logoutEstavel,
    addUserEstavel, updateUserEstavel, removeUserEstavel, salvarPermissoesCargoEstavel, conferirMeuCadastroEstavel]);


  // ── Carga (só a coordenação do AppProvider chama) ───────────────
  const valorCarga = useMemo(() => ({
    definirUsuarios: setUsersLocal,
    definirTenant: setTenantLocal,
    definirPermissoesDosCargos: guardarMatrizEstavel,
    // A matriz que o app já tem (a lida com o cadastro de quem entrou ou a da carga
    // anterior), vazia quando nenhuma foi lida: a carga que não consegue ler a dela
    // monta a lista de usuários com esta (ajuste da revisão da rodada 297).
    matrizConhecida: () => matrizCarregadaRef.current,
    definirCarregando: setLoading,
    acompanharSessao,
    saidas,
    // Abriu pela cópia, e o login já foi renovado: o aviso de recarregar.
    internetVoltou,
    loginSumiu,
    dispensarInternetVoltou: () => setInternetVoltou(false),
  }), [acompanharSessao, guardarMatrizEstavel, saidas, internetVoltou, loginSumiu]);


  return (
    <SessaoCargaContext.Provider value={valorCarga}>
      <SessaoContext.Provider value={valorSessao}>
        {children}
      {/* O clique no botão já conta como atividade (o useIdleTimer escuta
          `click` na captura, o que zera a contagem); esconder aqui é só para o
          aviso sumir na hora, sem depender da propagação do evento. */}
      <AvisoSessao
        visivel={!!currentUser && avisoSessaoVisivel}
        totalMs={AVISO_INATIVIDADE_MS}
        onContinuar={() => setAvisoSessaoVisivel(false)}
      />
      <AvisoAcessoMudado mensagem={avisoDeAcesso} onFechar={apagarAvisoDeAcesso} />
      </SessaoContext.Provider>
    </SessaoCargaContext.Provider>
  );
}
