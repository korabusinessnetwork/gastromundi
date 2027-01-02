import { useMemo, useRef } from "react";
import { LuBookOpen, LuSearch, LuSearchX, LuX } from "react-icons/lu";
import { buscarManuais, normalizarBusca } from "../regras/busca";
import { agruparPorArea } from "../regras/catalogo";
import CartaoDoManual from "./CartaoDoManual";
import "./IndiceDosManuais.css";

/**
 * O índice do blog: título, apresentação, busca e os artigos agrupados por
 * assunto, cada assunto com o seu título de seção. Sem fileira de filtros de
 * categoria (pedido do dono em outra tela): o assunto é o título da seção.
 *
 * @param {{
 *   manuais: object[], cabecalho?: import("react").ReactNode, treinaAEquipe: boolean,
 *   primeiroAssunto?: string|null, termo: string, onBuscar: (termo: string) => void,
 *   onAbrir: (id: string) => void, focarId: string|null, onFocado: () => void,
 * }} props
 */
export default function IndiceDosManuais({ manuais, cabecalho, treinaAEquipe, primeiroAssunto = null, termo, onBuscar, onAbrir, focarId, onFocado }) {
  const campo = useRef(null);
  const encontrados = useMemo(() => buscarManuais(manuais, termo), [manuais, termo]);
  const grupos = useMemo(() => agruparPorArea(encontrados, primeiroAssunto), [encontrados, primeiroAssunto]);
  const buscando = normalizarBusca(termo) !== "";
  // Os dois "Limpar busca" somem depois do toque: o foco volta ao campo, pronto
  // para a próxima palavra.
  const limpar = () => {
    onBuscar("");
    campo.current?.focus();
  };

  return (
    <div className="manuais-indice">
      {cabecalho ?? (
        <header className="manuais-indice__topo">
          <h1 className="manuais-indice__titulo">Manuais</h1>
          <p className="manuais-indice__intro">
            {treinaAEquipe
              ? "O passo a passo de cada tela do sistema, para aprender sem pressa e para treinar a equipe."
              : "O passo a passo das telas que você usa, para aprender sem pressa."}
          </p>
        </header>
      )}

      {manuais.length === 0 ? (
        <div className="manuais-indice__vazio" role="status">
          <LuBookOpen size={32} aria-hidden="true" />
          <p>Os manuais estão sendo escritos. Em breve eles aparecem aqui.</p>
        </div>
      ) : (
        <>
          <div className="manuais-indice__busca" role="search">
            <LuSearch size={20} aria-hidden="true" className="manuais-indice__lupa" />
            <input
              ref={campo}
              type="search"
              value={termo}
              onChange={(e) => onBuscar(e.target.value)}
              placeholder="Buscar nos manuais"
              aria-label="Buscar nos manuais"
              className="manuais-indice__campo"
            />
            {termo !== "" && (
              <button type="button" aria-label="Limpar busca" onClick={limpar} className="manuais-indice__limpar">
                <LuX size={18} aria-hidden="true" />
              </button>
            )}
          </div>

          {buscando && encontrados.length > 0 && (
            <p className="manuais-indice__contagem">
              {encontrados.length === 1 ? "1 manual encontrado" : `${encontrados.length} manuais encontrados`}
            </p>
          )}

          {encontrados.length === 0 ? (
            <div className="manuais-indice__vazio" role="status">
              <LuSearchX size={32} aria-hidden="true" />
              <p>Nenhum manual com “{termo.trim()}”. Confira a palavra ou limpe a busca.</p>
              <button type="button" onClick={limpar} className="manuais-indice__limpar-busca">
                Limpar busca
              </button>
            </div>
          ) : (
            grupos.map(({ area, manuais: doAssunto }) => (
              <section key={area.id} aria-labelledby={`manuais-assunto-${area.id}`} className="manuais-indice__assunto">
                <h2 id={`manuais-assunto-${area.id}`} className="manuais-indice__assunto-titulo">{area.titulo}</h2>
                <ul className="manuais-indice__cartoes">
                  {doAssunto.map((artigo) => (
                    <li key={artigo.id}>
                      <CartaoDoManual
                        artigo={artigo}
                        assunto={area.titulo}
                        onAbrir={onAbrir}
                        focar={artigo.id === focarId}
                        onFocado={onFocado}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </>
      )}
    </div>
  );
}
