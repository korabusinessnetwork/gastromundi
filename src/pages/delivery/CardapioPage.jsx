// ──────────────────────────────────────────────────────────────────
// CardapioPage — vitrine pública de delivery (anon, por slug).
//
// Orquestra o fluxo inteiro: white-label do tenant (mesma marca do
// pré-login) → cardápio → produto (complementos) → sacola → entrega
// (CEP/taxa) → pagamento → confirmação. Login NÃO é obrigatório: fala
// só com as 3 RPCs por slug; preço/taxa sempre recalculados no servidor.
//
// Intuitividade (Princípio nº 1): uma coisa por vez em bottom-sheet,
// barra fixa da sacola sempre à mão, estados de carregando/erro/vazio/
// fechado com feedback humano.
// ──────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  gerarVariaveisTema,
  aplicarVariaveisTema,
  limparVariaveisTema,
  aplicarTituloDocumento,
  nomeExibicaoTenant,
  logoUrlTenant,
} from "@/lib/tema";
import { layoutDoTema, varianteDoHorario, variaveisDoLayout } from "@/layouts";
import { slugDaVitrine } from "@/lib/tenantSlug";
import { buscarBrandingPorSlug } from "@/features/tenant/dados/tenant";
import { lerWhatsappDaLoja } from "@/features/delivery/dados/contatoDaLoja";
import { lerBrandingCache, salvarBrandingCache } from "@/lib/brandingCache";
import {
  carregarCardapio,
  enviarPedido,
  formatarPreco,
  horarioLotou,
  mensagemDeErroDoPedido,
  meusPedidos,
  montarPayloadPedido,
  RECADO_SEM_PEDIDOS_ONLINE,
  recusaDoHorario,
  recusaSemPedidosOnline,
  revisarSacola,
  separarRuaNumero,
} from "@/features/delivery/delivery";
import {
  entregaLembrada,
  esquecerDispositivo,
  idDoDispositivo,
  lembrarEntrega,
} from "@/features/delivery/regras/deliveryDispositivo";
import { janelaNaLista, janelasDoCardapio, lotadosDoCardapio, quandoAbre, situacaoDoHorario } from "@/features/delivery/regras/agendamento";
import { hojeLocalISO } from "@/utils/datas";
import { useCarrinho } from "./useCarrinho";
import { usePedirDeNovo } from "./usePedirDeNovo";
import { useRepetirEnquantoVisivel } from "./useRepetirEnquantoVisivel";
import CardapioLista from "./CardapioLista";
import ProdutoModal from "./ProdutoModal";
import SacolaModal from "./SacolaModal";
import CheckoutEntrega from "./CheckoutEntrega";
import QuandoReceber from "./QuandoReceber";
import CheckoutPagamento from "./CheckoutPagamento";
import Confirmacao from "./Confirmacao";
import MeusPedidos from "./MeusPedidos";
import BotaoFalarComALoja from "./BotaoFalarComALoja";
import "./vitrine.css";
import { LuHourglass, LuCircleAlert, LuStore } from "react-icons/lu";

const ENTREGA_INICIAL = {
  // Entrega é o padrão porque era o único caminho que existia — e continua
  // sendo o que a maioria quer. Quem vai buscar troca em um toque.
  tipo: "entrega",
  nome: "",
  telefone: "",
  cep: "",
  cidade: "",
  bairro: "",
  // Rua e número são campos separados na tela; o pedido continua
  // guardando a linha única (montarPayloadPedido junta os dois).
  rua: "",
  numero: "",
  complemento: "",
  taxa: 0,
};

/**
 * O que o aparelho lembra, já no formato da tela de hoje. Aparelho que
 * pediu ANTES de rua e número serem separados guardou a linha inteira em
 * `endereco` — sem desmontá-la, o cliente antigo abriria o formulário com
 * a rua em branco e teria de digitar tudo de novo.
 */
function entregaInicial() {
  const lembrado = entregaLembrada();
  const { endereco, ...resto } = lembrado;
  const antigo = !lembrado.rua && endereco ? separarRuaNumero(endereco) : null;
  return { ...ENTREGA_INICIAL, ...resto, ...(antigo ?? {}) };
}
const PAGAMENTO_INICIAL = { forma: "", trocoPara: "", levarMaquininha: false, cartaoTipo: "" };

