import { useState } from "react";
import { formatarReais } from "@/lib/dinheiro";
import { andamentoDaMeta } from "@/features/dashboard/regras/painel";
import "./MetaDoMes.css";

// Barra da meta dentro do cartão "Faturamento do mês". Sem meta, o dono vê o
// botão para definir ali mesmo; quem não é dono só vê o número.
export default function MetaDoMes({ faturamento, meta, podeDefinir, onDefinir }) {
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState("");
  const andamento = andamentoDaMeta(faturamento, meta);

  const salvar = async () => {
    const valor = Number(String(texto).replace(/\./g, "").replace(",", "."));
    if (!Number.isFinite(valor) || valor <= 0) { setErro("Digite um valor maior que zero."); return; }
    const r = await onDefinir(Math.round(valor * 100) / 100);
    if (!r.ok) { setErro(r.erro); return; }
    setEditando(false); setErro("");
  };

  if (editando) {
    return (
      <div className="meta-mes__form">
        <input
          autoFocus inputMode="decimal" value={texto} aria-label="Meta de faturamento do mês"
          onChange={(e) => { setTexto(e.target.value); setErro(""); }}
          onKeyDown={(e) => { if (e.key === "Enter") salvar(); if (e.key === "Escape") setEditando(false); }}
          placeholder="Ex.: 140000" className="meta-mes__campo"
        />
        <button type="button" className="meta-mes__btn meta-mes__btn--pri" onClick={salvar}>Salvar</button>
        <button type="button" className="meta-mes__btn" onClick={() => { setEditando(false); setErro(""); }}>Cancelar</button>
        {erro && <div className="meta-mes__erro" role="alert">{erro}</div>}
      </div>
    );
  }

  if (!andamento) {
    return podeDefinir
      ? <button type="button" className="meta-mes__definir" onClick={() => { setTexto(""); setEditando(true); }}>Definir meta do mês</button>
      : null;
  }

  const frase = andamento.batida
    ? "Meta batida"
    : `Faltam ${formatarReais(andamento.falta)}${andamento.diasRestantes > 0 ? `, ${andamento.diasRestantes} ${andamento.diasRestantes === 1 ? "dia" : "dias"} pela frente` : ", último dia"}`;
  return (
    <div className="meta-mes">
      <div className="meta-mes__linha">
        <span>Meta de {formatarReais(meta)}, {andamento.pct}%</span>
        {podeDefinir && <button type="button" className="meta-mes__trocar" onClick={() => { setTexto(String(meta)); setEditando(true); }}>Trocar</button>}
      </div>
      <div className="meta-mes__barra" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={andamento.pct} aria-label="Andamento da meta do mês">
        <i style={{ "--meta-pct": `${andamento.pct}%` }} className={andamento.batida ? "meta-mes__feito meta-mes__feito--batida" : "meta-mes__feito"} />
      </div>
      <div className="meta-mes__frase">{frase}</div>
    </div>
  );
}
