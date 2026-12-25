import { useState } from "react";
import { useSessao, useConfig } from "@/context/AppContext";
import C from "@/constants/colors";
import { varColor } from "@/lib/tema";
import { LuPlus, LuWallet, LuTriangleAlert } from "react-icons/lu";
import { METODOS_TEF_PADRAO, podeUsarTef } from "@/features/pdv/regras/tef";
import ToggleChip from "./ToggleChip";
import MetodoPagamentoCard from "./MetodoPagamentoCard";
import { validarNomeMetodo } from "@/features/pdv/regras/nomeMetodo";
import { METODOS_CATALOG } from "@/constants/metodosPagamento";
import CadastroChavePix from "@/features/pdv/pix/CadastroChavePix";
import CadastroTaxas from "@/features/financeiro/taxas/CadastroTaxas";

export default function MeiosPagamentoTab({ sz }) {
  const { currentUser, loading, tenant } = useSessao();
  const { meiosPagamento, setMeiosPagamento, metodosCustom, setMetodosCustom, metodosTef, setMetodosTef, configLidaDe } = useConfig();
  // Rodada 300: a lista na tela segue a configuração do estabelecimento, e só o
  // que a pessoa marcou e ainda não salvou fica no rascunho. Antes a aba copiava
  // a lista uma vez, ao abrir: aberta pelo endereço ou com F5, a cópia era a
  // padrão, de antes da carga, e o Salvar tirava a forma personalizada ativa.
  const [rascunho,     setRascunho]    = useState(null);
  const ativos = rascunho ?? (meiosPagamento?.length ? meiosPagamento : METODOS_CATALOG.map(m => m.id));
  // Só se grava a lista que veio do banco, e deste estabelecimento: antes disso,
  // qualquer gravação trocaria a lista salva pela padrão (e a da maquininha pela
  // padrão dela), ou pela do estabelecimento da conta que estava antes na aba.
  const configLida = Boolean(tenant?.id) && configLidaDe === tenant.id;
  const [salvando,     setSalvando]    = useState(false);
  const [okMsg,        setOkMsg]       = useState(false);
  const [erroSalvar,   setErroSalvar]  = useState("");
  const [showForm,     setShowForm]    = useState(false);
  const [novoNome,     setNovoNome]    = useState("");
  const [adicionando,  setAdicionando] = useState(false);
  const [erroNovo,     setErroNovo]    = useState("");
  const [editandoPix,  setEditandoPix] = useState(false);
  const [editandoTaxa, setEditandoTaxa] = useState(false);

  const isAdmin = currentUser?.role === "admin";
  const podeEditar = isAdmin && configLida;

  const toggle = (id) => {
    if (!podeEditar) return;
    setRascunho(ativos.includes(id) ? ativos.filter(m => m !== id) : [...ativos, id]);
    setOkMsg(false);
    setErroSalvar("");
  };

  const salvar = async () => {
    if (ativos.length === 0 || salvando || !podeEditar) return;
    setSalvando(true);
    setErroSalvar("");
    const { error } = (await setMeiosPagamento(ativos)) ?? {};
    setSalvando(false);
    // A gravação recusada volta a configuração de antes; o rascunho fica, com o
    // que a pessoa marcou, para ela tentar de novo sem refazer tudo.
    if (error) {
      setErroSalvar("Não deu para salvar as formas de pagamento. Nada foi alterado, tente de novo.");
      return;
    }
    setRascunho(null);
    setOkMsg(true);
  };

  const adicionarCustom = async () => {
    if (adicionando || !podeEditar) return;
    const { nome, erro } = validarNomeMetodo(novoNome, todosMetodos);
    if (erro) { setErroNovo(erro); return; }
    setAdicionando(true);
    const id = `custom_${nome.toLowerCase().replace(/\s+/g, "_")}_${Date.now()}`;
    const novo = { id, label: nome };
    const novosCustom = [...(metodosCustom ?? []), novo];
    const novosAtivos = [...ativos, id];
    await setMetodosCustom(novosCustom);
    await setMeiosPagamento(novosAtivos);
    setRascunho(null);
    setNovoNome("");
    setShowForm(false);
    setAdicionando(false);
    setOkMsg(false);
  };

  // Renomear mantém o id: as vendas antigas guardam o id, e passam a mostrar o
  // nome novo no relatório.
  const renomearCustom = async (id, bruto) => {
    const { nome, erro } = validarNomeMetodo(bruto, todosMetodos, id);
    if (erro) return { erro };
    await setMetodosCustom((metodosCustom ?? []).map(m => (m.id === id ? { ...m, label: nome } : m)));
    setOkMsg(false);
    return { erro: null };
  };

  const removerCustom = async (id) => {
    if (!podeEditar) return;
    const novosCustom = (metodosCustom ?? []).filter(m => m.id !== id);
    const novosAtivos = ativos.filter(a => a !== id);
    await setMetodosCustom(novosCustom);
    await setMeiosPagamento(novosAtivos);
    setRascunho(null);
    setOkMsg(false);
  };

  const todosMetodos = [
    ...METODOS_CATALOG,
    ...(metodosCustom ?? []).map(m => ({ ...m, Icon: LuWallet, desc: "Forma de pagamento personalizada", custom: true })),
  ];

  return (
    <div className="meios-pagamento-tab" style={{ "--meios-pad": `${sz.pad}px`, "--meios-pad-sm": `${sz.padSm}px`, "--meios-gap": `${sz.gap}px` }}>
      <div className="meios-pagamento-tab__card">
        <div className="meios-pagamento-tab__topo">
          <div className="meios-pagamento-tab__titulo">Meios de Pagamento</div>
          {isAdmin && (
            <button
              onClick={() => { setShowForm(v => !v); setNovoNome(""); }}
              disabled={!configLida}
              className={`meios-pagamento-tab__btn-adicionar${showForm ? " meios-pagamento-tab__btn-adicionar--aberto" : ""}`}
            >
              <LuPlus size={15} /> Adicionar
            </button>
          )}
        </div>
        <div className="meios-pagamento-tab__ajuda meios-pagamento-tab__ajuda--antes">
          Ative ou desative as formas de pagamento disponíveis no checkout e no fechamento de caixa.
        </div>
        {!configLida && (
          <div className="meios-pagamento-tab__aviso-leitura" role="status">
            {loading
              ? "Lendo as formas de pagamento salvas…"
              : "Não deu para ler as formas de pagamento salvas. Para não apagar nenhuma, a lista fica travada. Recarregue a página para tentar de novo."}
          </div>
        )}

        {/* Formulário inline para novo método */}
        {showForm && podeEditar && (
          <div className="meios-pagamento-tab__form-novo">
            <input
              autoFocus
              value={novoNome}
              onChange={e => { setNovoNome(e.target.value); setErroNovo(""); }}
              onKeyDown={e => { if (e.key === "Enter") adicionarCustom(); if (e.key === "Escape") setShowForm(false); }}
              placeholder="Nome da forma de pagamento..."
              maxLength={40}
              className="meios-pagamento-tab__input-novo"
            />
            <button
              onClick={adicionarCustom}
              disabled={!novoNome.trim() || adicionando}
              className={`meios-pagamento-tab__btn-confirmar${novoNome.trim() ? " meios-pagamento-tab__btn-confirmar--pode" : ""}`}
            >
              {adicionando ? "..." : "Confirmar"}
            </button>
            <button
              onClick={() => setShowForm(false)}
              className="meios-pagamento-tab__btn-cancelar-form"
            >
              Cancelar
            </button>
          </div>
        )}
        {showForm && podeEditar && erroNovo && (
          <div className="meios-pagamento-tab__erro-novo" role="alert">{erroNovo}</div>
        )}

        <div className="meios-pagamento-tab__grid">
          {todosMetodos.map(m => (
            <MetodoPagamentoCard
              key={m.id}
              metodo={m}
              ativo={ativos.includes(m.id)}
              podeEditar={podeEditar}
              onAlternar={toggle}
              onRenomear={renomearCustom}
              onExcluir={removerCustom}
            />
          ))}
        </div>

        {ativos.length === 0 && (
          <div className="meios-pagamento-tab__aviso-vazio">
            <LuTriangleAlert size={16} className="meios-pagamento-tab__aviso-icone" /> É necessário pelo menos um meio de pagamento ativo.
          </div>
        )}
      </div>

      {/* Chave Pix do QR Code com o valor certo (rodada 230) */}
      <div className="meios-pagamento-tab__card">
        <CadastroChavePix onEditando={setEditandoPix} />
      </div>

      {/* Taxa e prazo de cada forma, para o Financeiro (rodada 250) */}
      <div className="meios-pagamento-tab__card">
        <CadastroTaxas onEditando={setEditandoTaxa} />
      </div>

      {/* Maquininha (TEF) — quais métodos passam pela maquininha. Quem
          passa pela maquininha só cobra com internet; os demais podem
          fechar a comanda offline (a venda sobe sozinha quando voltar). */}
      <div className="meios-pagamento-tab__card">
        <div className="meios-pagamento-tab__titulo meios-pagamento-tab__titulo--tef">
          Maquininha (TEF)
        </div>
        <div className="meios-pagamento-tab__ajuda meios-pagamento-tab__ajuda--antes">
          Marque quais formas de pagamento passam pela maquininha. Essas precisam de internet
          na hora de cobrar; as demais funcionam mesmo sem internet, a venda fica guardada e
          sobe sozinha quando a conexão voltar.
        </div>
        <div className="meios-pagamento-tab__chips">
          {/* dinheiro fica de fora: espécie nunca passa por terminal (podeUsarTef) */}
          {todosMetodos.filter((m) => podeUsarTef(m.id)).map((m) => {
            const listaTef = Array.isArray(metodosTef) ? metodosTef : METODOS_TEF_PADRAO;
            const usaTef = listaTef.includes(m.id);
            return (
              <ToggleChip
                key={m.id}
                active={usaTef}
                color={varColor(C.accent)}
                sz={sz}
                onClick={() => {
                  if (!podeEditar) return;
                  const lista = Array.isArray(metodosTef) ? metodosTef : METODOS_TEF_PADRAO;
                  setMetodosTef(usaTef ? lista.filter((id) => id !== m.id) : [...lista, m.id]);
                }}
              >
                {m.label}{usaTef ? " · maquininha" : ""}
              </ToggleChip>
            );
          })}
        </div>
        {!isAdmin && (
          <div className="meios-pagamento-tab__ajuda meios-pagamento-tab__ajuda--depois">
            Somente o administrador pode alterar quais métodos usam a maquininha.
          </div>
        )}
      </div>

      {/* Com a chave Pix ou uma taxa sendo editada, o único "Salvar" da tela é o dela. */}
      {isAdmin && !editandoPix && !editandoTaxa && (
        <div className="meios-pagamento-tab__rodape">
          {okMsg && (
            <span className="meios-pagamento-tab__ok-msg" role="status">✓ Configurações salvas</span>
          )}
          {erroSalvar && (
            <span className="meios-pagamento-tab__erro-salvar" role="alert">{erroSalvar}</span>
          )}
          <button
            onClick={salvar}
            disabled={salvando || ativos.length === 0 || !configLida}
            className="meios-pagamento-tab__btn-salvar"
          >
            {salvando ? "Salvando..." : "Salvar Configurações"}
          </button>
        </div>
      )}
    </div>
  );
}

// ── Aba Unidades de Medida ────────────────────────────────────────