// De quanto em quanto tempo a vitrine aberta confere o cardápio de novo (item
// que acabou, loja que abriu ou fechou) e, com "Meus pedidos" na tela, o
// andamento do pedido. Só com a aba à vista: escondida, o relógio para.
const INTERVALO_CARDAPIO_MS = 2 * 60 * 1000;
const INTERVALO_HISTORICO_MS = 45 * 1000;

/**
 * Por que não dá para pedir agora; vazio quando dá. Sem o campo
 * `recebe_pedidos` (servidor anterior à 20270201) o estabelecimento recebe
 * pedidos, como sempre recebeu.
 * @param {object|null} cardapio
 * @param {boolean} recusouSemPedidos o servidor já recusou um pedido por isso
 */
function motivoParaNaoPedir(cardapio, recusouSemPedidos) {
  const recebePedidos = cardapio?.recebe_pedidos !== false && !recusouSemPedidos;
  if (!recebePedidos) return RECADO_SEM_PEDIDOS_ONLINE;
  // Fechada, a loja que aceita pedido agendado manda os horários (20270420), e o
  // pedido segue até o fim (rodada 300 da main).
  if (cardapio?.aberto || janelasDoCardapio(cardapio).length > 0) return "";
  const abre = quandoAbre(cardapio?.abertura);
  return `O estabelecimento está fechado agora. ${abre ? `${abre}. ` : ""}Você pode pedir de novo quando ele abrir.`;
}

