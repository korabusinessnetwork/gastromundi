import { useState, useEffect, useMemo } from "react";
import { listarConfigFiscalDosItens } from "@/features/fiscal/dados/itensFiscal";
import { buscarConfigFiscal } from "@/features/fiscal/dados/fiscalConfigRepo";
import { faltasDoImposto, produtosQueVaoNaNota } from "@/features/fiscal/regras/preenchimentoFiscal";
import { lerComSessaoConferida } from "@/features/admin/dados/leituraConferida";
import { COMO_LER_DE_NOVO } from "@/features/admin/hooks/useCadastrosAdministrativos";
import { useCatalogo, useSessao } from "@/context/AppContext";
import { LuSearch, LuX, LuTriangleAlert, LuClipboardList, LuPackage, LuCheck } from "react-icons/lu";
import "./ImpostosAdmin.css";
import ModalFiscal from "./impostos/ModalFiscal";
import { nomeBateComBusca } from "@/lib/busca";

// Os cargos que leem e gravam `itens_fiscal` no banco (`itens_fiscal_all_gerente_admin`).
const CARGOS = ["gerente", "admin"];
const SEM_CARGO = "Só gerente e administrador veem as configurações fiscais. Se o seu cargo mudou, saia do sistema e entre outra vez.";

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/**
 * <ImpostosAdmin>, o imposto de cada produto para a nota fiscal.
 *
 * Por que é intuitiva (Princípio nº1): o topo diz quantos produtos já estão
 * prontos para a nota e quantos faltam; o selo Pronto só aparece quando o
 * produto tem tudo o que a nota exige, e o Incompleto diz o que falta na
 * própria linha. Para não preencher produto por produto (F-2), o dono marca
 * uma categoria inteira, ou os produtos que quiser, e aplica o mesmo imposto a
 * todos de uma vez; a janela já começa com o imposto de um produto pronto da
 * seleção e diz quantos produtos vão receber.
 */
