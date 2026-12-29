import { fecharAoClicarFora } from "@/lib/overlayFechar";
import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
  listarSubprodutos, listarUsosEmCombos, salvarSubproduto, alterarSituacaoSubproduto, excluirSubproduto,
} from "@/features/cardapio/dados/subprodutos";
import { NADA_GRAVADO } from "@/features/cardapio/dados/gravacaoConferida";
import { recusaDeAcesso } from "@/features/cardapio/regras/recusaDeAcesso";
import {
  LuPlus, LuPencil, LuX, LuTriangleAlert, LuPackage, LuTrash2, LuLock, LuLockOpen,
} from "react-icons/lu";
import { useLiberacaoEstoque } from "@/features/estoque/hooks/useLiberacaoEstoque";
import {
  CODIGO_LIBERACAO_VENCIDA_NO_BANCO, PRAZO_DA_LIBERACAO_MINUTOS, SENHA_NECESSARIA_NO_ESTOQUE,
} from "@/features/estoque/regras/liberacaoEstoque";
import { lerQuantidade, quantidadeParaGravar } from "@/features/cardapio/regras/saldoDoSubproduto";
import CampoDinheiro from "@/components/shared/CampoDinheiro";
import { valorGuardado } from "@/lib/dinheiroDigitado";
import "./SubprodutosView.css";

import { formatarReais } from "@/lib/dinheiro";
const CATEGORIAS = ["Acompanhamentos", "Bebidas", "Molhos", "Adicionais", "Sobremesas"];
const UNIDADES   = ["Unidade", "Porção", "Copo", "Dose"];

const EMPTY = {
  nome: "", categoria: "Acompanhamentos", preco: "",
  unidade_medida: "Unidade", controla_estoque: false, ativo: true,
  quantidade: "", minimo: "",
};

// B4 — o relacionamento estoque_subprodutos pode vir como objeto (1-pra-1)
// ou array de 1, dependendo da versão do PostgREST; normaliza aqui.
const estoqueDe = (s) => {
  const e = s?.estoque_subprodutos;
  return Array.isArray(e) ? (e[0] ?? null) : (e ?? null);
};

function Toggle({ value, onChange, rotulo }) {
  return (
    <button
      type="button"
      aria-label={rotulo}
      aria-pressed={value}
      onClick={() => onChange(!value)}
      className={`subprodutos-view__toggle${value ? " subprodutos-view__toggle--ligado" : ""}`}
    >
      <span className="subprodutos-view__toggle-bolinha" />
    </button>
  );
}

