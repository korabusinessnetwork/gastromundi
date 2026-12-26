import { useEffect, useId, useRef, useState } from "react";
import { useSessao } from "@/context/AppContext";
import { DIAS_SEMANA, HORARIO_PADRAO, deliveryDeveEstarAberto, horarioValido, normalizarHorario, resumoHorario } from "@/features/delivery/regras/deliveryHorario";
import { faixaNova, horarioParaEdicao } from "@/features/delivery/regras/edicaoHorario";
import DiasFechados from "@/features/delivery/componentes/DiasFechados";
import { carregarConfigDelivery, atualizarConfigDelivery } from "@/features/delivery/deliveryAdmin";
import { mensagemDoSalvarDoDelivery } from "@/features/delivery/regras/admin";
import { useCampoWhatsappDaLoja } from "@/features/delivery/hooks/useCampoWhatsappDaLoja";
import { logAction } from "@/features/auditoria/dados/logger";
import "./SecaoDelivery.css";

/**
 * SecaoDelivery — aba "Delivery" das Configurações, versão nativa do Palm.
 *
 * Porta o agendamento de abertura/fechamento automático que já existe no
 * desktop (DeliveryTab em ConfiguracoesView.jsx) para o celular. Nada de
 * regra nova aqui: toda a lógica de horário é pura e testada em
 * src/features/delivery/regras/deliveryHorario.js, e a persistência é a mesma de
 * src/features/delivery/deliveryAdmin.js — esta tela só monta a apresentação mobile.
 *
 * Por que é intuitiva no celular:
 * - Um único liga/desliga no topo decide tudo: desligado = controle manual
 *   pelo botão do delivery, ligado = mostra só o que falta preencher.
 * - Dias da semana como botões grandes (--tap-min) em vez de checkboxes
 *   minúsculos — dá para tocar andando, sem mirar.
 * - A prévia ("Vai abrir Seg a Sex · 18:00 às 23:00") traduz a configuração
 *   técnica em uma frase que qualquer dono de restaurante entende, sem
 *   precisar interpretar dias+horas mentalmente.
 * - O botão Salvar mora na barra fixa do rodapé (.mod-rodape) — sempre ao
 *   alcance do polegar, nunca perdido no fim de um scroll longo.
 * - Erro de rede vira card de estado (não popup): sempre visível, sempre
 *   com uma próxima ação clara.
 * - WhatsApp da loja (rodada 275): o mesmo campo da aba Entrega do delivery e
 *   das Configurações do computador, com a mesma lógica (o gancho
 *   useCampoWhatsappDaLoja). Abre o teclado de telefone, mostra a máscara
 *   enquanto a pessoa digita e grava pelo mesmo Salvar do rodapé. Número
 *   errado não grava nada: a frase aparece embaixo do campo e o cursor volta
 *   para ele.
 *
 * TD015: mesma identidade de renderização das faixas que a aba do desktop usa,
 * pelo mesmo motivo, o `uid` vive só no state e `normalizarHorario` o descarta na
 * fronteira do save. Os dois helpers moram em features/delivery/regras/edicaoHorario.js,
 * os mesmos da aba do computador.
 */

// A frase de quando o Salvar encontra o WhatsApp da loja com um número que não
// existe: nada vai para o banco, nem o horário mexido junto.
const NADA_SALVO_WHATSAPP = "Nada foi salvo: confira o número do WhatsApp da loja.";

