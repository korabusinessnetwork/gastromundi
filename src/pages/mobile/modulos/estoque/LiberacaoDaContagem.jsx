import { useState } from "react";
import { LuEye, LuEyeOff, LuKeyRound, LuLock } from "react-icons/lu";
import { PRAZO_DA_LIBERACAO_MINUTOS } from "@/features/estoque/regras/liberacaoEstoque";
import "./LiberacaoDaContagem.css";

/**
 * O passo da senha antes da contagem do estoque no Palm (TD036, terceira
 * parte, rodada 209). A senha de um gerente ou admin é conferida no banco, que
 * registra o dono dela; os botões Cancelar e Liberar ficam no rodapé da tela,
 * no lugar de sempre.
 *
 * `aviso`: por que a senha está sendo pedida de novo (a liberação venceu).
 */
export default function LiberacaoDaContagem({ senha, setSenha, senhaErro, setSenhaErro, aviso, onLiberar }) {
  const [senhaVis, setSenhaVis] = useState(false);

  return (
    <div className="mod-cartao liberacao-contagem">
      <div className="liberacao-contagem__topo">
        <span className="liberacao-contagem__icone"><LuKeyRound aria-hidden="true" /></span>
        <h2 className="liberacao-contagem__titulo">Liberar a contagem</h2>
      </div>
      <p className="liberacao-contagem__ajuda">
        Peça a senha de um gerente ou admin. Fica liberado até você terminar a contagem, sair da tela ou
        passar {PRAZO_DA_LIBERACAO_MINUTOS} minutos sem gravar.
      </p>
      {aviso ? <p className="liberacao-contagem__aviso" role="status">{aviso}</p> : null}

      <label className="liberacao-contagem__rotulo" htmlFor="senha-contagem">
        <LuLock aria-hidden="true" /> Senha do gerente ou admin
      </label>
      <div className="liberacao-contagem__senha-wrap">
        <input
          id="senha-contagem"
          type={senhaVis ? "text" : "password"}
          placeholder="Digite a senha…"
          className={senhaErro ? "liberacao-contagem__input liberacao-contagem__input--erro" : "liberacao-contagem__input"}
          value={senha}
          onChange={(e) => { setSenha(e.target.value); setSenhaErro(""); }}
          onKeyDown={(e) => { if (e.key === "Enter") onLiberar(); }}
          aria-invalid={senhaErro ? true : undefined}
          autoComplete="off"
          autoFocus
        />
        <button
          type="button"
          className="liberacao-contagem__olho"
          onClick={() => setSenhaVis((v) => !v)}
          aria-label={senhaVis ? "Ocultar senha" : "Mostrar senha"}
        >
          {senhaVis ? <LuEyeOff aria-hidden="true" /> : <LuEye aria-hidden="true" />}
        </button>
      </div>
      {senhaErro ? <p className="liberacao-contagem__erro" role="alert">{senhaErro}</p> : null}
    </div>
  );
}
