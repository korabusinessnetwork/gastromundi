import { useEffect, useId, useRef, useState } from "react";
import { LuCheck, LuLoaderCircle, LuX } from "react-icons/lu";
import { fmtComanda } from "@/pages/mobile/fmt";
import { LETRAS_DA_MESA, limparMesa, mudancaDaMesa } from "@/features/comandas/regras/mesaDaComanda";
import "./MudarMesaSheet.css";

/**
 * MudarMesaSheet, a mesa e o apelido da comanda pelo celular, sem senha (rodada 347).
 *
 * Intuitivo porque é uma pergunta só, com as palavras da Frente de Caixa: os dois campos já vêm com o que a comanda tem, a
 * mesa selecionada, e o botão só acende quando há o que salvar. Digitar a mesa nova e tocar em Salvar são os dois passos.
 *
 * Fica no alto da tela, e não embaixo como as outras folhas: no iPhone o teclado sobe por cima da página, e ali ele não
 * alcança nem os campos nem o Salvar. Só monta aberta, então cada abertura começa com a comanda como ela está.
 *
 * @param {{ comanda: object, salvando: boolean, onSalvar: (escrito: { mesa: string, apelido: string }) => Promise<string>, onFechar: () => void }} p
 *   `onSalvar` devolve a frase da falha, que aparece aqui com o que foi escrito, ou vazio
 */
export default function MudarMesaSheet({ comanda, salvando, onSalvar, onFechar }) {
  const id = useId();
  const [mesa, setMesa] = useState(comanda.mesa || "");
  const [apelido, setApelido] = useState(comanda.apelido || "");
  const [erro, setErro] = useState("");
  const campoDaMesa = useRef(null);
  // Selecionada, a mesa nova é digitada por cima da velha, sem apagar antes.
  useEffect(() => { campoDaMesa.current?.select(); }, []);
  const aberta = useRef(true);
  useEffect(() => { aberta.current = true; return () => { aberta.current = false; }; }, []);

  const semMesa = !limparMesa(mesa);
  const mudou = mudancaDaMesa(comanda, { mesa, apelido });
  const titulo = comanda.mesa ? "Mudar mesa" : "Informar mesa";
  const escrever = (guardar) => (e) => { guardar(e.target.value); setErro(""); };

  const salvar = async (e) => {
    e.preventDefault();
    if (!mudou || salvando) return;
    setErro("");
    const falha = await onSalvar({ mesa, apelido });
    if (aberta.current) setErro(falha);
  };

  return (
    <div className="mudar-mesa">
      <button type="button" className="mudar-mesa__fundo" onClick={onFechar} aria-label="Fechar sem mudar a mesa" tabIndex={-1} />
      <form className="mudar-mesa__painel" role="dialog" aria-modal="true" aria-label={titulo} onSubmit={salvar}>
        <header className="mudar-mesa__cabecalho">
          <div className="mudar-mesa__titulos">
            <h3 className="mudar-mesa__titulo">{titulo}</h3>
            <span className="mudar-mesa__qual">{fmtComanda(comanda.comanda)}</span>
          </div>
          <button type="button" className="mudar-mesa__fechar" onClick={onFechar} aria-label="Fechar">
            <LuX aria-hidden="true" />
          </button>
        </header>

        <div className="mudar-mesa__campos">
          <div className="mudar-mesa__campo">
            <label htmlFor={`${id}-mesa`}>Número ou nome da mesa *</label>
            <input
              id={`${id}-mesa`} ref={campoDaMesa} type="text" autoFocus maxLength={LETRAS_DA_MESA} placeholder="Ex: 5, Varanda"
              value={mesa} onChange={escrever(setMesa)} readOnly={salvando} autoComplete="off" enterKeyHint="done"
            />
          </div>
          <div className="mudar-mesa__campo">
            <label htmlFor={`${id}-apelido`}>Apelido do cliente (opcional)</label>
            <input
              id={`${id}-apelido`} type="text" maxLength={LETRAS_DA_MESA} placeholder="Ex: João, Família Silva"
              value={apelido} onChange={escrever(setApelido)} readOnly={salvando} autoComplete="off" enterKeyHint="done"
            />
          </div>
        </div>

        {erro ? <p className="mudar-mesa__erro" role="alert">{erro}</p> : null}

        <button type="submit" className="mudar-mesa__salvar" disabled={salvando || !mudou}>
          {salvando ? <LuLoaderCircle className="mudar-mesa__girando" aria-hidden="true" /> : semMesa ? null : <LuCheck aria-hidden="true" />}
          {salvando ? "Salvando…" : semMesa ? "Escreva a mesa" : "Salvar"}
        </button>
      </form>
    </div>
  );
}
