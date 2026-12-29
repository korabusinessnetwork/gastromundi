import { useEffect, useId, useMemo, useState, useRef } from "react";
import { logAction } from "@/features/auditoria/dados/logger";
import C from "@/constants/colors";
import { varColor } from "@/lib/tema";
import { LuTrash2, LuPlus, LuTruck, LuLock, LuLockOpen, LuMessageCircle, LuStore, LuZap } from "react-icons/lu";
import {
  carregarConfigDelivery, atualizarConfigDelivery, mudarFaixaDeTaxa, faixaResumo, validarFaixa, formatarCep, temFaixasKm
} from "@/features/delivery/deliveryAdmin";
import { useCampoWhatsappDaLoja } from "@/features/delivery/hooks/useCampoWhatsappDaLoja";
import MapaRaioEntrega from "./MapaRaioEntrega";
import AgendamentoDaLoja from "./AgendamentoDaLoja";
import { geocodificarEndereco, sugerirEnderecos } from "@/features/delivery/delivery";
import { comUid } from "@/lib/uidLista";
import CampoDinheiro from "@/components/shared/CampoDinheiro";
import { mesmoValor } from "@/lib/dinheiroDigitado";
import "./AbaEntrega.css";

// O que a chave e o campo travados dizem ao passar o mouse, para quem não é da
// gerência: a configuração do delivery o banco só aceita da gestão (reteste 3
// pela tela da rodada 298, o mesmo padrão da aba Cardápio).
const SO_GERENCIA_CHAVE = "Só a gerência muda esta chave.";
const SO_GERENCIA_CAMPO = "Só a gerência muda este campo.";

// O pedido mínimo zero é "sem mínimo" e aparece vazio, com "Sem mínimo" no
// lugar do número (ajuste 2 da revisão da rodada 330): com "0,00" no campo,
// quem clicava e digitava 30 ficava com "0,0030", recusado. A troca vale só
// para o que veio do banco (ao abrir, ao gravar e ao sair do campo sem mudar
// nada), e não a cada tecla: olhando cada tecla, a digitação que passava por um
// zero ("0,50", ou "0,75" a partir de "0,50") recebia o vazio, o campo apagava
// o texto no meio, e de R$ 0,50 o "0,75" virava R$ 75 (ajuste 3 da revisão).
const minimoNaTela = (minimo) => (mesmoValor(minimo, 0) ? null : minimo);

// A linha da configuração como a aba mostra: as faixas com a chave estável e o
// pedido mínimo zero vazio.
const linhaNaTela = (linha) => ({
  ...linha,
  pedido_minimo: minimoNaTela(linha.pedido_minimo),
  faixas_taxa: comUid(linha.faixas_taxa ?? []),
});

