import { useEffect, useRef, useState } from "react";
import { LuCircleCheck, LuInfo, LuPercent } from "react-icons/lu";
import { useCadastroTaxas } from "@/features/financeiro/hooks/useCadastroTaxas";
import { formatarTaxa, PRIMEIRO_DIA, quandoCai, TAXA_AINDA_NAO, ultimoDiaDeInicio } from "@/features/financeiro/regras/cadastroTaxa";
import { formatarReais } from "@/lib/dinheiro";
import { diaLocalISO, rotuloDiaBR } from "@/utils/datas";
import "./CadastroTaxas.css";

// O "Cadastrar taxas" do Financeiro abre a aba com `&ir=taxas`.
const pediuAsTaxas = () => new URLSearchParams(window.location.search).get("ir") === "taxas";
/** O pedido vale uma vez só: sai do endereço sem criar um passo a mais no Voltar do navegador. */
function esquecerOPedido() {
  const endereco = new URL(window.location.href);
  endereco.searchParams.delete("ir");
  window.history.replaceState(window.history.state, "", endereco);
}

const fraseTaxa = ({ taxa, dias }) => `${formatarTaxa(taxa)} de taxa, cai ${quandoCai(dias)}`;

/**
 * A taxa e o prazo de cada forma de pagamento, em Configurações, Meios de
 * Pagamento, no computador e no celular (rodada 250).
 *
 * Por que é intuitivo: cada forma é uma linha que já diz a situação dela em
 * português, com um botão só. Ao digitar, a tela traduz a taxa para uma venda de
 * R$ 100,00, que é como o dono pensa, e diz antes de salvar, e não depois, o que a
 * escolha faz com o lucro dos meses passados e com a mudança que já está marcada. O
 * que não mudaria nada nem chega a ser salvo: a tela diz desde quando aquilo já vale.
 *
 * @param {{ onEditando?: (editando: boolean) => void }} p a tela em volta
 *   esconde o próprio "Salvar" enquanto uma taxa é editada: um botão de salvar só
 */