export default function SecaoDelivery() {
  const { tenant, currentUser } = useSessao();
  const [config, setConfig] = useState(null);
  const [horario, setHorario] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga] = useState("");
  const [erroSalvar, setErroSalvar] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [okMsg, setOkMsg] = useState("");

  // WhatsApp da loja (rodada 275): grava pelo Salvar, junto com o horário, e só
  // quando a pessoa mudou o número que o campo mostrava.
  const idWhatsapp = useId();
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
        setErroCarga("Não foi possível carregar a configuração do delivery.");
        setCarregando(false);
        return;
      }
      const base = data || { aberto: false, pedido_minimo: 0, tempo_preparo_min: 30, horario: {}, faixas_taxa: [] };
      setConfig(base);
      setHorario(horarioParaEdicao(base.horario));
      carregarWhatsapp(base, { semWhatsappDaLoja });
      setErroCarga("");
      setCarregando(false);
    })();
    return () => {
      ativo = false;
    };
  }, [carregarWhatsapp]);

  const setCampo = (patch) => {
    setHorario((h) => ({ ...h, ...patch }));
    setOkMsg("");
  };

  // Ligar o agendamento pela 1ª vez parte de um padrão amigável (todos os
  // dias, 18:00–23:00) para o dono ajustar — nunca liga vazio.
  const alternarAuto = () => {
    setOkMsg("");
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

  const valido = horario ? horarioValido(horario) : false;
  const horarioAlterado =
    !!config &&
    !!horario &&
    JSON.stringify(normalizarHorario(config.horario)) !== JSON.stringify(normalizarHorario(horario));
  const preview = horario ? resumoHorario(horario) : null;
  // Salvar liga quando o horário ou o WhatsApp da loja mudou. O horário mexido
  // precisa estar completo; o número é conferido ao tocar em Salvar, para a
  // pessoa ver a frase do que falta em vez de um botão apagado sem motivo.
  const podeSalvar = !salvando && (horarioAlterado || whatsapp.mudou) && (!horarioAlterado || valido);

  const salvar = async () => {
    if (!tenant?.id) {
      setErroSalvar("Estabelecimento não identificado.");
      return;
    }
    if (!podeSalvar) return;
    // O número confere antes de qualquer gravação. Número que não existe: a
    // frase fica embaixo do campo, o cursor vai para ele (a tela rola até lá)
    // e nada é gravado, nem o horário. Um Salvar que grava metade deixaria a
    // pessoa achando que o número também foi.
    const numero = whatsapp.conferir();
    if (!numero.ok) {
      setOkMsg("");
      setErroSalvar(NADA_SALVO_WHATSAPP);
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
    setErroSalvar("");
    const { data, error } = await atualizarConfigDelivery(tenant.id, campos);
    setSalvando(false);
    if (error) {
      setErroSalvar("Não foi possível salvar. Tente novamente.");
      return;
    }
    const salvo = data || { ...config, ...campos };
    setConfig(salvo);
    setHorario(horarioParaEdicao(salvo.horario));
    if (data) whatsapp.acompanhar(data);
    if (numero.mudou) whatsapp.gravou(numero, data);
    setOkMsg(
      mensagemDoSalvarDoDelivery({
        horario: horarioAlterado ? horario : null,
        whatsapp: numero.mudou ? numero : null,
      }),
    );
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
    return (
      <div className="mod-lista">
        <p className="mod-carregando">Carregando configuração do delivery…</p>
      </div>
    );
  }

  if (erroCarga) {
    return (
      <div className="mod-lista">
        <p className="mod-erro" role="alert">
          {erroCarga}
        </p>
      </div>
    );
  }

  return (
    <div className="mod-lista">
      {/* Liga/desliga o agendamento */}
      <div className="cfg-card">
        <div className="cfg-delivery__linhaToggle">
          <div className="cfg-delivery__textoToggle">
            <div className="cfg-card__titulo">Abrir e fechar automaticamente</div>
            <p className="cfg-card__ajuda">
              O delivery abre e fecha sozinho nos dias e horários escolhidos. Deixe
              desligado para controlar na mão pelo botão do delivery.
            </p>
          </div>
          <button
            type="button"
            onClick={alternarAuto}
            className={`cfg-toggle${horario.auto ? " cfg-toggle--on" : ""}`}
            aria-pressed={horario.auto}
            aria-label="Abrir e fechar o delivery automaticamente"
          >
            <span className="cfg-toggle__bolinha" />
          </button>
        </div>
      </div>

      {horario.auto ? (
        <div className="cfg-card cfg-delivery__detalhes">
          {/* Dias de atendimento */}
          <div className="cfg-campo">
            <span className="cfg-delivery__rotulo">Dias de atendimento</span>
            <div className="cfg-delivery__dias">
              {DIAS_SEMANA.map((d) => {
                const on = horario.dias.includes(d.id);
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => alternarDia(d.id)}
                    className={`cfg-delivery__dia${on ? " cfg-delivery__dia--on" : ""}`}
                    aria-pressed={on}
                  >
                    {d.curto}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Horários de abertura e fechamento (uma ou mais janelas por dia) */}
          <div className="cfg-campo">
            <span className="cfg-delivery__rotulo">Horários</span>
            <div className="cfg-delivery__faixas">
              {horario.faixas.map((f, i) => (
                <div className="cfg-delivery__faixa" key={f.uid}>
                  <div className="cfg-delivery__horas">
                    <label className="cfg-delivery__hora">
                      <span>Abre</span>
                      <input
                        type="time"
                        value={f.abre || ""}
                        onChange={(e) => setFaixa(i, { abre: e.target.value })}
                        className="cfg-input cfg-delivery__time"
                      />
                    </label>
                    <span className="cfg-delivery__ate">às</span>
                    <label className="cfg-delivery__hora">
                      <span>Fecha</span>
                      <input
                        type="time"
                        value={f.fecha || ""}
                        onChange={(e) => setFaixa(i, { fecha: e.target.value })}
                        className="cfg-input cfg-delivery__time"
                      />
                    </label>
                  </div>
                  {horario.faixas.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => removeFaixa(i)}
                      className="cfg-delivery__faixaRemover"
                      aria-label={`Remover o horário ${i + 1}`}
                    >
                      Remover
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
            <button type="button" onClick={addFaixa} className="mod-botao mod-botao--fantasma cfg-delivery__addFaixa">
              + Adicionar horário
            </button>
            <p className="cfg-nota">
              Pode ter vários horários no mesmo dia (ex.: 08:00–10:00, 11:00–14:00 e
              18:00–00:00). Fecha depois da meia-noite? Basta pôr uma hora menor
              (ex.: abre 18:00, fecha 02:00).
            </p>
          </div>

          {/* Prévia amigável / o que falta preencher */}
          <p className={preview ? "cfg-ok" : "cfg-nota"}>
            {preview ? (
              <>
                Vai abrir <strong>{preview}</strong>.
              </>
            ) : (
              "Escolha pelo menos um dia e horários de abrir e fechar diferentes."
            )}
          </p>
        </div>
      ) : null}

      <DiasFechados className="cfg-card" config={config} onMudarConfig={setConfig} />

      {/* WhatsApp da loja: o número do botão "Falar com a loja no WhatsApp" do
          cardápio online. Fica por último, logo acima do Salvar do rodapé, que
          é quem grava o número. */}
      <div className="cfg-card cfg-card--coluna cfg-delivery__whatsapp">
        <label className="cfg-card__titulo" htmlFor={idWhatsapp}>
          WhatsApp da loja
        </label>
        <p className="cfg-card__ajuda" id={`${idWhatsapp}-ajuda`}>
          Aparece no cardápio online como o botão Falar com a loja no WhatsApp, para o
          cliente tirar dúvidas e falar sobre o pedido. Deixe vazio para esconder o botão.
        </p>
        <input
          ref={campoWhatsappRef}
          id={idWhatsapp}
          className={`cfg-input cfg-delivery__whatsappCampo${whatsapp.erro ? " cfg-input--invalido" : ""}`}
          type="tel"
          inputMode="tel"
          enterKeyHint="done"
          autoComplete="tel"
          placeholder="(11) 91234-5678"
          value={whatsapp.valorNaTela}
          disabled={whatsapp.semWhatsappDaLoja}
          aria-invalid={whatsapp.erro ? true : undefined}
          aria-describedby={`${idWhatsapp}-ajuda${whatsapp.erro ? ` ${idWhatsapp}-erro` : ""}`}
          onChange={(e) => {
            whatsapp.digitar(e.target.value);
            setOkMsg("");
            setErroSalvar((atual) => (atual === NADA_SALVO_WHATSAPP ? "" : atual));
          }}
          // Confere ao sair do campo, como no telefone do checkout: a frase
          // aparece antes de a pessoa tocar em Salvar. Quem grava é o Salvar.
          onBlur={() => whatsapp.conferir()}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
        />
        {whatsapp.erro ? (
          <p className="cfg-delivery__whatsappErro" id={`${idWhatsapp}-erro`} role="alert">
            {whatsapp.erro}
          </p>
        ) : null}
        {whatsapp.semWhatsappDaLoja ? (
          <p className="cfg-card__ajuda">
            Este campo fica disponível assim que a atualização do sistema terminar. O resto da
            configuração continua funcionando normalmente.
          </p>
        ) : null}
      </div>

      {erroSalvar ? (
        <p className="mod-erro" role="alert">
          {erroSalvar}
        </p>
      ) : null}
      {okMsg ? (
        <p className="cfg-ok" role="status">
          {okMsg}
        </p>
      ) : null}

      {/* Salvar fica ao alcance do polegar (rodapé fixo), não perdido no
          fim do scroll — princípio nº 1: a próxima ação sempre visível.
          O espaçador evita que a barra fixa cubra o último card. */}
      <div className="cfg-delivery__espacoRodape" aria-hidden="true" />
      <div className="mod-rodape">
        <button
          type="button"
          onClick={salvar}
          disabled={!podeSalvar}
          className="mod-botao mod-botao--primario mod-botao--bloco"
        >
          {salvando ? "Salvando…" : "Salvar"}
        </button>
      </div>
    </div>
  );
}