// ════════════════════════════════════════════════════════════════
// ABA 3 — Entrega e taxas (config_delivery)
// ════════════════════════════════════════════════════════════════
// `onSalvou` (opcional) avisa o painel que a configuração foi gravada: na
// loja que nunca tinha salvo o delivery, é o que põe o cardápio online no ar
// (segurança A-1 da rodada 291), e o painel relê a vitrine.
//
// Quem não é da gerência (o caixa com a permissão de produtos) abre a aba só
// para conferir: o alto diz que é da gerência, cada chave e campo travados
// dizem o mesmo ao passar o mouse, e o texto que manda agir (desligar, deixar
// vazio, preencher, marcar no mapa) vira o que é verdade para ele, quem precisa
// fazer (reteste 3 pela tela da rodada 298).
export default function AbaEntrega({ isAdmin, tenant, currentUser, aviso, onSalvou }) {
  const [config, setConfig] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);

  // modo da taxa: "area" (bairro/CEP) ou "km" (por distância).
  const [modoTaxa, setModoTaxa] = useState("area");

  // endereço do estabelecimento (origem do mapa por km). O texto fica
  // editável aqui; ao "Localizar", geocodifica (Nominatim, grátis) e
  // posiciona o pino — que segue arrastável para o ajuste fino.
  const [enderecoOrigem, setEnderecoOrigem] = useState("");
  const [geocodificando, setGeocodificando] = useState(false);

  // Autocomplete do endereço (Nominatim, grátis): enquanto digita, sugere
  // opções para o dono escolher — sem precisar acertar o endereço exato.
  // Debounce + AbortController respeitam o limite do Nominatim (1 req/s) e
  // descartam buscas obsoletas. O cadeado (config.endereco_origem_bloqueado)
  // trava a escrita depois de salvo: some o autocomplete, o campo vira
  // somente-leitura e o pino para de arrastar — evita mexer na origem sem
  // querer (prevenção de erro > mensagem de erro, Princípio nº 1).
  const [sugestoes,         setSugestoes]         = useState([]);
  const [buscandoSugestoes, setBuscandoSugestoes] = useState(false);
  const [mostrarSugestoes,  setMostrarSugestoes]  = useState(false);
  const debounceRef = useRef(null);
  const abortRef    = useRef(null);

  useEffect(() => () => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    abortRef.current?.abort();
  }, []);

  // nova faixa em edição
  const [faixaTipo, setFaixaTipo] = useState("bairro");
  const [faixaBairro, setFaixaBairro] = useState("");
  const [faixaCepIni, setFaixaCepIni] = useState("");
  const [faixaCepFim, setFaixaCepFim] = useState("");
  const [faixaKmAte, setFaixaKmAte] = useState("");
  // A taxa é o campo de dinheiro (rodada 330): número, vazio (null) ou NaN.
  const [faixaTaxa, setFaixaTaxa] = useState(null);

  // O motivo da falha fica NA TELA, não num toast que some. Sem ele, uma
  // coluna que o banco ainda não tem deixava esta aba em "Carregando…"
  // para sempre, sem uma palavra sobre o que faltava — e a taxa de entrega
  // simplesmente não abria.
  const [erroConfig, setErroConfig] = useState("");
  const [tentativa, setTentativa] = useState(0);
  // O banco ainda sem a coluna do agendamento (antes da 20270420).
  const [semAgendamento, setSemAgendamento] = useState(false);

  // WhatsApp da loja (rodada 250): o número do botão "Falar com a loja no
  // WhatsApp" do cardápio online. O campo guarda só os dígitos e mostra com a
  // máscara; o aviso de número errado só aparece depois que a pessoa sai do
  // campo, como no telefone do checkout. Com o banco ainda sem a coluna (antes
  // da 20270308), o campo trava e diz por quê.
  //
  // A lógica do campo mora no gancho, a mesma das Configurações do computador e
  // do celular (rodada 275): o campo guarda o que está nele e o número do banco
  // que mostrou por último, e ao sair dele grava só se a pessoa mudou o que viu
  // (ajuste da revisão da rodada 250): comparar com a última linha do banco
  // gravava o número velho por cima do que outro aparelho tinha posto, só de
  // passar pelo campo.
  const idWhatsapp = useId();
  const whatsapp = useCampoWhatsappDaLoja();
  const { carregar: carregarWhatsapp, acompanhar: acompanharWhatsapp } = whatsapp;

  // Última versão que o banco confirmou (lida ou devolvida ao salvar). É com
  // ela que o pedido mínimo e o tempo de preparo sabem, ao sair do campo, se
  // o dono mudou alguma coisa (C11, Rodada 197).
  const ultimoSalvo = useRef(null);

  useEffect(() => {
    let ativo = true;
    (async () => {
      setCarregando(true);
      const { data, error, semWhatsappDaLoja: semColuna, semAgendamento: semAgenda } = await carregarConfigDelivery();
      if (!ativo) return;
      setCarregando(false);
      if (error) {
        setErroConfig(error.message || "Não foi possível carregar as configurações.");
        return;
      }
      setErroConfig("");
      const cfg =
        data || { aberto: false, pedido_minimo: 0, tempo_preparo_min: 30, horario: {}, faixas_taxa: [] };
      ultimoSalvo.current = cfg;
      setConfig(linhaNaTela(cfg));
      setEnderecoOrigem(cfg.endereco_origem || "");
      setSemAgendamento(!!semAgenda);
      carregarWhatsapp(cfg, { semWhatsappDaLoja: semColuna });
      setModoTaxa(temFaixasKm(cfg.faixas_taxa) ? "km" : "area");
    })();
    return () => { ativo = false; };
  }, [tentativa, carregarWhatsapp]);

  const set = (patch) => setConfig((c) => ({ ...c, ...patch }));

  // Põe na tela a linha como o banco a devolveu. O WhatsApp da loja vem nela
  // como o banco tem agora, e outro aparelho pode ter trocado ou apagado o
  // número: o campo acompanha, a não ser que a pessoa esteja no meio de uma
  // mudança nele, que continua dela até sair do campo.
  const mostrarSalvo = (salvo) => {
    ultimoSalvo.current = salvo;
    setConfig(linhaNaTela(salvo));
    acompanharWhatsapp(salvo);
  };

  // C11 (Rodada 197): grava SÓ os campos recebidos. A cópia desta aba foi lida
  // ao abrir e levava junto o `aberto` daquela leitura: mexer no pedido mínimo
  // reabria a loja fechada no botão do topo. Devolve se gravou.
  const salvar = async (campos) => {
    if (!tenant?.id) { aviso("Estabelecimento não identificado.", "err"); return false; }
    setSalvando(true);
    const { data, error } = await atualizarConfigDelivery(tenant.id, campos);
    setSalvando(false);
    if (error) { aviso("Não foi possível salvar.", "err"); return false; }
    mostrarSalvo(data || { ...config, ...campos });
    logAction(currentUser?.username, "delivery:config", { msg: "Configurações de entrega atualizadas", name: currentUser?.name, role: currentUser?.role });
    aviso("Configurações salvas.", "ok");
    onSalvou?.();
    return true;
  };

  // WhatsApp da loja: confere ao sair do campo e grava só se a pessoa mudou o
  // número que o campo mostrava. Número que não existe não chega ao banco: a
  // frase fica embaixo do campo até a pessoa corrigir. Vazio é válido e apaga o
  // número (o botão some do cardápio).
  const salvarWhatsapp = async () => {
    const r = whatsapp.conferir();
    if (!r.ok || !r.mudou) return;
    // O que a pessoa digitou enquanto gravava continua no campo, por gravar.
    if (await salvar({ whatsapp_loja: r.valor })) whatsapp.gravou(r);
  };

  // Campo de número salva ao sair dele, e só se o valor mudou: passar pelo
  // campo sem editar não grava nada.
  const salvarSeMudou = (campo) => {
    if (config?.[campo] === ultimoSalvo.current?.[campo]) return;
    salvar({ [campo]: config[campo] });
  };

  // O pedido mínimo é o campo de dinheiro (rodada 330): o que não dá para
  // entender não grava (a frase fica junto do campo), e o vazio é sem mínimo.
  // O campo recebe o valor como está, vazio inclusive: com o vazio trocado por
  // 0 na tela, apagar o mínimo reescrevia o campo como "0,00" e o 30 digitado
  // depois virava "0,0030" (ajuste 1 da revisão da rodada 330). Sair do campo
  // sem mudar o mínimo não grava, e o campo volta a mostrar o que o banco tem:
  // o "0" digitado na loja sem mínimo volta vazio, e não "0,00" (ajuste 3).
  const salvarPedidoMinimo = () => {
    const valor = config?.pedido_minimo;
    if (Number.isNaN(valor)) return;
    const minimo = valor ?? 0;
    const salvo = ultimoSalvo.current?.pedido_minimo ?? 0;
    if (mesmoValor(minimo, salvo)) {
      set({ pedido_minimo: minimoNaTela(salvo) });
      return;
    }
    salvar({ pedido_minimo: minimo });
  };

  // TD032 (Rodada 202): a faixa é posta ou tirada sobre a lista que o banco tem
  // agora, e não sobre a cópia desta aba. Sem isso, a faixa que outro aparelho
  // salvou depois que a aba abriu sumia na próxima gravação daqui. Devolve se
  // gravou.
  const mudarFaixa = async (mudanca) => {
    if (!tenant?.id) { aviso("Estabelecimento não identificado.", "err"); return false; }
    setSalvando(true);
    const { data, error, mudou } = await mudarFaixaDeTaxa(tenant.id, mudanca);
    setSalvando(false);
    if (error) { aviso("Não foi possível salvar.", "err"); return false; }
    if (data) mostrarSalvo(data);
    if (!mudou) {
      aviso("Essa faixa já tinha sido removida. A lista agora mostra o que está salvo.", "info");
      return false;
    }
    logAction(currentUser?.username, "delivery:config", { msg: "Configurações de entrega atualizadas", name: currentUser?.name, role: currentUser?.role });
    aviso("Configurações salvas.", "ok");
    onSalvou?.();
    return true;
  };

  const taxaNum = () => faixaTaxa ?? 0;

  const addFaixa = async () => {
    if (Number.isNaN(faixaTaxa)) return aviso("Confira a taxa da faixa: o aviso está junto do campo.", "err");
    let nova, erro;
    if (modoTaxa === "km") {
      nova = { tipo: "km", km_ate: parseFloat(String(faixaKmAte).replace(",", ".")) || 0, taxa: taxaNum() };
      erro = "Informe a distância do anel em km (maior que zero).";
    } else if (faixaTipo === "cep") {
      nova = { tipo: "cep", cep_ini: faixaCepIni, cep_fim: faixaCepFim, taxa: taxaNum() };
      erro = "Preencha os dois CEPs (8 dígitos, início ≤ fim).";
    } else {
      nova = { tipo: "bairro", bairro: faixaBairro, taxa: taxaNum() };
      erro = "Informe o nome do bairro.";
    }
    if (!validarFaixa(nova)) return aviso(erro, "err");
    // Os campos só esvaziam depois de gravar: se a gravação falha, o dono tenta
    // de novo sem redigitar.
    if (await mudarFaixa({ acao: "adicionar", faixa: nova })) {
      setFaixaBairro(""); setFaixaCepIni(""); setFaixaCepFim(""); setFaixaKmAte(""); setFaixaTaxa(null);
    }
  };

  const removerFaixa = (faixa) => mudarFaixa({ acao: "remover", faixa });

  // Ao arrastar o pino no mapa, grava a origem do estabelecimento.
  const definirOrigem = (lat, lng) => {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    salvar({ origem_lat: lat, origem_lng: lng });
  };

  // Geocodifica o endereço digitado (Nominatim, grátis) e posiciona o
  // pino. Se o endereço não for encontrado, guarda o texto mesmo assim e
  // pede para arrastar o pino à mão — nunca trava por causa de terceiro.
  const localizarPeloEndereco = async () => {
    const texto = enderecoOrigem.trim();
    if (!texto) {
      // Limpou o endereço: apaga só o texto, mantém o pino onde está.
      salvar({ endereco_origem: null });
      return;
    }
    setGeocodificando(true);
    const { data } = await geocodificarEndereco(texto);
    setGeocodificando(false);
    if (data) {
      salvar({ endereco_origem: texto, origem_lat: data.lat, origem_lng: data.lng });
      aviso("Endereço localizado no mapa. Arraste o pino se quiser ajustar.", "ok");
    } else {
      salvar({ endereco_origem: texto });
      aviso("Não encontramos esse endereço. Ele foi salvo, marque o ponto arrastando o pino no mapa.", "err");
    }
  };

  // Autocomplete: a cada letra (com debounce) busca sugestões no Nominatim.
  // AbortController cancela a busca anterior para não pintar resultado velho.
  const aoDigitarEndereco = (valor) => {
    setEnderecoOrigem(valor);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    abortRef.current?.abort();
    const texto = valor.trim();
    if (texto.length < 4) {
      setSugestoes([]); setMostrarSugestoes(false); setBuscandoSugestoes(false);
      return;
    }
    setBuscandoSugestoes(true);
    setMostrarSugestoes(true);
    debounceRef.current = setTimeout(async () => {
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      const { data } = await sugerirEnderecos(texto, { signal: ctrl.signal });
      if (ctrl.signal.aborted) return;
      setSugestoes(data || []);
      setBuscandoSugestoes(false);
    }, 450);
  };

  // Operador escolheu uma opção da lista: preenche o campo, posiciona o pino
  // e salva de uma vez — não precisa clicar em "Localizar".
  const escolherSugestao = (s) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    abortRef.current?.abort();
    setEnderecoOrigem(s.nome);
    setSugestoes([]); setMostrarSugestoes(false); setBuscandoSugestoes(false);
    salvar({ endereco_origem: s.nome, origem_lat: s.lat, origem_lng: s.lng });
    aviso("Endereço marcado no mapa. Arraste o pino se quiser ajustar.", "ok");
  };

  // Cadeado: depois de salvo, trava a escrita do endereço (e o pino do mapa).
  // Alterna o flag e persiste — some o autocomplete, o campo fica só-leitura.
  const alternarBloqueio = () => {
    const proximo = !config?.endereco_origem_bloqueado;
    setSugestoes([]); setMostrarSugestoes(false);
    salvar({ endereco_origem_bloqueado: proximo });
    aviso(proximo ? "Endereço bloqueado para edição." : "Endereço liberado para edição.", "ok");
  };

  // origem e aneisKm são PROPS do mapa (Leaflet). Memoizados por valor para
  // manter a referência estável entre renders — sem isso, cada re-render do
  // AbaEntrega (digitar, salvar, tick do pai) recria os objetos, o efeito do
  // mapa dispara e o fitBounds re-enquadra o mapa "toda hora". Só mudam quando
  // as coordenadas ou as faixas realmente mudam.
  // IMPORTANTE: estes hooks ficam ANTES do early-return de carregamento. Hook
  // depois de um `return` condicional viola as Regras dos Hooks — quando
  // `carregando` deixa de valer, o número de hooks aumenta entre renders
  // (React #310: "rendered more hooks than during the previous render").
  // Por isso usam `config?.` (config é null enquanto carrega).
  const aneisKm = useMemo(
    () => (config?.faixas_taxa || []).filter((f) => f?.tipo === "km"),
    [config?.faixas_taxa]
  );
  const origem = useMemo(
    () =>
      Number.isFinite(Number(config?.origem_lat)) && Number.isFinite(Number(config?.origem_lng))
        ? { lat: Number(config.origem_lat), lng: Number(config.origem_lng) }
        : null,
    [config?.origem_lat, config?.origem_lng]
  );

  if (carregando) {
    return <div className="delivery-view__carregando delivery-view__carregando--bloco">Carregando…</div>;
  }

  if (erroConfig || !config) {
    // Coluna que o banco ainda não tem é o caso mais comum aqui, e o
    // Postgres diz isso com todas as letras ("column ... does not exist").
    // Repassar o texto dele é o que transforma "não funciona" em "faltou
    // rodar a migração" sem ninguém precisar abrir o console.
    const faltaColuna = /column .* does not exist/i.test(erroConfig);
    return (
      <div className="delivery-view__aviso delivery-view__aviso--erro">
        <div>Não foi possível carregar a configuração de entrega.</div>
        {erroConfig && <div className="delivery-view__hint">{erroConfig}</div>}
        {faltaColuna && (
          <div className="delivery-view__hint">
            O sistema foi atualizado, mas uma parte dele ainda não. Avise o
            responsável pelo sistema para concluir a atualização.
          </div>
        )}
        <button
          type="button"
          onClick={() => setTentativa((n) => n + 1)}
          className="delivery-view__btn delivery-view__btn--sm"
        >
          Tentar de novo
        </button>
      </div>
    );
  }

  const readOnly = !isAdmin;
  const bloqueado = !!config?.endereco_origem_bloqueado;
  // O title de quem só confere; para a gerência, nada muda.
  const tituloChave = readOnly ? SO_GERENCIA_CHAVE : undefined;
  const tituloCampo = readOnly ? SO_GERENCIA_CAMPO : undefined;

  // Só as faixas do modo atual aparecem na lista (não misturar — "só km").
  const faixasVisiveis = (config.faixas_taxa || []).filter((f) =>
    modoTaxa === "km" ? f?.tipo === "km" : f?.tipo !== "km"
  );

  return (
    <div className="delivery-view__entrega">
      {/* O mesmo aviso da aba Cardápio; o espaço embaixo é o da coluna. */}
      {readOnly && (
        <div className="delivery-view__aviso delivery-view__aviso--info" role="note">
          <LuLock size={14} className="gm-icone-texto" aria-hidden="true" /> Só a gerência muda a entrega e as taxas. Aqui você confere a entrega e as taxas do delivery.
        </div>
      )}

      {/* Pedido mínimo + tempo de preparo */}
      <div className="delivery-view__entrega-basico">
        <div className="delivery-view__campo delivery-view__campo--metade">
          <label className="delivery-view__label">Pedido mínimo (R$)</label>
          {/* O zero que veio do banco é "sem mínimo" e chega aqui vazio
              (minimoNaTela); o que a pessoa digita vem como digitou. */}
          <CampoDinheiro className="delivery-view__input" valor={config.pedido_minimo} placeholder="Sem mínimo" disabled={readOnly} title={tituloCampo} onValor={(v) => set({ pedido_minimo: v })} onBlur={salvarPedidoMinimo} />
        </div>
        <div className="delivery-view__campo delivery-view__campo--metade">
          <label className="delivery-view__label">Tempo de preparo (min)</label>
          <input className="delivery-view__input" type="number" min="0" value={config.tempo_preparo_min ?? 30} disabled={readOnly} title={tituloCampo} onChange={(e) => set({ tempo_preparo_min: e.target.value })} onBlur={() => salvarSeMudou("tempo_preparo_min")} />
        </div>
      </div>

      {/* Retirada no local — vem ANTES da taxa de propósito: é o caminho
          que não depende de faixa nenhuma configurada, e quem está abrindo
          a loja hoje consegue vender por ele antes de desenhar as áreas
          de entrega. */}
      <div className="delivery-view__retirada">
        <label className="delivery-view__switch">
          <span>
            <span className="delivery-view__entrega-titulo">
              <LuStore size={16} color={varColor(C.accent)} /> Retirada no local
            </span>
            <span className="delivery-view__hint delivery-view__retirada-hint">
              O cliente escolhe buscar no balcão e não paga taxa. Aparece como opção
              na página do cardápio.
            </span>
          </span>
          <span className="delivery-view__toggle">
            <input
              type="checkbox"
              checked={!!config.permite_retirada}
              disabled={readOnly}
              title={tituloChave}
              onChange={(e) => salvar({ permite_retirada: e.target.checked })}
            />
            <span className="delivery-view__toggle-trilho" aria-hidden="true">
              <span className="delivery-view__toggle-botao" />
            </span>
          </span>
        </label>

        {/* Ligado sem endereço, o cliente leria "retire no local" sem saber
            onde é o local — então o servidor não oferece a opção e aqui a
            tela diz por quê, em vez de o dono achar que ligou e não ligou. */}
        {config.permite_retirada && !String(config.endereco_origem || "").trim() && (
          <div className="delivery-view__hint delivery-view__hint--erro">
            Falta o endereço do estabelecimento: sem ele a retirada não aparece
            para o cliente.{" "}
            {readOnly
              ? "A gerência precisa preencher o “Endereço do estabelecimento”, no modo de taxa por distância."
              : "Preencha em “Endereço do estabelecimento”, no modo de taxa por distância."}
          </div>
        )}
        {config.permite_retirada && String(config.endereco_origem || "").trim() && (
          <div className="delivery-view__hint">
            O cliente vai buscar em: <strong>{config.endereco_origem}</strong>
          </div>
        )}
      </div>

      {/* Aceite automático de pedidos */}
      <div className="delivery-view__retirada">
        <label className="delivery-view__switch">
          <span>
            <span className="delivery-view__entrega-titulo">
              <LuZap size={16} color={varColor(C.accent)} /> Aceitar pedidos automaticamente
            </span>
            <span className="delivery-view__hint delivery-view__retirada-hint">
              O pedido já entra em <strong>Em preparo</strong>, sem alguém precisar
              apertar &quot;Aceitar&quot;. Para cozinha que faz tudo o que entra.
            </span>
          </span>
          <span className="delivery-view__toggle">
            <input
              type="checkbox"
              checked={!!config.aceite_automatico}
              disabled={readOnly}
              title={tituloChave}
              onChange={(e) => salvar({ aceite_automatico: e.target.checked })}
            />
            <span className="delivery-view__toggle-trilho" aria-hidden="true">
              <span className="delivery-view__toggle-botao" />
            </span>
          </span>
        </label>
        {config.aceite_automatico && (
          <div className="delivery-view__hint">
            {/* Cancelar é da gerência (regras/acessoAoDelivery.js). */}
            {readOnly ? "A gerência continua podendo cancelar um pedido." : "Você continua podendo cancelar um pedido."}{" "}
            O que muda é que ninguém precisa estar olhando a tela para ele começar
            a ser feito. O aviso sonoro de pedido novo continua tocando igual.
          </div>
        )}
      </div>

      {/* Agendar pedido com a loja fechada */}
      <AgendamentoDaLoja
        config={config}
        readOnly={readOnly}
        podeConfigurar={Boolean(currentUser?.permissions?.configuracoes)}
        semColuna={semAgendamento}
        onSalvar={salvar}
      />

      {/* Confirmação no WhatsApp ao aceitar o pedido */}
      <div className="delivery-view__retirada">
        <label className="delivery-view__switch">
          <span>
            <span className="delivery-view__entrega-titulo">
              <LuMessageCircle size={16} color={varColor(C.accent)} /> Confirmar no WhatsApp
            </span>
            <span className="delivery-view__hint delivery-view__retirada-hint">
              Ao aceitar um pedido e ao marcar que saiu para entrega, abre o
              WhatsApp do cliente com a mensagem já escrita, você confere e
              envia. Grátis, sem integração.
            </span>
          </span>
          <span className="delivery-view__toggle">
            <input
              type="checkbox"
              checked={!!config.whatsapp_no_aceite}
              disabled={readOnly}
              title={tituloChave}
              onChange={(e) => salvar({ whatsapp_no_aceite: e.target.checked })}
            />
            <span className="delivery-view__toggle-trilho" aria-hidden="true">
              <span className="delivery-view__toggle-botao" />
            </span>
          </span>
        </label>
        {config.whatsapp_no_aceite && (
          <div className="delivery-view__hint">
            Abre uma aba a cada aceite e a cada saída para entrega.{" "}
            {!readOnly && "Se você move vários de uma vez, talvez prefira deixar desligado. "}
            O botão do WhatsApp no cartão do pedido continua ali para mandar
            quando quiser.
          </div>
        )}
      </div>

      {/* WhatsApp da loja: o número do botão "Falar com a loja no WhatsApp"
          do cardápio online. Fica junto da confirmação no WhatsApp porque é o
          mesmo assunto, a conversa entre a loja e o cliente, no sentido
          contrário. */}
      <div className="delivery-view__retirada">
        <label className="delivery-view__entrega-titulo" htmlFor={idWhatsapp}>
          <LuMessageCircle size={16} color={varColor(C.accent)} /> WhatsApp da loja
        </label>
        <span className="delivery-view__hint delivery-view__retirada-hint" id={`${idWhatsapp}-ajuda`}>
          Aparece no cardápio online como o botão Falar com a loja no WhatsApp, para o
          cliente tirar dúvidas e falar sobre o pedido.{" "}
          {readOnly ? "Sem número, o botão não aparece." : "Deixe vazio para esconder o botão."}
        </span>
        <input
          id={idWhatsapp}
          className="delivery-view__input aba-entrega__whatsapp"
          type="tel"
          inputMode="numeric"
          autoComplete="tel"
          placeholder="(11) 91234-5678"
          value={whatsapp.valorNaTela}
          disabled={readOnly || whatsapp.semWhatsappDaLoja}
          title={tituloCampo}
          aria-invalid={whatsapp.erro ? true : undefined}
          aria-describedby={`${idWhatsapp}-ajuda`}
          // Sem corte (ajuste 1 da revisão): o +55 colado sai, o resto fica
          // inteiro à vista e a validação recusa o que não for um número.
          onChange={(e) => whatsapp.digitar(e.target.value)}
          onBlur={salvarWhatsapp}
          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
        />
        {whatsapp.erro && (
          <div className="delivery-view__hint delivery-view__hint--erro" role="alert">
            {whatsapp.erro}
          </div>
        )}
        {whatsapp.semWhatsappDaLoja && (
          <div className="delivery-view__hint">
            Este campo fica disponível assim que a atualização do sistema terminar.
            O resto da configuração continua funcionando normalmente.
          </div>
        )}
      </div>

      {/* Taxa de entrega */}
      <div>
        <div className="delivery-view__entrega-titulo">
          <LuTruck size={16} color={varColor(C.accent)} /> Taxa de entrega
        </div>

        {/* Seletor de modo: por área (bairro/CEP) ou por distância (km) */}
        {isAdmin && (
          <div className="delivery-view__entrega-modos">
            {[
              { id: "area", label: "Por bairro / CEP" },
              { id: "km", label: "Por distância (km)" },
            ].map((m) => (
              <button
                key={m.id}
                onClick={() => setModoTaxa(m.id)}
                className={`delivery-view__btn delivery-view__btn--sm delivery-view__entrega-modo${modoTaxa === m.id ? " delivery-view__entrega-modo--ativo" : ""}`}
              >
                {m.label}
              </button>
            ))}
          </div>
        )}

        <div className="delivery-view__hint delivery-view__hint--taxa">
          {readOnly
            ? modoTaxa === "km"
              ? "A taxa é por distância, em anéis a partir do endereço do estabelecimento. Fora do maior anel, o cliente não consegue pedir."
              : "A taxa é por bairro ou por faixa de CEP. Quem estiver fora de todas as faixas não consegue pedir para entrega."
            : modoTaxa === "km"
              ? "Marque no mapa de onde você entrega e crie anéis por distância (ex.: até 2 km R$ 5, até 5 km R$ 8). Fora do maior anel, o cliente não consegue pedir."
              : "Cobre por bairro ou por faixa de CEP. Quem estiver fora de todas as faixas não consegue pedir para entrega."}
        </div>

        {/* Mapa visual (só no modo por distância) */}
        {modoTaxa === "km" && (
          <div className="delivery-view__entrega-mapa">
            {/* Endereço do estabelecimento → origem do mapa */}
            <div className="delivery-view__campo delivery-view__campo--endereco">
              <label className="delivery-view__label">
                Endereço do estabelecimento (ponto de partida das entregas)
              </label>
              <div className="delivery-view__endereco-linha">
                {/* wrapper relativo: a lista de sugestões flutua abaixo do input */}
                <div className="delivery-view__autocomplete delivery-view__autocomplete--endereco">
                  <input
                    className="delivery-view__input"
                    type="text"
                    placeholder="Rua, número, bairro, cidade"
                    value={enderecoOrigem}
                    disabled={readOnly || bloqueado || geocodificando}
                    title={tituloCampo}
                    autoComplete="off"
                    onChange={(e) => aoDigitarEndereco(e.target.value)}
                    onFocus={() => { if (sugestoes.length) setMostrarSugestoes(true); }}
                    onBlur={() => setTimeout(() => setMostrarSugestoes(false), 150)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !readOnly && !bloqueado) { setMostrarSugestoes(false); localizarPeloEndereco(); }
                      if (e.key === "Escape") setMostrarSugestoes(false);
                    }}
                  />
                  {!readOnly && !bloqueado && mostrarSugestoes && (
                    <ul className="delivery-view__sugestoes">
                      {buscandoSugestoes && sugestoes.length === 0 && (
                        <li className="delivery-view__sugestao-vazia">Buscando endereços…</li>
                      )}
                      {!buscandoSugestoes && sugestoes.length === 0 && (
                        <li className="delivery-view__sugestao-vazia">Nenhum endereço encontrado.</li>
                      )}
                      {sugestoes.map((s, i) => (
                        <li key={`${s.lat},${s.lng},${i}`}>
                          <button
                            type="button"
                            className="delivery-view__sugestao"
                            // onMouseDown (não onClick) para disparar antes do onBlur do input
                            onMouseDown={(e) => { e.preventDefault(); escolherSugestao(s); }}
                          >
                            {s.nome}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {!readOnly && !bloqueado && (
                  <button
                    onClick={localizarPeloEndereco}
                    disabled={geocodificando}
                    className="delivery-view__btn delivery-view__btn--sm delivery-view__btn--primario delivery-view__btn--localizar"
                  >
                    {geocodificando ? "Localizando…" : "Localizar no mapa"}
                  </button>
                )}

                {/* Cadeado: trava a escrita do endereço depois de salvo */}
                {!readOnly && (
                  <button
                    type="button"
                    onClick={alternarBloqueio}
                    className={`delivery-view__cadeado${bloqueado ? " delivery-view__cadeado--travado" : ""}`}
                    title={bloqueado ? "Endereço bloqueado, toque para liberar a edição" : "Bloquear edição do endereço"}
                    aria-label={bloqueado ? "Liberar edição do endereço" : "Bloquear edição do endereço"}
                    aria-pressed={bloqueado}
                  >
                    {bloqueado ? <LuLock size={18} /> : <LuLockOpen size={18} />}
                  </button>
                )}
              </div>
              {!readOnly && (
                <div className="delivery-view__hint delivery-view__hint--campo">
                  {bloqueado
                    ? "Endereço bloqueado. Toque no cadeado para liberar a edição."
                    : "Comece a digitar e escolha uma sugestão, o pino vai para lá. Você ainda pode arrastá-lo para o ajuste fino, ou travar com o cadeado."}
                </div>
              )}
            </div>

            <MapaRaioEntrega
              origem={origem}
              aneis={aneisKm}
              onOrigemChange={definirOrigem}
              readOnly={readOnly || bloqueado}
            />
            {!origem && (
              <div className="delivery-view__hint delivery-view__hint--erro">
                {readOnly
                  ? "Falta o ponto de partida no mapa, e sem ele o cálculo por distância não funciona. A gerência precisa marcar."
                  : "Marque o ponto de partida no mapa, sem ele o cálculo por distância não funciona."}
              </div>
            )}
          </div>
        )}

        <div className="delivery-view__faixas">
          {faixasVisiveis.length === 0 && (
            <div className="delivery-view__hint">Nenhuma faixa cadastrada ainda.</div>
          )}
          {faixasVisiveis.map((f) => (
            <div key={f.uid} className="delivery-view__faixa">
              <span className="delivery-view__faixa-texto">{faixaResumo(f)}</span>
              {isAdmin && (
                <button aria-label="Excluir" onClick={() => removerFaixa(f)} disabled={salvando} className="delivery-view__modal-fechar">
                  <LuTrash2 size={14} />
                </button>
              )}
            </div>
          ))}
        </div>

        {isAdmin && (
          <div className="delivery-view__faixa-nova">
            {modoTaxa === "area" && (
              <div className="delivery-view__faixa-tipos">
                {["bairro", "cep"].map((t) => (
                  <button
                    key={t}
                    onClick={() => setFaixaTipo(t)}
                    className={`delivery-view__btn delivery-view__btn--sm delivery-view__faixa-tipo${faixaTipo === t ? " delivery-view__faixa-tipo--ativo" : ""}`}
                  >
                    {t === "bairro" ? "Por bairro" : "Por CEP"}
                  </button>
                ))}
              </div>
            )}
            {/* A taxa é o campo de dinheiro (rodada 330); a frase do valor que
                não dá para entender vem debaixo da linha inteira. */}
            <CampoDinheiro className="delivery-view__input delivery-view__input--taxa" valor={faixaTaxa} onValor={setFaixaTaxa} placeholder="Taxa R$" aria-label="Taxa da faixa">
              {(campoTaxa, avisoTaxa) => (
                <>
                  <div className="delivery-view__faixa-campos">
                    {modoTaxa === "km" ? (
                      <input className="delivery-view__input delivery-view__input--faixa" type="number" min="0" step="0.1" value={faixaKmAte} onChange={(e) => setFaixaKmAte(e.target.value)} placeholder="Até quantos km" />
                    ) : faixaTipo === "bairro" ? (
                      <input className="delivery-view__input delivery-view__input--faixa" value={faixaBairro} onChange={(e) => setFaixaBairro(e.target.value)} placeholder="Bairro" maxLength={60} />
                    ) : (
                      <>
                        <input className="delivery-view__input delivery-view__input--faixa-cep" value={formatarCep(faixaCepIni)} onChange={(e) => setFaixaCepIni(e.target.value)} placeholder="CEP inicial" />
                        <input className="delivery-view__input delivery-view__input--faixa-cep" value={formatarCep(faixaCepFim)} onChange={(e) => setFaixaCepFim(e.target.value)} placeholder="CEP final" />
                      </>
                    )}
                    {campoTaxa}
                    <button onClick={addFaixa} disabled={salvando} className="delivery-view__btn delivery-view__btn--primario delivery-view__btn--add-faixa">
                      <LuPlus size={14} /> Adicionar
                    </button>
                  </div>
                  {avisoTaxa}
                </>
              )}
            </CampoDinheiro>
          </div>
        )}
      </div>
    </div>
  );
}
