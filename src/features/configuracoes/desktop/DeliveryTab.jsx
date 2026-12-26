import { useState, useEffect, useId, useRef } from "react";
import { useSessao } from "@/context/AppContext";
import { logAction } from "@/features/auditoria/dados/logger";
import { carregarConfigDelivery, atualizarConfigDelivery } from "@/features/delivery/deliveryAdmin";
import { useCampoWhatsappDaLoja } from "@/features/delivery/hooks/useCampoWhatsappDaLoja";
import { mensagemDoSalvarDoDelivery } from "@/features/delivery/regras/admin";
import {
  DIAS_SEMANA, HORARIO_PADRAO, normalizarHorario, horarioValido, resumoHorario, deliveryDeveEstarAberto
} from "@/features/delivery/regras/deliveryHorario";
import { faixaNova, horarioParaEdicao } from "@/features/delivery/regras/edicaoHorario";
import DiasFechados from "@/features/delivery/componentes/DiasFechados";
import "./DeliveryTab.css";

// A frase de quando o Salvar encontra o WhatsApp da loja com um número que não
// existe: nada vai para o banco, nem o horário mexido junto.
const NADA_SALVO_WHATSAPP = "Nada foi salvo: confira o número do WhatsApp da loja.";

export default function DeliveryTab({ sz }) {
  const { tenant, currentUser } = useSessao();
  const [config, setConfig] = useState(null);
  const [horario, setHorario] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [okMsg, setOkMsg] = useState("");
  // Rodada 300: o recado do toque numa chave fica no cartão dela, onde a pessoa
  // está olhando. No pé da aba ele caía embaixo do cartão do WhatsApp, fora da
  // tela num computador comum, e sem ser anunciado. `{ campo, texto, erro }`.
  const [recadoDaChave, setRecadoDaChave] = useState(null);

  // WhatsApp da loja (rodada 275): o número do botão "Falar com a loja no
  // WhatsApp" do cardápio online, o mesmo campo da aba Entrega do delivery, com
  // a mesma lógica (o gancho). Aqui ele grava pelo Salvar, junto com o horário,
  // e só quando a pessoa mudou o número que o campo mostrava.
  const idWhatsapp = useId();
  const idAjudaEspelho = useId();
  const campoWhatsappRef = useRef(null);
  const whatsapp = useCampoWhatsappDaLoja();
  const { carregar: carregarWhatsapp } = whatsapp;

  // Carga inicial: lê a config do tenant e semeia o rascunho do horário.
  useEffect(() => {
    let ativo = true;
    (async () => {
      setCarregando(true);
      const { data, error, semWhatsappDaLoja } = await carregarConfigDelivery();
      if (!ativo) return;
      if (error) {
        setErro("Não foi possível carregar a configuração do delivery.");
        setCarregando(false);
        return;
      }
      const base = data || { aberto: false, pedido_minimo: 0, tempo_preparo_min: 30, horario: {}, faixas_taxa: [] };
      setConfig(base);
      setHorario(horarioParaEdicao(base.horario));
      carregarWhatsapp(base, { semWhatsappDaLoja });
      setErro("");
      setCarregando(false);
    })();
    return () => { ativo = false; };
  }, [carregarWhatsapp]);

  const setCampo = (patch) => { setHorario((h) => ({ ...h, ...patch })); setOkMsg(""); setRecadoDaChave(null); };

  // Ligar o agendamento pela 1ª vez parte de um padrão amigável (todos os
  // dias, 18:00–23:00) para o dono ajustar — nunca liga vazio.
  const alternarAuto = () => {
    setOkMsg("");
    setRecadoDaChave(null);
    setHorario((h) => {
      if (h.auto) return { ...h, auto: false };
      const vazio = h.faixas.length === 0 && h.dias.length === 0;
      if (vazio) {
        return { auto: true, dias: [...HORARIO_PADRAO.dias], faixas: [faixaNova()] };
      }
      // Já tinha algo configurado: religa preservando, mas garante ao menos
      // uma faixa visível para o dono editar.
      return { ...h, auto: true, faixas: h.faixas.length ? h.faixas : [faixaNova()] };
    });
  };

  const alternarDia = (id) =>
    setCampo({
      dias: horario.dias.includes(id)
        ? horario.dias.filter((d) => d !== id)
        : [...horario.dias, id].sort((a, b) => a - b),
    });

  // Faixas de horário: cada uma é uma janela abre/fecha; valem para todos os
  // dias marcados. O dono pode ter várias no mesmo dia (ex.: almoço e jantar).
  const setFaixa = (i, patch) =>
    setCampo({ faixas: horario.faixas.map((f, idx) => (idx === i ? { ...f, ...patch } : f)) });
  const addFaixa = () => setCampo({ faixas: [...horario.faixas, faixaNova()] });
  const removeFaixa = (i) => setCampo({ faixas: horario.faixas.filter((_, idx) => idx !== i) });

  // Espelhar o desabilitado do PDV no cardápio online. Grava na hora (não
  // entra no rascunho do horário): é uma chave só, e esperar um "Salvar"
  // que pertence a outro bloco confundiria. Falhou, volta ao que era e diz.
  // C11 (Rodada 197): grava só a chave, nunca a linha inteira desta cópia.
  const alternarChave = async (campo, mensagens) => {
    if (!tenant?.id || salvando) return;
    const anterior = !!config?.[campo];
    const proximo = { ...config, [campo]: !anterior };
    setConfig(proximo);
    setOkMsg("");
    setErro("");
    setRecadoDaChave(null);
    setSalvando(true);
    const { data, error } = await atualizarConfigDelivery(tenant.id, { [campo]: !anterior });
    setSalvando(false);
    if (error) {
      setConfig((c) => ({ ...c, [campo]: anterior }));
      setRecadoDaChave({ campo, texto: "Não foi possível salvar essa opção. Nada mudou.", erro: true });
      return;
    }
    setConfig(data || proximo);
    // A linha devolvida traz o WhatsApp da loja como o banco tem agora (outro
    // aparelho pode tê-lo trocado): o campo acompanha, se a pessoa não está
    // mexendo nele.
    if (data) whatsapp.acompanhar(data);
    setRecadoDaChave({ campo, texto: anterior ? mensagens.desligou : mensagens.ligou, erro: false });
  };

  // O recado da chave, dentro do cartão dela: o de sucesso é status, o de
  // falha é alerta, e os dois o leitor de tela anuncia.
  const recadoDa = (campo) => recadoDaChave?.campo === campo && (
    <div
      role={recadoDaChave.erro ? "alert" : "status"}
      className={`delivery-tab__recado-chave delivery-tab__recado-chave--${recadoDaChave.erro ? "erro" : "ok"}`}
    >
      {recadoDaChave.texto}
    </div>
  );

  const valido = horario ? horarioValido(horario) : false;
  const horarioAlterado =
    !!config && !!horario &&
    JSON.stringify(normalizarHorario(config.horario)) !== JSON.stringify(normalizarHorario(horario));
  const preview = horario ? resumoHorario(horario) : null;
  // Salvar liga quando o horário ou o WhatsApp da loja mudou. O horário mexido
  // precisa estar completo; o número é conferido ao tocar em Salvar, para a
  // pessoa ver a frase do que falta em vez de um botão apagado sem motivo.
  const podeSalvar = !salvando && (horarioAlterado || whatsapp.mudou) && (!horarioAlterado || valido);

  const salvar = async () => {
    if (!tenant?.id) { setErro("Estabelecimento não identificado."); return; }
    if (!podeSalvar) return;
    // O número confere antes de qualquer gravação. Número que não existe: a
    // frase fica embaixo do campo, o cursor vai para ele e nada é gravado, nem
    // o horário. Um Salvar que grava metade deixaria a pessoa achando que o
    // número também foi.
    const numero = whatsapp.conferir();
    setRecadoDaChave(null);
    if (!numero.ok) {
      setOkMsg("");
      setErro(NADA_SALVO_WHATSAPP);
      campoWhatsappRef.current?.focus();
      return;
    }
    // C11 (Rodada 197): grava só o que foi mexido aqui. O horário vai quando
    // mudou e, com o agendamento ligado, junto do `aberto` que ele pede para
    // agora (o operador vê o efeito na hora); desligado ou incompleto (null),
    // o `aberto` nem vai: a cópia desta tela pode estar velha, e o botão do
    // Delivery pode ter mudado depois dela. O WhatsApp da loja vai só quando a
    // pessoa mudou o número que o campo mostrava: mandar o número lido ao abrir
    // desfaria a troca feita em outro aparelho (rodada 275).
    const campos = {};
    if (horarioAlterado) {
      const desejado = deliveryDeveEstarAberto(horario, new Date(), config?.dias_fechados);
      campos.horario = horario;
      if (desejado !== null) campos.aberto = desejado;
    }
    if (numero.mudou) campos.whatsapp_loja = numero.valor;
    if (Object.keys(campos).length === 0) return;
    setSalvando(true);
    setErro("");
    const { data, error } = await atualizarConfigDelivery(tenant.id, campos);
    setSalvando(false);
    if (error) { setErro("Não foi possível salvar. Tente novamente."); return; }
    const salvo = data || { ...config, ...campos };
    setConfig(salvo);
    setHorario(horarioParaEdicao(salvo.horario));
    if (data) whatsapp.acompanhar(data);
    if (numero.mudou) whatsapp.gravou(numero, data);
    setOkMsg(mensagemDoSalvarDoDelivery({
      horario: horarioAlterado ? horario : null,
      whatsapp: numero.mudou ? numero : null,
    }));
    if (horarioAlterado) {
      logAction(currentUser?.username, "delivery:horario", {
        msg: horario.auto ? `Delivery automático: ${preview || "configurado"}` : "Delivery automático desligado",
        name: currentUser?.name,
        role: currentUser?.role,
      });
    }
    if (numero.mudou) {
      logAction(currentUser?.username, "delivery:config", {
        msg: numero.valor ? "WhatsApp da loja atualizado" : "WhatsApp da loja apagado",
        name: currentUser?.name,
        role: currentUser?.role,
      });
    }
  };

  if (carregando || !horario) {
    return <div className="delivery-tab__estado delivery-tab__estado--carregando" style={{ "--geral-pad": `${sz.pad}px` }}>Carregando…</div>;
  }

  return (
    <div className="geral-tab" style={{ "--geral-pad": `${sz.pad}px` }}>
      {/* Liga/desliga o agendamento */}
      <div className="geral-tab__card">
        <div className="geral-tab__texto">
          <div className="geral-tab__titulo">Abrir e fechar automaticamente</div>
          <div className="geral-tab__ajuda">
            O delivery abre e fecha sozinho nos dias e horários escolhidos.
            Deixe desligado para controlar na mão pelo botão do delivery.
          </div>
        </div>
        <button
          type="button"
          onClick={alternarAuto}
          className={`geral-tab__toggle${horario.auto ? " geral-tab__toggle--ligada" : ""}`}
          aria-pressed={horario.auto}
          aria-label="Abrir e fechar o delivery automaticamente"
        >
          <span className="geral-tab__toggle-bolinha" />
        </button>
      </div>

      {/* Produto novo do PDV entra sozinho no cardápio online. É o par do
          botão de importar: sem isto, cadastrar no PDV e esquecer de
          importar deixa o item invisível para quem pede pela internet, e
          ninguém percebe. */}
      <div className="geral-tab__card">
        <div className="geral-tab__texto">
          <div className="geral-tab__titulo">Publicar produto novo automaticamente</div>
          <div className="geral-tab__ajuda">
            {config?.sincronizar_automatico
              ? "Ligado: todo produto novo do Cadastro Produtos já entra no cardápio online. Insumo, item de produção e produto sem preço nunca entram."
              : "Desligado: o produto novo só vai para o delivery quando você importar. Use isso se o cardápio online for menor que o do salão."}
          </div>
          {recadoDa("sincronizar_automatico")}
        </div>
        <button
          type="button"
          onClick={() => alternarChave("sincronizar_automatico", {
            ligou: "Produto novo passa a entrar sozinho no cardápio online.",
            desligou: "Produto novo volta a entrar só pela importação.",
          })}
          disabled={salvando}
          className={`geral-tab__toggle${config?.sincronizar_automatico ? " geral-tab__toggle--ligada" : ""}`}
          aria-pressed={!!config?.sincronizar_automatico}
          aria-label="Publicar produto novo do PDV automaticamente no cardápio online"
        >
          <span className="geral-tab__toggle-bolinha" />
        </button>
      </div>

      {/* O texto diz o que acontece nos DOIS estados. Rodada 292: o cardápio
          online só mostra produto à venda no PDV (cardapio_publico e
          criar_pedido_delivery exigem products.active), então desabilitar no
          cadastro tira do site com a opção ligada ou desligada. O que ela muda
          é a chave do produto no Delivery (gatilho da 20261213): ligada,
          desliga junto e, ao reabilitar, liga mesmo que o dono a tivesse
          desligado antes (o gatilho grava disponivel = active); desligada,
          fica como estava. Tirar do delivery nunca mexe no balcão.
          Ajuste da revisão: o título fica como está (decisão do dono), e com
          a chave desligada ele sozinho sugere que desabilitar não tira do
          site; por isso o texto de ajuda descreve a chave para o leitor de
          tela (aria-describedby). */}
      <div className="geral-tab__card">
        <div className="geral-tab__texto">
          <div className="geral-tab__titulo">Desabilitar no cadastro tira do cardápio online</div>
          <div className="geral-tab__ajuda" id={idAjudaEspelho}>
            {config?.espelhar_desabilitado
              ? "Ligado: desabilitar em Cadastro Produtos tira o produto do cardápio online e desliga também a chave dele no Delivery. Ao reabilitar, a chave do Delivery liga, mesmo que estivesse desligada antes, e o produto volta ao cardápio online. Tirar do delivery nunca tira do balcão."
              : "Desligado: desabilitar em Cadastro Produtos tira o produto do cardápio online do mesmo jeito, porque o cardápio online só mostra o que está à venda no PDV. Só a chave dele no Delivery continua como estava: ao reabilitar, o produto volta ao cardápio online se essa chave estiver ligada. Tirar do delivery nunca tira do balcão."}
          </div>
          {recadoDa("espelhar_desabilitado")}
        </div>
        <button
          type="button"
          onClick={() => alternarChave("espelhar_desabilitado", {
            ligou: "Desabilitar no cadastro agora desliga também a chave do produto no Delivery.",
            desligou: "Desabilitar no cadastro agora deixa a chave do produto no Delivery como está.",
          })}
          disabled={salvando}
          className={`geral-tab__toggle${config?.espelhar_desabilitado ? " geral-tab__toggle--ligada" : ""}`}
          aria-pressed={!!config?.espelhar_desabilitado}
          aria-label="Desabilitar no cadastro do PDV tira o produto do cardápio online"
          aria-describedby={idAjudaEspelho}
        >
          <span className="geral-tab__toggle-bolinha" />
        </button>
      </div>

      {horario.auto && (
        <div className="geral-tab__card delivery-tab__detalhes">
          {/* Dias de atendimento */}
          <div className="delivery-tab__bloco">
            <div className="delivery-tab__rotulo">Dias de atendimento</div>
            <div className="delivery-tab__dias">
              {DIAS_SEMANA.map((d) => {
                const on = horario.dias.includes(d.id);
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => alternarDia(d.id)}
                    className={`delivery-tab__dia${on ? " delivery-tab__dia--on" : ""}`}
                    title={d.label}
                    aria-pressed={on}
                  >
                    {d.curto}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Horários de abertura e fechamento (uma ou mais janelas por dia) */}
          <div className="delivery-tab__bloco">
            <div className="delivery-tab__rotulo">Horários</div>
            <div className="delivery-tab__faixas">
              {horario.faixas.map((f, i) => (
                <div className="delivery-tab__faixa" key={f.uid}>
                  <div className="delivery-tab__horas">
                    <label className="delivery-tab__hora">
                      <span>Abre</span>
                      <input
                        type="time"
                        value={f.abre || ""}
                        onChange={(e) => setFaixa(i, { abre: e.target.value })}
                        className="delivery-tab__time"
                      />
                    </label>
                    <span className="delivery-tab__ate">às</span>
                    <label className="delivery-tab__hora">
                      <span>Fecha</span>
                      <input
                        type="time"
                        value={f.fecha || ""}
                        onChange={(e) => setFaixa(i, { fecha: e.target.value })}
                        className="delivery-tab__time"
                      />
                    </label>
                  </div>
                  {horario.faixas.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeFaixa(i)}
                      className="delivery-tab__faixa-remover"
                      aria-label={`Remover o horário ${i + 1}`}
                      title="Remover este horário"
                    >
                      Remover
                    </button>
                  )}
                </div>
              ))}
            </div>
            <button type="button" onClick={addFaixa} className="delivery-tab__add-faixa">
              + Adicionar horário
            </button>
            <div className="delivery-tab__dica">
              Pode ter vários horários no mesmo dia (ex.: 08:00–10:00, 11:00–14:00
              e 18:00–00:00). Fecha depois da meia-noite? Basta pôr uma hora menor
              (ex.: abre 18:00, fecha 02:00).
            </div>
          </div>

          {/* Prévia amigável / o que falta preencher */}
          <div className={`delivery-tab__preview${preview ? "" : " delivery-tab__preview--pendente"}`}>
            {preview
              ? <>Vai abrir <strong>{preview}</strong>.</>
              : "Escolha pelo menos um dia e horários de abrir e fechar diferentes."}
          </div>
        </div>
      )}

      <DiasFechados className="geral-tab__card" config={config} onMudarConfig={setConfig} />

      {/* WhatsApp da loja: o número do botão "Falar com a loja no WhatsApp" do
          cardápio online, o mesmo campo da aba Entrega do delivery. Fica por
          último, logo acima do Salvar, porque é ele que grava o número: a
          próxima ação está à vista de quem acabou de digitar. */}
      <div className="geral-tab__card geral-tab__card--coluna">
        <div className="geral-tab__texto">
          <label className="geral-tab__titulo delivery-tab__whatsapp-titulo" htmlFor={idWhatsapp}>
            WhatsApp da loja
          </label>
          <div className="geral-tab__ajuda" id={`${idWhatsapp}-ajuda`}>
            Aparece no cardápio online como o botão Falar com a loja no WhatsApp, para o
            cliente tirar dúvidas e falar sobre o pedido. Deixe vazio para esconder o botão.
          </div>
        </div>
        <div className="delivery-tab__whatsapp-campo">
          <input
            ref={campoWhatsappRef}
            id={idWhatsapp}
            className="delivery-tab__campo"
            type="tel"
            inputMode="numeric"
            autoComplete="tel"
            placeholder="(11) 91234-5678"
            value={whatsapp.valorNaTela}
            disabled={whatsapp.semWhatsappDaLoja}
            aria-invalid={whatsapp.erro ? true : undefined}
            aria-describedby={`${idWhatsapp}-ajuda${whatsapp.erro ? ` ${idWhatsapp}-erro` : ""}`}
            onChange={(e) => {
              whatsapp.digitar(e.target.value);
              setOkMsg("");
              setErro((atual) => (atual === NADA_SALVO_WHATSAPP ? "" : atual));
            }}
            // Confere ao sair do campo, como no telefone do checkout: a frase
            // aparece antes de a pessoa tocar em Salvar. Quem grava é o Salvar.
            onBlur={() => whatsapp.conferir()}
            onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
          />
          {whatsapp.erro && (
            <div className="delivery-tab__campo-erro" id={`${idWhatsapp}-erro`} role="alert">
              {whatsapp.erro}
            </div>
          )}
          {whatsapp.semWhatsappDaLoja && (
            <div className="geral-tab__ajuda">
              Este campo fica disponível assim que a atualização do sistema terminar.
              O resto da configuração continua funcionando normalmente.
            </div>
          )}
        </div>
      </div>

      {erro && <div className="delivery-tab__estado delivery-tab__estado--erro" role="alert">{erro}</div>}
      {okMsg && <div className="delivery-tab__estado delivery-tab__estado--ok" role="status">{okMsg}</div>}

      <div className="delivery-tab__acoes">
        <button
          type="button"
          onClick={salvar}
          disabled={!podeSalvar}
          className="delivery-tab__salvar"
        >
          {salvando ? "Salvando…" : "Salvar"}
        </button>
      </div>
    </div>
  );
}
