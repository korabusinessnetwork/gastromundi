import { useState } from "react";
import { useSalvarSecao } from "@/features/impressao/hooks/useSalvarSecao";
import { LuCircleCheck, LuPlus } from "react-icons/lu";
import CardPonto from "./CardPonto";
import NaoSalvou from "./NaoSalvou";

export default function SecaoPontos({ pontos, onAdicionar, onAtualizar, onMarcarPadrao, onExcluir, onSalvar, onCarregarDeNovo }) {
  const { salvando, aviso, salvar } = useSalvarSecao(onSalvar);
  // Confirmação de exclusão (ação destrutiva, Princípio nº1): guarda o id
  // do ponto que está pedindo confirmação, não um booleano solto.
  const [confirmandoId, setConfirmandoId] = useState(null);

  return (
    <section className="pontos-impressao__secao">
      <h3 className="pontos-impressao__titulo-secao">Pontos de impressão</h3>
      <p className="pontos-impressao__intro">
        Cada ponto é uma impressora ligada a um setor da produção, cozinha, bar, chapa.
        Dê um nome e escolha a impressora dele; na seção abaixo você diz o que sai em cada um.
      </p>

      {/* Enquanto salva, os campos esperam: depois eles mostram o que ficou no banco. */}
      <fieldset disabled={salvando} className="pontos-impressao__campos">
        <div className="pontos-impressao__lista-cards">
          {pontos.map((ponto) => (
            <CardPonto
              key={ponto.id}
              ponto={ponto}
              somenteUm={pontos.length <= 1}
              confirmando={confirmandoId === ponto.id}
              onAtualizar={(patch) => onAtualizar(ponto.id, patch)}
              onMarcarPadrao={() => onMarcarPadrao(ponto.id)}
              onPedirExclusao={() => setConfirmandoId(ponto.id)}
              onCancelarExclusao={() => setConfirmandoId(null)}
              onConfirmarExclusao={() => {
                onExcluir(ponto.id);
                setConfirmandoId(null);
              }}
            />
          ))}
        </div>

        <button type="button" onClick={onAdicionar} className="pontos-impressao__btn-adicionar">
          <LuPlus size={16} /> Adicionar ponto de impressão
        </button>
      </fieldset>

      <div className="pontos-impressao__acoes">
        <button type="button" onClick={salvar} disabled={salvando} className="pontos-impressao__btn-salvar">
          {salvando ? "Salvando…" : "Salvar"}
        </button>
        {aviso === "salvo" && (
          <span className="pontos-impressao__status pontos-impressao__status--sucesso"><LuCircleCheck size={13} /> Salvo</span>
        )}
        <NaoSalvou aviso={aviso} onCarregarDeNovo={onCarregarDeNovo} />
      </div>
    </section>
  );
}