export default function CadastroTaxas({ onEditando }) {
  const {
    estado, semEstabelecimento, online, formas, podeMudar, primeira, form, dados, erros, podeSalvar, consequencia, dica, falta,
    hoje, salvando, erro, aviso,
    editar, cancelar, mudar, salvar, tentarDeNovo,
  } = useCadastroTaxas();
  const [saiuDe, setSaiuDe] = useState({}); // campos já visitados: só neles o erro aparece

  // Vindo do atalho, leva até este cartão, que fica abaixo da dobra. De novo quando a
  // lista chega e o cartão cresce, mas só se a pessoa ainda não foi para outro lugar.
  const tituloRef = useRef(null);
  const [veioDoAtalho] = useState(pediuAsTaxas);
  useEffect(() => {
    if (!veioDoAtalho) return;
    if (pediuAsTaxas()) {
      esquecerOPedido();
      tituloRef.current.focus({ preventScroll: true });
    }
    if (document.activeElement === tituloRef.current) tituloRef.current.scrollIntoView?.({ block: "start" });
  }, [veioDoAtalho, estado]);

  const editando = form !== null;
  useEffect(() => {
    onEditando?.(editando);
    return () => onEditando?.(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- avisa só quando a edição abre ou fecha
  }, [editando]);

  const campo = (nome) => ({
    id: `taxa-${nome}`,
    value: form[nome],
    onChange: (e) => mudar({ [nome]: e.target.value }),
    onBlur: () => setSaiuDe((v) => ({ ...v, [nome]: true })),
    "aria-invalid": Boolean(saiuDe[nome] && erros[nome]),
    className: "cadastro-taxas__input",
  });
  const motivo = (nome) => (saiuDe[nome] && erros[nome] ? <span className="cadastro-taxas__erro">{erros[nome]}</span> : null);

  const formulario = () => (
    <form className="cadastro-taxas__form" onSubmit={(e) => { e.preventDefault(); salvar(); }}>
      <div className="cadastro-taxas__dupla">
        <div className="cadastro-taxas__campo">
          <label htmlFor="taxa-taxa">Quanto a maquininha desconta (%)</label>
          <input type="text" inputMode="decimal" autoComplete="off" placeholder="Exemplo: 3,50" maxLength={8} autoFocus {...campo("taxa")} />
          {motivo("taxa") ?? <span className="cadastro-taxas__dica">Está no contrato ou no aplicativo da maquininha.</span>}
        </div>
        <div className="cadastro-taxas__campo">
          <label htmlFor="taxa-dias">Em quantos dias o dinheiro cai</label>
          <input type="text" inputMode="numeric" autoComplete="off" placeholder="Exemplo: 30" maxLength={3} {...campo("dias")} />
          {motivo("dias") ?? <span className="cadastro-taxas__dica">Use 0 se cai na hora.</span>}
        </div>
      </div>

      {primeira ? (
        <div className="cadastro-taxas__campo">
          <span id="taxa-anteriores" className="cadastro-taxas__pergunta">Esta taxa vale para quais vendas?</span>
          <div className="cadastro-taxas__opcoes" role="group" aria-labelledby="taxa-anteriores">
            {[[false, "Só as vendas de hoje em diante"], [true, "Também as vendas anteriores"]].map(([valor, texto]) => (
              <button
                key={texto}
                type="button"
                aria-pressed={form.anteriores === valor}
                className={`cadastro-taxas__opcao${form.anteriores === valor ? " cadastro-taxas__opcao--ativa" : ""}`}
                onClick={() => mudar({ anteriores: valor })}
              >
                {texto}
              </button>
            ))}
          </div>
          {erros.anteriores && <span className="cadastro-taxas__dica">{erros.anteriores}</span>}
        </div>
      ) : (
        <div className="cadastro-taxas__campo cadastro-taxas__campo--dia">
          <label htmlFor="taxa-desde">Vale a partir de</label>
          <input type="date" min={PRIMEIRO_DIA} max={ultimoDiaDeInicio(hoje)} {...campo("desde")} />
          {erros.desde && <span className="cadastro-taxas__erro">{erros.desde}</span>}
        </div>
      )}
      {consequencia && <p className="cadastro-taxas__consequencia">{consequencia}</p>}
      {dica && <p className="cadastro-taxas__exemplo">{dica}</p>}

      {dados && (
        <p className="cadastro-taxas__exemplo">
          Numa venda de {formatarReais(100)}, a maquininha fica com {formatarReais(dados.taxa)} e você recebe {formatarReais(100 - dados.taxa)} {quandoCai(dados.dias)}.
        </p>
      )}
      {falta && <p className="cadastro-taxas__consequencia">{falta}</p>}
      {erro && <p className="cadastro-taxas__erro" role="alert">{erro}</p>}
      <div className="cadastro-taxas__acoes">
        <button type="button" className="cadastro-taxas__btn" onClick={cancelar} disabled={salvando}>Cancelar</button>
        <button type="submit" className="cadastro-taxas__btn cadastro-taxas__btn--principal" disabled={!podeSalvar || salvando}>
          {salvando ? "Salvando..." : "Salvar taxa"}
        </button>
      </div>
    </form>
  );

  return (
    <section className="cadastro-taxas" aria-label="Taxas das maquininhas">
      <h3 ref={tituloRef} tabIndex={-1} className="cadastro-taxas__titulo"><LuPercent aria-hidden="true" /> Taxas das maquininhas</h3>
      <p className="cadastro-taxas__dica">
        Diga quanto cada forma de pagamento desconta e em quantos dias o dinheiro cai na sua conta. O Financeiro usa isso
        para estimar o lucro já sem as taxas e quanto ainda vai cair. Nada muda na hora de cobrar.
      </p>

      {estado === "carregando" && <p className="cadastro-taxas__dica" role="status">Carregando as taxas...</p>}
      {estado === "sem_acesso" && <p className="cadastro-taxas__dica">Só o gerente e o administrador veem e mudam as taxas.</p>}
      {estado === "ainda_nao" && <p className="cadastro-taxas__dica">{TAXA_AINDA_NAO}</p>}
      {estado === "erro" && semEstabelecimento && (
        <div className="cadastro-taxas__acoes">
          <p className="cadastro-taxas__erro" role="alert">
            O sistema não conseguiu abrir os dados do estabelecimento, então as taxas não carregaram.{" "}
            {online ? "Recarregue para buscar." : "Sem internet agora. Quando ela voltar, recarregue."}
          </p>
          <button type="button" className="cadastro-taxas__btn" onClick={() => window.location.reload()} disabled={!online}>Recarregar</button>
        </div>
      )}
      {estado === "erro" && !semEstabelecimento && (
        <div className="cadastro-taxas__acoes">
          <p className="cadastro-taxas__erro" role="alert">Não deu para ler as taxas. Confira a internet e tente de novo.</p>
          <button type="button" className="cadastro-taxas__btn" onClick={tentarDeNovo}>Tentar de novo</button>
        </div>
      )}

      {estado === "pronto" && (
        <ul className="cadastro-taxas__lista">
          {formas.map((f) => (
            <li key={f.id} className="cadastro-taxas__forma" aria-label={f.label}>
              <div className="cadastro-taxas__linha">
                <div className="cadastro-taxas__textos">
                  <span className="cadastro-taxas__nome">{f.label}</span>
                  {f.id === "dinheiro" ? <span className="cadastro-taxas__dica">Sem taxa, já está no caixa</span> : (
                    <>
                      <span className={f.atual ? "cadastro-taxas__valor" : "cadastro-taxas__dica"}>
                        {f.atual ? fraseTaxa(f.atual) : "Nenhuma taxa cadastrada"}
                      </span>
                      {f.proximas.map((p) => (
                        <span key={p.desde} className="cadastro-taxas__valor">A partir de {rotuloDiaBR(p.desde)}: {fraseTaxa(p)}</span>
                      ))}
                      {f.ultima && (
                        <span className="cadastro-taxas__dica">
                          {f.atual && (f.atual.desde ? `Vale desde ${rotuloDiaBR(f.atual.desde)}. ` : "Vale para todas as vendas. ")}
                          Última mudança: {f.ultima.quem_nome}, em {rotuloDiaBR(diaLocalISO(f.ultima.quando))}.
                        </span>
                      )}
                    </>
                  )}
                </div>
                {f.id !== "dinheiro" && podeMudar && !editando && (
                  <button type="button" className="cadastro-taxas__btn" aria-label={`${f.ultima ? "Mudar" : "Cadastrar"} taxa de ${f.label}`} onClick={() => { setSaiuDe({}); editar(f); }}>
                    {f.ultima ? "Mudar" : "Cadastrar taxa"}
                  </button>
                )}
              </div>
              {form?.metodo === f.id && formulario()}
            </li>
          ))}
        </ul>
      )}
      {aviso && (
        <p className={`cadastro-taxas__aviso${aviso.salvou ? " cadastro-taxas__aviso--salvou" : ""}`} role="status">
          {aviso.salvou ? <LuCircleCheck aria-hidden="true" /> : <LuInfo aria-hidden="true" />} <span>{aviso.texto}</span>
        </p>
      )}
      {estado === "pronto" && (
        <p className="cadastro-taxas__dica">
          Se você já lança a taxa da maquininha como despesa no Financeiro, escolha um jeito só, para ela não sair do lucro duas vezes.
        </p>
      )}
    </section>
  );
}