export default function CardapioPage() {
  // Qual loja mostrar: subdomínio > ?loja= > fallback (ver `slugDaVitrine`).
  // `origem === "query"` é a PRÉVIA — o dono conferindo a própria loja num
  // domínio que ainda não tem subdomínio por estabelecimento.
  const { slug, origem } = useMemo(() => slugDaVitrine(), []);
  const ehPrevia = origem === "query";

  // Marca (nome/logo) — cache por origem pinta certo já na 1ª tela.
  // Na prévia o cache é de OUTRO estabelecimento (o do endereço aberto), então
  // aqui não se lê nem se grava: ler pintaria a marca errada no primeiro quadro,
  // gravar faria a marca da loja em prévia vazar para o login de quem divide a
  // mesma origem — o cache é carimbado com o slug da ORIGEM, não com este.
  const [marca, setMarca] = useState(() => {
    if (ehPrevia) return { nome: "", logo: null };
    const cache = lerBrandingCache();
    if (cache?.nome || cache?.logo) return { nome: cache.nome ?? "", logo: cache.logo };
    return { nome: "", logo: null };
  });

  const [cardapio, setCardapio] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  // Contador de tentativas do carregamento — o "Tentar de novo" da tela de
  // falha só incrementa isto, e o efeito abaixo roda de novo por causa dele.
  const [tentativa, setTentativa] = useState(0);

  // Fluxo (bottom-sheets sobre o cardápio): produto | sacola | entrega |
  // horario (só com a loja fechada que agenda) | pagamento | confirmacao.
  // `produtoAberto` guarda o produto em edição.
  const [produtoAberto, setProdutoAberto] = useState(null);
  const [tela, setTela] = useState(null);
  // Já nasce com o que este aparelho lembra da última vez: redigitar nome,
  // cidade, bairro e rua a cada pedido é o atrito que faz desistir no meio,
  // e é justamente o que uma conta resolveria. A taxa NÃO é lembrada — ela
  // é resposta do servidor para um endereço num momento.
  const [entrega, setEntrega] = useState(entregaInicial);
  const [pagamento, setPagamento] = useState(PAGAMENTO_INICIAL);
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState(null);
  // O servidor recusou o pedido porque o estabelecimento não está recebendo
  // pedidos pelo cardápio online (C12). O cardápio foi carregado antes disso;
  // daqui em diante a vitrine trava o pedido como se o sinal tivesse vindo nele.
  const [recusouSemPedidos, setRecusouSemPedidos] = useState(false);
  // O dia e a hora do pedido agendado (rodada 300), ou null no pedido para
  // agora. Junto vai o "hoje" da loja quando ele escolheu, que é o que faz o
  // "amanhã" da tela ser o da loja, e se o servidor recusou este horário.
  const [marcado, setMarcado] = useState(null);

  const { itens, adicionar, remover, alterarQtd, limpar, quantidade } = useCarrinho(slug);
  // "Pedir de novo" de Meus pedidos: enche a sacola e guarda o que ela tem a
  // dizer sobre isso (o que não entrou, o que falta conferir).
  const pedirDeNovo = usePedirDeNovo({ cardapio, sacolaVazia: itens.length === 0, adicionar, limpar });

  // ── Acompanhar o pedido sem conta ──────────────────────────────────
  // O aparelho guarda uma identidade anônima e o pedido nasce carimbado
  // com ela. É o que faz o histórico existir "só de voltar na página",
  // sem cadastro e sem custo de SMS.
  // Um id por loja: o mesmo navegador não liga o cliente entre
  // estabelecimentos (ver deliveryDispositivo.js).
  const [dispositivo, setDispositivo] = useState(() => idDoDispositivo(slug));
  const [historico, setHistorico] = useState([]);
  const [carregandoHistorico, setCarregandoHistorico] = useState(false);
  const [erroHistorico, setErroHistorico] = useState(false);
  // Cada incremento é um pedido de recarga do histórico (abriu a tela,
  // mandou um pedido novo, clicou em "tentar de novo", e a cada 45 segundos
  // com a tela aberta).
  const [recargaHistorico, setRecargaHistorico] = useState(0);
  // Quando o histórico chegou pela última vez, para o "Atualizado há 1 min".
  const [historicoEm, setHistoricoEm] = useState(null);

  // WhatsApp da loja (rodada 250): o número do botão "Falar com a loja no
  // WhatsApp", no cardápio e em cada pedido de Meus pedidos. Sem número, ou
  // com o banco ainda sem a função, fica null e o botão não aparece.
  const [whatsappDaLoja, setWhatsappDaLoja] = useState(null);
  useEffect(() => {
    let ativo = true;
    lerWhatsappDaLoja(slug).then((numero) => {
      if (ativo) setWhatsappDaLoja(numero);
    });
    return () => {
      ativo = false;
    };
  }, [slug]);

  // ── White-label: aplica o tema do tenant (--gm-*) e a marca, igual ao
  //    pré-login. A vitrine toda usa var(--gm-*), então se recolore sozinha.
  useEffect(() => {
    let ativo = true;
    (async () => {
      const { data } = await buscarBrandingPorSlug(slug);
      if (!ativo || !data) return;
      const variaveis = {
        ...variaveisDoLayout(layoutDoTema(data.tema), varianteDoHorario(new Date().getHours())),
        ...gerarVariaveisTema(data.tema),
      };
      if (Object.keys(variaveis).length > 0) {
        limparVariaveisTema();
        aplicarVariaveisTema(variaveis);
      }
      const nome = nomeExibicaoTenant(data.tema, data.nome || "");
      setMarca({ nome, logo: logoUrlTenant(data.tema) });
      aplicarTituloDocumento(nome ? `${nome} · Delivery` : "Delivery");
      if (!ehPrevia) salvarBrandingCache({ nome, logo: logoUrlTenant(data.tema), variaveis });
    })();
    return () => {
      ativo = false;
    };
  }, [slug, ehPrevia]);

  // ── Carrega o cardápio público pelo slug.
  useEffect(() => {
    let ativo = true;
    (async () => {
      setCarregando(true);
      setErro("");
      const { data, error } = await carregarCardapio(slug);
      if (!ativo) return;
      if (error) {
        setErro("Não conseguimos carregar o cardápio agora. Tente novamente em instantes.");
        setCardapio(null);
      } else if (!data) {
        // Slug sem delivery configurado (RPC devolve NULL): endereço sem loja.
        setCardapio(null);
        setErro("");
      } else {
        setCardapio(data);
      }
      setCarregando(false);
    })();
    return () => {
      ativo = false;
    };
  }, [slug, tentativa]);

  // ── Cardápio em segundo plano ──────────────────────────────────────
  // O cardápio era lido uma vez só. O dono pausava a calabresa no meio do
  // checkout, o servidor recusava o pedido, e a vitrine continuava achando
  // que ela existia: a sacola não marcava nada, o cliente confirmava de novo
  // e levava a mesma recusa. A loja que abria depois de a página carregar
  // continuava "Fechado no momento" para sempre. Aqui o cardápio é lido de
  // novo sem a tela cheia de carregando: a sacola, a etapa aberta e o que
  // foi digitado ficam como estão, e revisarSacola marca o que mudou.
  // Cada leitura ganha um número na saída, e o cardápio que chega só entra na
  // tela se nenhuma leitura que saiu depois já entrou: a que começou antes e
  // chega depois não passa por cima. Falha não apaga o cardápio que já está
  // na tela, e não anula as outras leituras no ar (ajuste da rodada 292: a
  // leitura do toque que falhava descartava a releitura que dizia que a loja
  // fechou). Devolve o cardápio mais novo que entrou, ou null na falha.
  const leituraCardapio = useRef(0);
  const leituraNaTela = useRef({ numero: 0, cardapio: null });
  const atualizarCardapio = useCallback(async () => {
    const minha = ++leituraCardapio.current;
    const { data, error } = await carregarCardapio(slug);
    if (error || !data) return null;
    if (minha > leituraNaTela.current.numero) {
      leituraNaTela.current = { numero: minha, cardapio: data };
      setCardapio(data);
    }
    return leituraNaTela.current.cardapio;
  }, [slug]);
  useRepetirEnquantoVisivel(atualizarCardapio, INTERVALO_CARDAPIO_MS, !!cardapio);

  // Pedir de novo (rodada 292): a sacola refeita diz "com os preços de hoje",
  // e o cardápio acima pode ter até 2 minutos. O toque lê de novo antes de
  // montar, e a leitura entra também na página, porque é o cardápio dela que
  // manda no preço da sacola (revisarSacola). Se uma releitura que saiu depois
  // já entrou, o toque monta com ela: a sacola e a página contam o mesmo preço.
  const lerCardapioParaPedirDeNovo = useCallback(async () => {
    const cardapioDeAgora = await atualizarCardapio();
    if (!cardapioDeAgora) return { erro: true };
    return { cardapio: cardapioDeAgora, travado: motivoParaNaoPedir(cardapioDeAgora, recusouSemPedidos) };
  }, [atualizarCardapio, recusouSemPedidos]);

  // ── Histórico deste aparelho ───────────────────────────────────────
  // Carrega junto com o cardápio (não só ao abrir a tela): é o que deixa o
  // cabeçalho mostrar "Meus pedidos" apenas para quem tem algum, em vez de
  // oferecer uma tela vazia a quem chegou agora.
  useEffect(() => {
    if (!dispositivo) return;
    let ativo = true;
    setCarregandoHistorico(true);
    (async () => {
      const { data, error } = await meusPedidos(slug, dispositivo);
      if (!ativo) return;
      // Falha aqui não vira erro de página: histórico é conveniência, e
      // quem só quer pedir não pode ser interrompido por causa dele. E não
      // apaga o que já estava na tela: uma piscada de rede na atualização
      // automática faria os pedidos sumirem de "Meus pedidos".
      if (!error) {
        setHistorico(data);
        setHistoricoEm(Date.now());
      }
      setErroHistorico(!!error);
      setCarregandoHistorico(false);
    })();
    return () => {
      ativo = false;
    };
  }, [slug, dispositivo, recargaHistorico]);

  // "Meus pedidos" aberto se atualiza sozinho: é a única forma de o cliente
  // acompanhar o pedido, e ela congelava no status da hora em que a página
  // abriu ("Pedido recebido" com a comida já na rua).
  const recarregarHistorico = useCallback(() => setRecargaHistorico((n) => n + 1), []);
  useRepetirEnquantoVisivel(recarregarHistorico, INTERVALO_HISTORICO_MS, tela === "meus-pedidos");

  function abrirMeusPedidos() {
    setTela("meus-pedidos");
    recarregarHistorico();
  }

  const aberto = !!cardapio?.aberto;
  // Sem o campo (servidor anterior à 20270201) o estabelecimento recebe
  // pedidos, como sempre recebeu.
  const recebePedidos = cardapio?.recebe_pedidos !== false && !recusouSemPedidos;
  // Fechada, a loja que aceita pedido agendado manda os horários (20270420), e o
  // pedido segue até o fim. As outras só dizem quando abrem.
  const janelas = useMemo(() => janelasDoCardapio(cardapio), [cardapio]);
  // Os horários que já encheram (20270502), à parte dos que dá para marcar.
  const lotados = useMemo(() => lotadosDoCardapio(cardapio), [cardapio]);
  const agenda = recebePedidos && janelas.length > 0;
  const abre = quandoAbre(cardapio?.abertura);
  const podePedir = recebePedidos && (aberto || agenda);
  const hoje = cardapio?.abertura?.hoje ?? marcado?.hoje ?? hojeLocalISO();
  // Quem começou com a loja fechada, à espera de escolher um horário, precisa ler
  // que ela abriu e que o pedido vai para agora.
  const [viuFechada, setViuFechada] = useState(false);
  useEffect(() => {
    if (agenda) setViuFechada(true);
  }, [agenda]);
  // A loja que parou de agendar no meio diz isso na folha do horário, em vez de um
  // pagamento que o servidor recusaria.
  const depoisDaEntrega = agenda || (viuFechada && !aberto) ? "horario" : "pagamento";
  const situacao = situacaoDoHorario({ aberto, janelas, marcado, recusado: marcado?.recusado });
  const lotou = Boolean(marcado?.lotou) || janelaNaLista(lotados, marcado);
  // Sem poder pedir, a barra da sacola não existe: o pedido refeito entraria
  // escondido. O botão trava e diz por quê.
  const motivoSemPedir = motivoParaNaoPedir(cardapio, recusouSemPedidos);
  const retirada = entrega.tipo === "retirada";

  // Esquecer o aparelho é a saída de quem pediu no celular de outra
  // pessoa. Um id novo entra no lugar para o próximo pedido continuar
  // tendo acompanhamento. Sai junto o que ainda está na memória da página: a
  // sacola, que o Pedir de novo pode ter enchido com o pedido (e a observação)
  // dela, e o nome, telefone e endereço já digitados.
  function esquecerAparelho() {
    esquecerDispositivo();
    limpar();
    pedirDeNovo.esquecer();
    setEntrega(ENTREGA_INICIAL);
    setPagamento(PAGAMENTO_INICIAL);
    setMarcado(null);
    setHistorico([]);
    setHistoricoEm(null);
    setTela(null);
    setDispositivo(idDoDispositivo(slug));
  }


  // A sacola vive em sessionStorage e sobrevive à aba recarregada; o cardápio
  // é relido em segundo plano (acima). Se o dono mexer no cardápio no meio da
  // compra, o que está guardado deixa de bater com o que está no ar — e quem
  // descobria isso era o servidor, no último clique. Aqui a sacola é
  // conferida contra o cardápio mais recente, e é ELA que manda no preço mostrado.
  const revisao = useMemo(() => revisarSacola(itens, cardapio), [itens, cardapio]);
  const subtotal = revisao.subtotal;

  function onAdicionar(item) {
    adicionar(item);
    setProdutoAberto(null);
  }

  function refazerPedidoAntigo(refeito, modo) {
    pedirDeNovo.refazer(refeito, modo);
    setTela("sacola");
  }

  // Conferir troca a sacola pelo produto, um passo por vez; concluir ou
  // desistir volta para ela.
  function conferirItem(item) {
    if (pedirDeNovo.conferir(item)) setTela(null);
  }

  function fecharSacola() {
    pedirDeNovo.avisosLidos();
    setTela(null);
  }

  async function confirmarPedido() {
    if (enviando) return;
    setEnviando(true);
    // Tentativa nova começa sem a mensagem da anterior, senão o cliente
    // corrige o problema, dá certo, e a tela segue acusando o erro velho.
    setErro("");
    const payload = montarPayloadPedido({
      cliente: {
        nome: entrega.nome,
        telefone: entrega.telefone,
        // Só o primeiro pedido do aparelho mostra o campo, então na maioria
        // das vezes isto é undefined — e o payload manda null, que o
        // servidor entende como "não informou" e deixa o cadastro como está.
        dataNascimento: entrega.dataNascimento,
      },
      entrega,
      pagamento,
      itens,
      dispositivo,
      marcado: situacao === "marcado" ? marcado : null,
    });
    const { data, error } = await enviarPedido(slug, payload);
    setEnviando(false);
    if (error || !data?.ok) {
      // A recusa escrita pelo servidor passa inteira; falha de infraestrutura
      // vira frase em português (o cliente não pode ler stack em inglês).
      // O horário recusado tem o recado dele, com o que dá para fazer agora.
      if (recusaDoHorario(error)) setMarcado((atual) => atual && { ...atual, recusado: true, lotou: horarioLotou(error) });
      else setErro(mensagemDeErroDoPedido(error));
      if (recusaSemPedidosOnline(error)) setRecusouSemPedidos(true);
      setTela("pagamento");
      // A recusa quase sempre é o cardápio que mudou (item que acabou, loja
      // que fechou). Relido agora, a sacola marca a linha e o cabeçalho diz
      // se a loja está aberta, em vez de o cliente bater na mesma recusa.
      atualizarCardapio();
      return;
    }
    // O "hoje" da loja vai junto: é com ele que a confirmação diz "amanhã".
    setResultado({ ...data, hoje });
    setMarcado(null);
    setViuFechada(false);
    setTela("confirmacao");
    // Só lembra o que DEU CERTO: guardar um endereço recusado faria o
    // próximo pedido nascer com o erro já preenchido.
    lembrarEntrega(entrega);
    // E o pedido novo já entra no histórico, sem esperar o próximo carregamento.
    setRecargaHistorico((n) => n + 1);
    // A sacola morre AQUI, no aceite — não no "Voltar ao cardápio". Ela vive
    // em sessionStorage: quem fechava a aba (ou recarregava) na tela de
    // sucesso reencontrava os mesmos itens na barra da sacola, achava que o
    // pedido não tinha ido e mandava tudo de novo. Pedido duplicado, entrega
    // duplicada, cobrança duplicada — e o estabelecimento sem saber qual vale.
    limpar();
    pedirDeNovo.esquecer();
  }

  function fecharConfirmacao() {
    // Volta ao cardápio para um novo pedido (a sacola já foi limpa no
    // aceite, não aqui). Os dados de entrega voltam ao que o aparelho
    // lembra — zerar tudo faria a pessoa redigitar o endereço que ela
    // acabou de usar.
    setEntrega(entregaInicial());
    setPagamento(PAGAMENTO_INICIAL);
    setResultado(null);
    setTela(null);
    setErro("");
  }

  // ── Estados de página inteira (carregando / erro / sem loja) ───────
  if (carregando) {
    return (
      <div className="vitrine">
        <div className="vitrine__wrap">
          <div className="vitrine__estado">
            <div className="vitrine__estado-emoji"><LuHourglass aria-hidden="true" /></div>
            <p>Carregando o cardápio…</p>
          </div>
        </div>
      </div>
    );
  }

  if (!cardapio) {
    return (
      <div className="vitrine">
        <div className="vitrine__wrap">
          <div className="vitrine__estado">
            <div className="vitrine__estado-emoji">{erro ? <LuCircleAlert aria-hidden="true" /> : <LuStore aria-hidden="true" />}</div>
            <p>
              {erro ||
                "Este endereço ainda não tem delivery disponível. Confira o link do estabelecimento."}
            </p>
            {/* A frase mandava tentar de novo e não havia como: a porta de
                entrada do estabelecimento só saía dali recarregando o
                navegador — num celular, com a conexão oscilando, que é
                exatamente quando esta tela aparece. Só a FALHA é retentável;
                endereço sem delivery daria o mesmo nada, e um botão que não
                resolve nada é pior que botão nenhum. */}
            {erro && (
              <button
                type="button"
                className="vitrine__aviso-acao"
                onClick={() => setTentativa((n) => n + 1)}
              >
                Tentar de novo
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="vitrine">
      {/* Cabeçalho fixo com a marca do estabelecimento + status. Fica FORA
          do `__wrap`: ele é uma barra que atravessa a tela inteira, e quem
          centraliza o conteúdo dentro dela é o `__header-inner` (que o CSS
          sempre esperou). Dentro do wrap, a barra herdava a largura da
          coluna e o miolo ficava sem nenhum espaçamento — logo colado no
          canto e nome do estabelecimento embaixo dele, não ao lado. */}
      <header className="vitrine__header">
        <div className="vitrine__header-inner">
          {marca.logo ? (
            <img className="vitrine__logo" src={marca.logo} alt={marca.nome || "Logo"} />
          ) : null}
          <div>
            <p className="vitrine__marca">{marca.nome || "Cardápio"}</p>
            <span
              className={`vitrine__status ${podePedir && aberto ? "vitrine__status--aberto" : "vitrine__status--fechado"}`}
            >
              {!recebePedidos
                ? "Pedidos indisponíveis"
                : aberto ? "Aberto agora" : abre ? `Fechado. ${abre}` : "Fechado no momento"}
            </span>
            {/* Quem prefere buscar precisa saber disso ANTES de montar a
                sacola — descobrir só no checkout é descobrir tarde. */}
            {cardapio.permite_retirada && (
              <span className="vitrine__status vitrine__status--retirada">
                Retirada no local
              </span>
            )}
          </div>

          {/* Só aparece para quem tem pedido: oferecer "Meus pedidos" a
              quem chegou agora é oferecer uma tela vazia. */}
          {historico.length > 0 && (
            <button
              type="button"
              className="vitrine__meus-pedidos"
              onClick={abrirMeusPedidos}
            >
              Meus pedidos
            </button>
          )}
        </div>
      </header>

      <div className="vitrine__wrap">
        {/* Estabelecimento que não está recebendo pedidos pelo cardápio online:
            o cardápio continua à vista, o pedido trava antes da sacola. O
            recado é o mesmo da recusa do servidor e não fala do motivo. */}
        {!recebePedidos && (
          <div className="vitrine__aviso">
            {RECADO_SEM_PEDIDOS_ONLINE} Você pode ver o cardápio.
          </div>
        )}

        {/* Loja fechada: diz quando abre, quando se sabe. A que aceita pedido
            agendado convida a pedir; nas outras o pedido fica bloqueado. */}
        {recebePedidos && !aberto && (
          <div className="vitrine__aviso">
            O estabelecimento está fechado agora.{abre && ` ${abre}.`}{" "}
            {agenda
              ? "Você já pode deixar seu pedido agendado: monte a sacola e, no fim, escolha o dia e o horário."
              : abre
                ? `${lotados.length > 0 ? "Os horários para agendar estão todos lotados. " : ""}Você pode ver o cardápio e pedir quando ele abrir.`
                : "Você pode ver o cardápio, mas os pedidos abrem no horário de funcionamento."}
          </div>
        )}

        {/* Falar com a loja: dúvida antes de pedir (entrega no meu bairro?,
            tem sem cebola?). Aparece só com o WhatsApp da loja cadastrado,
            também com a loja fechada ou sem receber pedidos pelo cardápio. */}
        <BotaoFalarComALoja whatsapp={whatsappDaLoja} />

        {/* A falha de envio é mostrada dentro da folha de pagamento, onde o
            cliente está olhando. Aqui ela ficava atrás do modal e continuava
            na tela depois, acusando um erro que já passou. */}

        <CardapioLista cardapio={cardapio} onAbrirProduto={setProdutoAberto} />

        {/* Espaço para a barra fixa da sacola não cobrir o último card */}
        <div className={`vitrine__espaco-final${quantidade > 0 && podePedir ? " vitrine__espaco-final--com-sacola" : ""}`} />
      </div>

      {/* Barra fixa da sacola, só aparece com itens e loja recebendo pedido */}
      {quantidade > 0 && podePedir && (
        <div className="sacola-barra">
          <button
            className="sacola-barra__inner"
            onClick={() => setTela("sacola")}
            aria-label="Ver a sacola"
          >
            <span className="sacola-barra__badge">{quantidade}</span>
            <span>Ver sacola</span>
            <span className="btn__preco">{formatarPreco(subtotal)}</span>
          </button>
        </div>
      )}

      {/* Modais / bottom-sheets — um passo por vez */}
      {produtoAberto && (
        <ProdutoModal
          produto={produtoAberto}
          lojaAberta={podePedir}
          rotuloFechada={recebePedidos ? undefined : "Pedidos indisponíveis"}
          onFechar={() => setProdutoAberto(null)}
          onAdicionar={onAdicionar}
        />
      )}

      {pedirDeNovo.conferindo && (
        <ProdutoModal
          produto={pedirDeNovo.conferindo.produto}
          inicial={pedirDeNovo.conferindo}
          aviso={pedirDeNovo.conferindo.recado}
          lojaAberta={podePedir}
          rotuloFechada={recebePedidos ? undefined : "Pedidos indisponíveis"}
          onFechar={() => {
            pedirDeNovo.desistirDaConferencia();
            setTela("sacola");
          }}
          onAdicionar={(linha) => {
            pedirDeNovo.concluirConferencia(linha);
            setTela("sacola");
          }}
        />
      )}

      {tela === "sacola" && (
        <SacolaModal
          itens={revisao.linhas}
          subtotal={subtotal}
          pedidoMinimo={cardapio.pedido_minimo}
          temFora={revisao.temFora}
          temPrecoNovo={revisao.temPrecoNovo}
          refeito={pedirDeNovo.refeito}
          onConferir={conferirItem}
          onDeixarDeFora={pedirDeNovo.deixarDeFora}
          onFechar={fecharSacola}
          onAlterarQtd={alterarQtd}
          onRemover={remover}
          onAvancar={() => setTela("entrega")}
        />
      )}

      {tela === "entrega" && (
        <CheckoutEntrega
          slug={slug}
          dados={entrega}
          permiteRetirada={!!cardapio.permite_retirada}
          enderecoRetirada={cardapio.endereco_retirada ?? ""}
          escolheHorario={depoisDaEntrega === "horario"}
          onMudar={(patch) => setEntrega((d) => ({ ...d, ...patch }))}
          onVoltar={() => setTela("sacola")}
          onAvancar={() => setTela(depoisDaEntrega)}
        />
      )}

      {tela === "horario" && (
        <QuandoReceber
          janelas={janelas}
          lotados={lotados}
          aberto={aberto}
          abre={abre}
          hoje={hoje}
          marcado={marcado}
          retirada={retirada}
          onEscolher={(escolha) => setMarcado({ ...escolha, hoje })}
          onVoltar={() => setTela("entrega")}
          onAvancar={() => setTela("pagamento")}
          onDesistir={() => setTela(null)}
        />
      )}

      {tela === "pagamento" && (
        <CheckoutPagamento
          dados={pagamento}
          subtotal={subtotal}
          taxa={retirada ? 0 : entrega.taxa}
          retirada={retirada}
          onMudar={(patch) => setPagamento((d) => ({ ...d, ...patch }))}
          onVoltar={() => setTela(agenda ? "horario" : "entrega")}
          onConfirmar={confirmarPedido}
          situacao={situacao}
          marcado={marcado}
          hoje={hoje}
          lojaAberta={aberto}
          temHorarios={agenda}
          acabouDeAbrir={viuFechada && aberto}
          lotou={lotou}
          abre={abre}
          onEscolherHorario={() => { setErro(""); setTela("horario"); }}
          onParaAgora={() => setMarcado(null)}
          enviando={enviando}
          erro={erro}
          temFora={revisao.temFora}
          onVerSacola={() => setTela("sacola")}
        />
      )}

      {tela === "meus-pedidos" && (
        <MeusPedidos
          pedidos={historico}
          carregando={carregandoHistorico}
          erro={erroHistorico}
          atualizadoEm={historicoEm}
          onFechar={() => setTela(null)}
          onTentarDeNovo={recarregarHistorico}
          onEsquecer={esquecerAparelho}
          whatsappDaLoja={whatsappDaLoja}
          pedirDeNovo={{
            lerCardapio: lerCardapioParaPedirDeNovo,
            travado: motivoSemPedir,
            itensNaSacola: quantidade,
            onRefazer: refazerPedidoAntigo,
          }}
        />
      )}

      {tela === "confirmacao" && (
        <Confirmacao
          resultado={resultado}
          tempoPreparo={cardapio.tempo_preparo_min}
          slug={slug}
          onFechar={fecharConfirmacao}
        />
      )}
    </div>
  );
}