export default function ImpostosAdmin() {
  const { products } = useCatalogo();
  const { tenant } = useSessao();

  const [fiscalMap,    setFiscalMap]    = useState({}); // { item_id: dados_fiscal }
  const [crt,          setCrt]          = useState(null);
  const [loading,      setLoading]      = useState(true);
  const [loadErro,     setLoadErro]     = useState("");
  const [busca,        setBusca]        = useState("");
  const [catFiltro,    setCatFiltro]    = useState("Todos");
  const [statusFiltro, setStatusFiltro] = useState("Todos");
  const [modal,        setModal]        = useState(null); // { itens, dados, modeloDe, lote }
  const [marcados,     setMarcados]     = useState(() => new Set());

  // Produtos que vão na nota (Produção e Insumo ficam de fora).
  const itens = useMemo(() => produtosQueVaoNaNota(products), [products]);

  const categorias = useMemo(() =>
    [...new Set(itens.map(p => p.category).filter(Boolean))].sort(),
    [itens]
  );

  const carregarFiscal = async () => {
    if (!itens.length) { setLoading(false); setLoadErro(""); return; }
    setLoading(true);
    setLoadErro("");
    const ids = itens.map(p => p.id);
    // Vazio sem certeza conta como falha (rodada 236): com tudo "Sem imposto",
    // configurar um item gravaria a janela em branco por cima do que ele já tem.
    const [{ data, error }, config] = await Promise.all([
      lerComSessaoConferida(() => listarConfigFiscalDosItens(ids), tenant?.id, { cargos: CARGOS }),
      buscarConfigFiscal(),
    ]);
    if (error) {
      // Sem os dados reais, mostrar tudo como "Sem imposto" enganaria o usuário.
      setLoadErro(error.code === "leitura_sem_cargo" ? SEM_CARGO : `Não deu para carregar as configurações fiscais. ${COMO_LER_DE_NOVO}`);
      setLoading(false);
      return;
    }
    const map = {};
    (data ?? []).forEach(d => { map[d.item_id] = d; });
    setFiscalMap(map);
    // Sem o regime lido, a janela aceita CSOSN ou CST e avisa.
    setCrt(config?.data?.crt ?? null);
    setLoading(false);
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps -- recarrega os dados fiscais quando muda a lista de itens; `carregarFiscal` é recriada a cada renderização
  useEffect(() => { carregarFiscal(); }, [itens]);

  // Situação de cada produto: pronto, incompleto (com o que falta) ou sem imposto.
  const situacao = useMemo(() => {
    const m = {};
    for (const p of itens) {
      const fiscal = fiscalMap[p.id];
      const faltas = fiscal ? faltasDoImposto(fiscal, crt) : null;
      m[p.id] = !fiscal ? { tipo: "sem" } : faltas.length === 0 ? { tipo: "pronto" } : { tipo: "incompleto", falta: faltas[0].texto };
    }
    return m;
  }, [itens, fiscalMap, crt]);

  const onSaved = (ids, payload) => {
    setFiscalMap(prev => {
      const novo = { ...prev };
      for (const id of ids) novo[id] = { ...prev[id], ...payload, item_id: id };
      return novo;
    });
    // Depois de aplicar aos marcados, a seleção já cumpriu o papel.
    if (modal?.lote) setMarcados(new Set());
  };

  // Filtragem
  const itensFiltrados = useMemo(() => {
    return itens.filter(p => {
      const pronto = situacao[p.id]?.tipo === "pronto";
      if (catFiltro    !== "Todos" && p.category !== catFiltro) return false;
      if (statusFiltro === "Prontos"  && !pronto) return false;
      if (statusFiltro === "Faltando" &&  pronto) return false;
      if (busca && !nomeBateComBusca(p.name, busca.toLowerCase())) return false;
      return true;
    });
  }, [itens, situacao, catFiltro, statusFiltro, busca]);

  // Agrupados por categoria
  const grupos = useMemo(() => {
    const m = {};
    itensFiltrados.forEach(p => {
      if (!m[p.category]) m[p.category] = [];
      m[p.category].push(p);
    });
    return Object.entries(m).sort(([a], [b]) => a.localeCompare(b));
  }, [itensFiltrados]);

  const totalProntos = itens.filter(p => situacao[p.id]?.tipo === "pronto").length;
  const totalFaltando = itens.length - totalProntos;

  const alternar = (id) => setMarcados(prev => {
    const novo = new Set(prev);
    if (novo.has(id)) novo.delete(id); else novo.add(id);
    return novo;
  });
  const alternarCategoria = (itensCat, marcar) => setMarcados(prev => {
    const novo = new Set(prev);
    for (const p of itensCat) { if (marcar) novo.add(p.id); else novo.delete(p.id); }
    return novo;
  });

  const abrirLote = () => {
    const selecionados = itens.filter(p => marcados.has(p.id));
    if (selecionados.length === 0) return;
    // A janela começa com o imposto de um produto pronto da seleção, se houver.
    const modelo = selecionados.find(p => situacao[p.id]?.tipo === "pronto");
    setModal({ itens: selecionados, dados: modelo ? fiscalMap[modelo.id] : {}, modeloDe: modelo?.name, lote: true });
  };

  if (loading) {
    return <div className="impostos-admin__carregando">Carregando os impostos dos produtos...</div>;
  }

  if (loadErro) {
    return (
      <div className="impostos-admin__falha-carga">
        <div className="impostos-admin__erro impostos-admin__erro--grande" role="alert">
          <LuTriangleAlert size={16} className="impostos-admin__erro-icone" /> {loadErro}
        </div>
        {/* Com o cargo do token de fora, tentar de novo nunca resolveria. */}
        {loadErro !== SEM_CARGO && (
          <button onClick={carregarFiscal} className="impostos-admin__btn-salvar">
            Tentar de novo
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="impostos-admin">
      {/* Cabeçalho */}
      <div className="impostos-admin__cabecalho">
        <div className="impostos-admin__cabecalho-titulo">Impostos dos produtos</div>
        <div className="impostos-admin__cabecalho-sub">
          A nota fiscal precisa do NCM, do CFOP e da situação do ICMS de cada produto. Produção e
          Insumo ficam de fora porque não são vendidos.
        </div>
      </div>

      {/* Contagem */}
      <div className="impostos-admin__badges">
        <span className="impostos-admin__badge impostos-admin__tom--total">{plural(itens.length, "produto", "produtos")}</span>
        <span className="impostos-admin__badge impostos-admin__tom--configurado">{plural(totalProntos, "pronto", "prontos")}</span>
        <span className="impostos-admin__badge impostos-admin__tom--pendente">{totalFaltando} faltando</span>
      </div>

      {/* Filtros */}
      <div className="impostos-admin__filtros">
        <div className="impostos-admin__busca-wrap">
          <LuSearch size={15} className="impostos-admin__busca-icone" />
          <input
            value={busca}
            onChange={e => setBusca(e.target.value)}
            placeholder="Buscar produto..."
            aria-label="Buscar produto"
            className={`impostos-admin__busca-input${busca ? " impostos-admin__busca-input--preenchida" : ""}`}
          />
          {busca && (
            <button aria-label="Limpar busca" onClick={() => setBusca("")} className="impostos-admin__busca-limpar">
              <LuX size={14} />
            </button>
          )}
        </div>

        <select
          value={catFiltro}
          onChange={e => setCatFiltro(e.target.value)}
          aria-label="Categoria"
          className="impostos-admin__filtro-select"
        >
          <option value="Todos">Todas as categorias</option>
          {categorias.map(c => <option key={c} value={c}>{c}</option>)}
        </select>

        <select
          value={statusFiltro}
          onChange={e => setStatusFiltro(e.target.value)}
          aria-label="Situação"
          className="impostos-admin__filtro-select"
        >
          <option value="Todos">Todos os produtos</option>
          <option value="Prontos">Prontos para a nota</option>
          <option value="Faltando">Faltando imposto</option>
        </select>
      </div>

      {/* Marcados: aplicar o mesmo imposto de uma vez */}
      {marcados.size > 0 && (
        <div className="impostos-admin__lote" role="region" aria-label="Produtos marcados">
          <span className="impostos-admin__lote-texto">
            {marcados.size === 1 ? "1 produto marcado" : `${marcados.size} produtos marcados`}
          </span>
          <button type="button" className="impostos-admin__btn-lote" onClick={abrirLote}>
            Aplicar o mesmo imposto
          </button>
          <button type="button" className="impostos-admin__btn-desmarcar" onClick={() => setMarcados(new Set())}>
            Desmarcar todos
          </button>
        </div>
      )}

      {/* Lista agrupada */}
      {grupos.length === 0 ? (
        <div className="impostos-admin__vazio">
          <LuClipboardList className="impostos-admin__vazio-icone" aria-hidden="true" />
          <div className="impostos-admin__vazio-mensagem">
            {itens.length === 0 ? "Nenhum produto à venda cadastrado ainda." : "Nenhum produto encontrado com esses filtros."}
          </div>
        </div>
      ) : (
        <div className="impostos-admin__grupos">
          {grupos.map(([cat, itensCat]) => {
            const todosMarcados = itensCat.every(p => marcados.has(p.id));
            return (
              <div key={cat}>
                <div className="impostos-admin__grupo-header">
                  <label className="impostos-admin__marcar">
                    <input
                      type="checkbox"
                      checked={todosMarcados}
                      onChange={() => alternarCategoria(itensCat, !todosMarcados)}
                      aria-label={`Marcar todos de ${cat}`}
                    />
                  </label>
                  <span className="impostos-admin__grupo-titulo">{cat}</span>
                  <span className="impostos-admin__grupo-contador">
                    {plural(itensCat.length, "produto", "produtos")}
                  </span>
                  <div className="impostos-admin__grupo-linha" />
                </div>

                <div className="impostos-admin__grupo-lista">
                  {itensCat.map((item) => {
                    const fiscal = fiscalMap[item.id];
                    const sit = situacao[item.id] ?? { tipo: "sem" };
                    return (
                      <div key={item.id} className="impostos-admin__item">
                        <label className="impostos-admin__marcar">
                          <input
                            type="checkbox"
                            checked={marcados.has(item.id)}
                            onChange={() => alternar(item.id)}
                            aria-label={`Marcar ${item.name}`}
                          />
                        </label>

                        <div className="impostos-admin__item-icone">
                          <LuPackage aria-hidden="true" />
                        </div>

                        <div className="impostos-admin__item-texto">
                          <div className="impostos-admin__item-nome">{item.name}</div>
                          {sit.tipo === "pronto" && (
                            <div className="impostos-admin__item-ncm">NCM {fiscal.ncm}, CFOP {fiscal.cfop}</div>
                          )}
                          {sit.tipo === "incompleto" && (
                            <div className="impostos-admin__item-falta">{sit.falta}</div>
                          )}
                        </div>

                        <span className={`impostos-admin__item-badge impostos-admin__tom--${sit.tipo === "pronto" ? "configurado" : "pendente"}`}>
                          {sit.tipo === "pronto" && <LuCheck size={13} aria-hidden="true" />}
                          {sit.tipo === "pronto" ? "Pronto" : sit.tipo === "incompleto" ? "Incompleto" : "Sem imposto"}
                        </span>

                        <button
                          onClick={() => setModal({ itens: [item], dados: fiscal ?? {} })}
                          className={`impostos-admin__btn-configurar${fiscal ? " impostos-admin__btn-configurar--editar" : ""}`}
                        >
                          {fiscal ? "Editar" : "Configurar"}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modal && (
        <ModalFiscal
          itens={modal.itens}
          crt={crt}
          dadosSalvos={modal.dados}
          modeloDe={modal.modeloDe}
          onClose={() => setModal(null)}
          onSaved={onSaved}
        />
      )}
    </div>
  );
}
