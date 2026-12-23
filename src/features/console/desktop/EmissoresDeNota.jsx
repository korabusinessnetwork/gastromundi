import { useCallback, useEffect, useMemo, useState } from "react";
import { LuReceipt, LuTriangleAlert } from "react-icons/lu";
import { situacaoDosProvedoresPlataforma } from "@/features/fiscal/dados/provedorFiscal";
import "./EmissoresDeNota.css";

const SELOS = { recusada: "Cadastro recusado", nao_cadastrada: "Ainda não cadastrado", cadastrada: "Cadastrado" };
const ORDEM = { recusada: 0, nao_cadastrada: 1, cadastrada: 2 };

/**
 * Cadastro no emissor de notas, na Saúde da operação do Console (rodada 241):
 * cada estabelecimento que emite pelo Brasil NFe, com a situação do cadastro
 * e o motivo quando foi recusado. Quem emite Direto na Sefaz não aparece,
 * porque não tem cadastro a acompanhar.
 *
 * Por que é intuitivo (Princípio nº1): a lista começa por quem está com o
 * cadastro recusado, que é quem não está emitindo nota agora, e cada linha diz
 * o nome, a situação por extenso e o motivo, sem precisar abrir nada. Quando
 * ninguém usa o emissor, ou o banco ainda não tem a função, o quadro não ocupa
 * espaço na tela.
 */
export default function EmissoresDeNota() {
  const [lista, setLista] = useState([]);
  const [erro, setErro] = useState(null);

  const carregar = useCallback(async (valendo = () => true) => {
    setErro(null);
    const { data, error } = await situacaoDosProvedoresPlataforma();
    if (!valendo()) return;
    if (error) { setErro(error); setLista([]); return; }
    setLista(data.disponivel ? data.lista : []);
  }, []);

  useEffect(() => {
    let atual = true;
    carregar(() => atual);
    return () => { atual = false; };
  }, [carregar]);

  const doEmissor = useMemo(
    () => lista
      .filter((l) => l.provedor === "brasilnfe")
      .sort((a, b) => ORDEM[a.situacao] - ORDEM[b.situacao] || a.nome.localeCompare(b.nome, "pt-BR")),
    [lista]
  );

  if (erro) {
    return (
      <section className="emissores-nota" aria-label="Cadastro no emissor de notas">
        <div className="emissores-nota__erro" role="alert">
          <span><LuTriangleAlert size={16} aria-hidden /> {erro.message}</span>
          {!erro.semPermissao && (
            <button type="button" className="emissores-nota__tentar" onClick={() => carregar()}>Tentar de novo</button>
          )}
        </div>
      </section>
    );
  }

  if (doEmissor.length === 0) return null;

  return (
    <section className="emissores-nota" aria-labelledby="emissores-nota-titulo">
      <h3 id="emissores-nota-titulo" className="emissores-nota__titulo">
        <LuReceipt size={18} aria-hidden /> Cadastro no emissor de notas (Brasil NFe)
      </h3>
      <ul className="emissores-nota__lista">
        {doEmissor.map((l) => (
          <li key={l.tenantId} className={`emissores-nota__item emissores-nota__item--${l.situacao}`}>
            <span className="emissores-nota__nome">{l.nome}</span>
            <span className={`emissores-nota__selo emissores-nota__selo--${l.situacao}`}>{SELOS[l.situacao]}</span>
            {l.situacao === "recusada" && (
              <span className="emissores-nota__motivo">{l.mensagem ? `Motivo: ${l.mensagem}` : "Sem motivo informado."}</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