// Rodada 214 (TD048 item 1): mudar a quantidade em estoque pede a senha de um
// gerente ou admin, conferida no banco (a mesma liberação da tela de Estoque,
// que mora na tela de subprodutos e vale para as próximas janelas até sair da
// tela ou passar 15 minutos sem gravar). O campo da senha só aparece quando a
// quantidade muda: salvar o nome, o preço ou o mínimo não pede senha.
function ModalSubproduto({ item, onClose, onSalvo, onSemInternet, liberacao, avisoLiberacao, limparAviso, aoRecusarAcesso }) {
  const [form, setForm]       = useState(item ? {
    nome:             item.nome,
    categoria:        item.categoria ?? "Acompanhamentos",
    preco:            item.preco ?? null,
    unidade_medida:   item.unidade_medida ?? "Unidade",
    controla_estoque: item.controla_estoque ?? false,
    ativo:            item.ativo ?? true,
    quantidade:       String(estoqueDe(item)?.quantidade ?? ""),
    minimo:           String(estoqueDe(item)?.minimo ?? ""),
  } : { ...EMPTY });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro]         = useState("");

  const setF = (k, v) => setForm(f => ({ ...f, [k]: v }));

  // O saldo de quando a janela abriu: a quantidade só vai ao banco se mudar.
  const quantidadeDeAntes = Number(estoqueDe(item)?.quantidade ?? 0);
  const novaQuantidade = quantidadeParaGravar({ controlaEstoque: form.controla_estoque, texto: form.quantidade, deAntes: quantidadeDeAntes });
  const mexeNoSaldo = novaQuantidade !== null;
  const pedeSenha = mexeNoSaldo && !liberacao.liberado;
  // Enquanto a senha é conferida ou a gravação está a caminho, a janela não
  // fecha: a resposta que chega depois é que decide (como na tela de Estoque).
  const ocupado = salvando || liberacao.verificando;
  const erroSenha = liberacao.senhaErro || avisoLiberacao;

  const salvar = async () => {
    if (ocupado) return;
    const nome = form.nome.trim();
    if (!nome)                       { setErro("Informe o nome.");           return; }
    // O preço é o do campo de dinheiro (rodada 330): número, vazio ou NaN; o
    // que veio do banco e não foi mexido chega como texto ("7.50").
    const preco = valorGuardado(form.preco);
    if (preco === null)              { setErro("Informe o preço.");          return; }
    if (!Number.isFinite(preco) || preco < 0) { setErro("Confira o preço digitado."); return; }
    const quantidade = form.controla_estoque ? lerQuantidade(form.quantidade) : null;
    const minimo     = form.controla_estoque ? lerQuantidade(form.minimo)     : null;
    if (form.controla_estoque && (!Number.isFinite(quantidade) || quantidade < 0)) { setErro("Quantidade em estoque inválida."); return; }
    if (form.controla_estoque && (!Number.isFinite(minimo) || minimo < 0))         { setErro("Estoque mínimo inválido.");        return; }
    setErro("");
    if (pedeSenha) {
      if (!liberacao.senha) { liberacao.setSenhaErro(SENHA_NECESSARIA_NO_ESTOQUE); return; }
      limparAviso();
      if (!(await liberacao.liberar())) return;
    }
    setSalvando(true);
    try {
      await liberacao.enquantoGrava(() => salvarSubproduto({
        id:              item?.id,
        nome,
        categoria:       form.categoria,
        preco,
        unidadeMedida:   form.unidade_medida,
        controlaEstoque: form.controla_estoque,
        ativo:           form.ativo,
        quantidade:      novaQuantidade,
        quantidadeDeAntes,
        minimo,
      }));
      if (mexeNoSaldo) liberacao.renovar();
      onSalvo();
    } catch (e) {
      // A liberação venceu no banco: a janela continua aberta, com o que foi
      // digitado, e pede a senha de novo (o aviso vem do gancho).
      if (e?.code === CODIGO_LIBERACAO_VENCIDA_NO_BANCO) liberacao.venceu();
      else setErro(e.message ?? "Erro ao salvar.");
      // Rodada 300: a recusa de acesso pede a releitura do cadastro.
      if (recusaDeAcesso(e)) aoRecusarAcesso?.();
      if (e?.semInternet) onSemInternet();
    } finally {
      setSalvando(false);
    }
  };

  const fechar = () => { if (!ocupado) onClose(); };
  const textoDoBotao = salvando ? "Salvando…"
    : liberacao.verificando ? "Verificando…"
    : pedeSenha ? (item ? "Liberar e salvar" : "Liberar e criar")
    : item ? "Salvar alterações" : "Criar subproduto";

  return createPortal(
    <div
      {...fecharAoClicarFora(fechar, !ocupado)}
      className="subprodutos-view__modal-overlay"
    >
      <div className="subprodutos-view__modal">

        <div className="subprodutos-view__modal-topo">
          <div className="subprodutos-view__modal-titulo">{item ? "Editar Subproduto" : "Novo Subproduto"}</div>
          <button aria-label="Fechar" onClick={fechar} disabled={ocupado} className="subprodutos-view__modal-fechar"><LuX size={20} /></button>
        </div>

        {/* Nome */}
        <div>
          <div className="subprodutos-view__label">Nome *</div>
          <input
            autoFocus
            value={form.nome}
            onChange={e => setF("nome", e.target.value)}
            onKeyDown={e => e.key === "Enter" && salvar()}
            placeholder="Ex: Fritas P, Coca-Cola Lata..."
            maxLength={80}
            className="subprodutos-view__input"
          />
        </div>

        {/* Categoria + Unidade lado a lado */}
        <div className="subprodutos-view__grid-dupla">
          <div>
            <div className="subprodutos-view__label">Categoria</div>
            <select value={form.categoria} onChange={e => setF("categoria", e.target.value)} className="subprodutos-view__select">
              {CATEGORIAS.map(c => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <div className="subprodutos-view__label">Unidade</div>
            <select value={form.unidade_medida} onChange={e => setF("unidade_medida", e.target.value)} className="subprodutos-view__select">
              {UNIDADES.map(u => <option key={u}>{u}</option>)}
            </select>
          </div>
        </div>

        {/* Preço */}
        <div>
          <div className="subprodutos-view__label">Preço unitário (R$) *</div>
          <CampoDinheiro
            valor={form.preco}
            onValor={v => setF("preco", v)}
            placeholder="0,00"
            aria-label="Preço unitário"
            className="subprodutos-view__input subprodutos-view__input--num"
          />
        </div>

        {/* Toggles */}
        <div className="subprodutos-view__toggles">
          <div className="subprodutos-view__toggle-linha">
            <div>
              <div className="subprodutos-view__toggle-titulo">Controlar estoque</div>
              <div className="subprodutos-view__toggle-ajuda">Baixa estoque ao vender</div>
            </div>
            <Toggle value={form.controla_estoque} onChange={v => setF("controla_estoque", v)} rotulo="Controlar estoque" />
          </div>
          {form.controla_estoque && (
            <div className="subprodutos-view__grid-dupla">
              <div>
                <label htmlFor="subproduto-quantidade" className="subprodutos-view__label">Qtd. em estoque</label>
                <input
                  id="subproduto-quantidade"
                  type="number"
                  min="0"
                  step="1"
                  value={form.quantidade}
                  onChange={e => setF("quantidade", e.target.value)}
                  placeholder="0"
                  className="subprodutos-view__input subprodutos-view__input--num"
                />
              </div>
              <div>
                <label htmlFor="subproduto-minimo" className="subprodutos-view__label">Estoque mínimo</label>
                <input
                  id="subproduto-minimo"
                  type="number"
                  min="0"
                  step="1"
                  value={form.minimo}
                  onChange={e => setF("minimo", e.target.value)}
                  placeholder="0"
                  className="subprodutos-view__input subprodutos-view__input--num"
                />
              </div>
            </div>
          )}
          {mexeNoSaldo && (pedeSenha ? (
            <div className="subprodutos-view__senha">
              <label htmlFor="subproduto-senha" className="subprodutos-view__label">
                <LuLock size={12} aria-hidden="true" /> Senha de um gerente ou admin
              </label>
              <input
                id="subproduto-senha"
                type="password"
                autoComplete="off"
                value={liberacao.senha}
                onChange={e => { liberacao.setSenha(e.target.value); liberacao.setSenhaErro(""); limparAviso(); }}
                onKeyDown={e => e.key === "Enter" && salvar()}
                disabled={ocupado}
                placeholder="Digite a senha..."
                aria-invalid={!!erroSenha}
                aria-describedby="subproduto-senha-ajuda"
                className="subprodutos-view__input"
              />
              <div id="subproduto-senha-ajuda" className="subprodutos-view__senha-ajuda">
                Mudar a quantidade em estoque pede a senha. Fica liberado até você sair desta tela ou passar {PRAZO_DA_LIBERACAO_MINUTOS} minutos sem gravar.
              </div>
              {erroSenha && <div role="alert" className="subprodutos-view__erro">{erroSenha}</div>}
            </div>
          ) : (
            <div className="subprodutos-view__liberado">
              <LuLockOpen size={14} aria-hidden="true" />
              <span>{liberacao.autorizadoPor ? `Estoque liberado por ${liberacao.autorizadoPor}` : "Estoque liberado"}</span>
              {/* Bloquear aqui volta a pedir a senha nesta mesma janela. */}
              <button
                type="button"
                onClick={liberacao.bloquear}
                disabled={ocupado}
                className="subprodutos-view__btn-bloquear"
              >
                Bloquear
              </button>
            </div>
          ))}
          <div className="subprodutos-view__toggle-linha">
            <div className="subprodutos-view__toggle-titulo">Ativo</div>
            <Toggle value={form.ativo} onChange={v => setF("ativo", v)} rotulo="Ativo" />
          </div>
        </div>

        {erro && <div className="subprodutos-view__erro"><LuTriangleAlert size={14} className="gm-icone-texto" aria-hidden="true" /> {erro}</div>}

        <div className="subprodutos-view__modal-botoes">
          <button onClick={fechar} disabled={ocupado} className="subprodutos-view__btn-cancelar">Cancelar</button>
          <button onClick={salvar} disabled={ocupado} className="subprodutos-view__btn-salvar">
            {textoDoBotao}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

// ── View principal ─────────────────────────────────────────────────

/**
 * `aoRecusarAcesso`: chamado quando o banco recusa uma gravação por acesso
 * (rodada 300). A tela de Produtos passa a releitura do cadastro da sessão.
 *
 * `podeMudar`: a pessoa é da gerência, a única que o banco deixa mudar
 * subprodutos (20270331). Sem ela, quem vê a aba pela matriz (o caixa com o
 * Cadastro de Produtos liberado) só olha: sem Novo, Editar e Excluir, com a
 * situação travada, e a janela que estava aberta fecha (ajuste da revisão da
 * rodada 300).
 */
export default function SubprodutosView({ sz, aoRecusarAcesso, podeMudar = true }) {
  const [lista,     setLista]     = useState([]);
  const [loading,   setLoading]   = useState(true);
  const [modal,     setModal]     = useState(false);
  const [editando,  setEditando]  = useState(null);
  const [busca,     setBusca]     = useState("");
  const [catFiltro, setCatFiltro] = useState("Todos");
  const [excluindo, setExcluindo] = useState(null); // subproduto pendente de exclusão
  const [deletando, setDeletando] = useState(false);
  const [erroDelete, setErroDelete] = useState("");
  const [erroTela,  setErroTela]  = useState("");
  const [usoCombo,  setUsoCombo]  = useState({});   // { subproduto_id: qtd de combos que o usam }
  const [usoComboOk, setUsoComboOk] = useState(false); // a contagem acima é confiável?
  // Rodada 214: a liberação do estoque para mudar a quantidade em estoque dos
  // subprodutos. Vale até sair desta tela ou 15 minutos sem gravar.
  const [avisoLiberacao, setAvisoLiberacao] = useState("");
  const liberacao = useLiberacaoEstoque({ aoVencer: setAvisoLiberacao });
  // Ajuste da revisão do ajuste da rodada 214 (ponto 1): uma gravação caiu
  // sem internet, e o pedido pode ter chegado ao banco antes de a conexão
  // cair. A janela manda conferir a lista antes de criar de novo, e a tela
  // não tem tempo real: a lista volta do banco ao fechar a janela, ou quando
  // a rede voltar, até uma leitura dar certo.
  const listaDesatualizadaRef = useRef(false);

  const carregar = async () => {
    setLoading(true);
    setErroTela("");
    // Além dos subprodutos, carrega quantos combos usam cada um: a FK
    // combo_subprodutos.subproduto_id é ON DELETE RESTRICT, então subproduto
    // em uso NÃO pode ser excluído — prevenimos o erro (Princípio nº 1) em
    // vez de deixar o banco recusar.
    const [{ data, error }, { data: usos, error: erroUsos }] = await Promise.all([
      listarSubprodutos(),
      listarUsosEmCombos(),
    ]);
    // Falha de leitura não é lista vazia. Sem avisar, a tela dizia "Nenhum
    // subproduto cadastrado" e o operador recadastrava tudo por cima.
    if (error) {
      setErroTela("Não deu para carregar os subprodutos. Recarregue a página, a lista abaixo pode estar incompleta.");
    } else {
      setLista(data ?? []);
      listaDesatualizadaRef.current = false;
    }
    // Sem a contagem de uso em combos, a trava de exclusão cai e o banco
    // recusaria o delete com erro de FK. Melhor avisar e manter a trava.
    if (erroUsos) {
      setErroTela("Não deu para verificar quais subprodutos estão em combos. Recarregue a página antes de excluir qualquer um.");
    }
    const mapa = {};
    for (const u of usos ?? []) mapa[u.subproduto_id] = (mapa[u.subproduto_id] ?? 0) + 1;
    setUsoCombo(mapa);
    setUsoComboOk(!erroUsos);
    setLoading(false);
  };

  useEffect(() => { carregar(); }, []);

  useEffect(() => {
    const aoVoltarARede = () => { if (listaDesatualizadaRef.current) carregar(); };
    window.addEventListener("online", aoVoltarARede);
    return () => window.removeEventListener("online", aoVoltarARede);
  }, []);

  // Quem deixa de ser da gerência com a janela aberta não fica com um Salvar
  // que o banco recusa (ajuste da revisão da rodada 300).
  useEffect(() => {
    if (podeMudar) return;
    setModal(false);
    setEditando(null);
    setExcluindo(null);
    setAvisoLiberacao("");
  }, [podeMudar]);

  const abrirNovo    = () => { setEditando(null); setModal(true); };
  const abrirEditar  = (s) => { setEditando(s); setModal(true); };
  // A senha digitada não fica guardada para a próxima janela.
  const fecharModal  = () => {
    setModal(false);
    setEditando(null);
    liberacao.setSenha("");
    liberacao.setSenhaErro("");
    setAvisoLiberacao("");
    if (listaDesatualizadaRef.current) carregar();
  };
  const aoSalvar     = () => { listaDesatualizadaRef.current = false; fecharModal(); carregar(); };

  // Otimista com desfazer: a gravação não era conferida, então o badge virava
  // "Inativo" na tela e o subproduto continuava à venda no cardápio.
  const toggleAtivo = async (s) => {
    if (!podeMudar) return;
    setErroTela("");
    setLista(prev => prev.map(x => x.id === s.id ? { ...x, ativo: !x.ativo } : x));
    const { error } = await alterarSituacaoSubproduto(s.id, !s.ativo);
    if (error) {
      if (recusaDeAcesso(error)) aoRecusarAcesso?.();
      setLista(prev => prev.map(x => x.id === s.id ? { ...x, ativo: s.ativo } : x));
      setErroTela(error.code === NADA_GRAVADO ? error.message : `Não deu para ${s.ativo ? "desativar" : "ativar"} "${s.nome}". Nada mudou, tente de novo.`);
    }
  };

  // Excluir subproduto — o saldo em estoque_subprodutos some em cascata
  // (FK ON DELETE CASCADE). Bloqueado quando o subproduto está em algum combo
  // (checado antes de abrir o modal), então aqui é só o caminho liberado.
  const confirmarExcluir = async () => {
    if (!excluindo || deletando) return;
    setDeletando(true);
    setErroDelete("");
    const { error } = await excluirSubproduto(excluindo.id);
    if (error) {
      if (recusaDeAcesso(error)) aoRecusarAcesso?.();
      setErroDelete(error.message ?? "Não foi possível excluir o subproduto.");
      setDeletando(false);
      return;
    }
    setLista(prev => prev.filter(x => x.id !== excluindo.id));
    setDeletando(false);
    setExcluindo(null);
  };

  const cats = ["Todos", ...CATEGORIAS];

  const listafiltrada = lista
    .filter(s => catFiltro === "Todos" || s.categoria === catFiltro)
    .filter(s => !busca || s.nome.toLowerCase().includes(busca.toLowerCase()));

  return (
    <div className="subprodutos-view" style={{ "--sub-pad": `${sz.pad}px`, "--sub-pad-sm": `${sz.padSm}px` }}>

      {/* Header */}
      <div className="subprodutos-view__header">
        <div className="subprodutos-view__contagem">
          {lista.length} subproduto{lista.length !== 1 ? "s" : ""}
        </div>
        <div className="subprodutos-view__header-acoes">
          {/* Ajuste da revisão de segurança da rodada 214 (A-2): liberada, a
              tela diz quem liberou e tem o Bloquear, como a tela de Estoque.
              Sem isso, a liberação ficava aberta sem ninguém ver. No Cardápio
              diz "Estoque liberado", como a janela: "Liberado" sozinho não diz
              o que foi liberado (ajuste da revisão do ajuste, ponto 5). */}
          {liberacao.liberado && (
            <button
              type="button"
              onClick={liberacao.bloquear}
              className="subprodutos-view__btn-liberado"
            >
              <LuLockOpen size={15} aria-hidden="true" /> {liberacao.autorizadoPor ? `Estoque liberado por ${liberacao.autorizadoPor}` : "Estoque liberado"} · Bloquear
            </button>
          )}
          {podeMudar && (
            <button
              onClick={abrirNovo}
              className="subprodutos-view__btn-novo"
            >
              <LuPlus size={15} /> Novo Subproduto
            </button>
          )}
        </div>
      </div>

      {/* Filtros */}
      <div className="subprodutos-view__filtros">
        <div className="subprodutos-view__categorias">
          {cats.map(cat => (
            <button
              key={cat}
              onClick={() => setCatFiltro(cat)}
              className={`subprodutos-view__categoria-btn${catFiltro === cat ? " subprodutos-view__categoria-btn--ativa" : ""}`}
            >
              {cat}
            </button>
          ))}
        </div>
        <input
          value={busca}
          onChange={e => setBusca(e.target.value)}
          placeholder="Buscar..."
          className="subprodutos-view__busca"
        />
      </div>

      {/* Tabela */}
      <div className="subprodutos-view__tabela-area">
        {erroTela && (
          <div className="subprodutos-view__erro subprodutos-view__erro-tela" role="alert"><LuTriangleAlert size={14} className="gm-icone-texto" aria-hidden="true" /> {erroTela}</div>
        )}
        {loading ? (
          <div className="subprodutos-view__estado">Carregando…</div>
        ) : erroTela && lista.length === 0 ? (
          // Lista vazia por falha de leitura não é lista vazia: o aviso acima
          // já explica, e "Nenhum subproduto cadastrado" contradiria ele.
          null
        ) : listafiltrada.length === 0 ? (
          <div className="subprodutos-view__vazio">
            <LuPackage size={40} className="subprodutos-view__vazio-icone" />
            <div className="subprodutos-view__vazio-texto">{busca ? "Nenhum resultado" : "Nenhum subproduto cadastrado"}</div>
          </div>
        ) : (
          <div className="subprodutos-view__tabela-moldura">
            <table className="subprodutos-view__tabela">
              <thead>
                <tr className="subprodutos-view__thead-tr">
                  {["Nome", "Categoria", "Unidade", "Preço", "Estoque", "Status", ""].map((h, i) => (
                    // TD015: cabeçalho literal da tabela de subprodutos, não vem de dado.
                    <th key={i} className={`subprodutos-view__th subprodutos-view__th--${i >= 3 ? "centro" : "esquerda"}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {listafiltrada.map(s => (
                  <tr
                    key={s.id}
                    className={`subprodutos-view__tr${s.ativo ? "" : " subprodutos-view__tr--inativo"}`}
                  >
                    <td className="subprodutos-view__td subprodutos-view__nome">{s.nome}</td>
                    <td className="subprodutos-view__td">
                      <span className="subprodutos-view__tag-categoria">{s.categoria}</span>
                    </td>
                    <td className="subprodutos-view__td subprodutos-view__unidade">{s.unidade_medida}</td>
                    <td className="subprodutos-view__td subprodutos-view__td--centro subprodutos-view__preco">{formatarReais(Number(s.preco))}</td>
                    <td className="subprodutos-view__td subprodutos-view__td--centro">
                      {s.controla_estoque ? (() => {
                        const est    = estoqueDe(s);
                        const qtd    = Number(est?.quantidade ?? 0);
                        const minimo = Number(est?.minimo ?? 0);
                        const baixo  = minimo > 0 && qtd <= minimo;
                        return (
                          <span className={`subprodutos-view__estoque-qtd${baixo ? " subprodutos-view__estoque-qtd--baixo" : ""}`}>
                            {baixo && <LuTriangleAlert size={13} />}{qtd}
                          </span>
                        );
                      })() : (
                        <span className="subprodutos-view__estoque-vazio">—</span>
                      )}
                    </td>
                    <td className="subprodutos-view__td subprodutos-view__td--centro">
                      <button
                        onClick={() => toggleAtivo(s)}
                        disabled={!podeMudar}
                        className={`subprodutos-view__badge-status subprodutos-view__badge-status--${s.ativo ? "ativo" : "inativo"}`}
                      >
                        {s.ativo ? "Ativo" : "Inativo"}
                      </button>
                    </td>
                    <td className="subprodutos-view__td subprodutos-view__td--direita">
                      {podeMudar && (
                        <div className="subprodutos-view__acoes">
                          <button
                            onClick={() => abrirEditar(s)}
                            className="subprodutos-view__btn-editar"
                          >
                            <LuPencil size={13} /> Editar
                          </button>
                          <button aria-label="Excluir subproduto"
                            onClick={() => { setErroDelete(""); setExcluindo(s); }}
                            className="subprodutos-view__btn-excluir"
                            title="Excluir subproduto"
                          >
                            <LuTrash2 size={13} />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modal && (
        <ModalSubproduto
          item={editando}
          onClose={fecharModal}
          onSalvo={aoSalvar}
          onSemInternet={() => { listaDesatualizadaRef.current = true; }}
          liberacao={liberacao}
          avisoLiberacao={avisoLiberacao}
          limparAviso={() => setAvisoLiberacao("")}
          aoRecusarAcesso={aoRecusarAcesso}
          sz={sz}
        />
      )}

      {/* Confirmação de exclusão */}
      {excluindo && createPortal((() => {
        const usos = usoCombo[excluindo.id] ?? 0;
        // Sem a contagem de combos, "0 usos" não quer dizer nada — prometer
        // exclusão e levar erro de FK do banco é pior do que não deixar entrar.
        const usoDesconhecido = !usoComboOk;
        const bloqueado = usos > 0 || usoDesconhecido;
        return (
          <div {...fecharAoClicarFora(() => !deletando && setExcluindo(null))} className="subprodutos-view__confirm-overlay">
            <div className={`subprodutos-view__confirm-modal subprodutos-view__confirm-modal--${bloqueado ? "bloqueado" : "perigo"}`}>
              <div className="subprodutos-view__confirm-topo">
                <div className="subprodutos-view__confirm-icone">
                  <LuTriangleAlert size={22} />
                </div>
                <div>
                  <div className="subprodutos-view__confirm-titulo">{bloqueado ? (usoDesconhecido ? "Não dá para excluir agora" : "Não dá para excluir") : "Excluir subproduto?"}</div>
                  <div className="subprodutos-view__confirm-sub"><strong className="subprodutos-view__destaque">{excluindo.nome}</strong></div>
                </div>
              </div>

              {bloqueado ? (
                <div className="subprodutos-view__confirm-aviso">
                  {usoDesconhecido ? (
                    <>Não conseguimos verificar se este subproduto está em algum combo. Recarregue a página e tente de novo. Enquanto isso, você pode deixá-lo <strong>inativo</strong> para que ele não apareça na venda.</>
                  ) : (
                    <>Este subproduto está em <strong className="subprodutos-view__destaque">{usos} combo{usos !== 1 ? "s" : ""}</strong>. Remova-o desse{usos !== 1 ? "s" : ""} combo{usos !== 1 ? "s" : ""} antes de excluir. Enquanto isso, você pode deixá-lo <strong>inativo</strong> para que ele não apareça na venda.</>
                  )}
                </div>
              ) : (
                <div className="subprodutos-view__confirm-aviso">
                  Esta ação <strong className="subprodutos-view__perigo">não pode ser desfeita</strong>. O subproduto e o saldo de estoque dele serão removidos permanentemente.
                </div>
              )}

              {erroDelete && <div className="subprodutos-view__erro subprodutos-view__erro--confirmar"><LuTriangleAlert size={14} className="gm-icone-texto" aria-hidden="true" /> {erroDelete}</div>}

              <div className="subprodutos-view__confirm-botoes">
                {bloqueado ? (
                  <button onClick={() => setExcluindo(null)} className="subprodutos-view__confirm-btn-cancelar">Entendi</button>
                ) : (
                  <>
                    <button onClick={() => setExcluindo(null)} disabled={deletando} className="subprodutos-view__confirm-btn-cancelar">Cancelar</button>
                    <button onClick={confirmarExcluir} disabled={deletando} className="subprodutos-view__confirm-btn-excluir">{deletando ? "Excluindo…" : "Sim, excluir"}</button>
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })(), document.body)}
    </div>
  );
}
