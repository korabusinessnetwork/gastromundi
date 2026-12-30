import { useState } from "react";
import { LuEye, LuEyeOff, LuLock } from "react-icons/lu";
import "./SenhaDaGerencia.css";

/**
 * O campo da senha do administrador ou do gerente, no celular do garçom: excluir item e transferir itens
 * (rodada 342) pedem a mesma coisa, com as mesmas palavras. Quem confere é o banco. A recusa da senha
 * aparece aqui embaixo, e não no aviso geral da janela.
 */
export default function SenhaDaGerencia({ id, senha, onSenha, erro }) {
  const [mostrando, setMostrando] = useState(false);
  return (
    <div className="senha-da-gerencia">
      <label className="senha-da-gerencia__rotulo" htmlFor={id}>
        <LuLock aria-hidden="true" /> Senha do administrador / gerente
      </label>
      <div className="senha-da-gerencia__campo">
        <input
          id={id}
          type={mostrando ? "text" : "password"}
          placeholder="Digite a senha…"
          className={erro ? "senha-da-gerencia__input senha-da-gerencia__input--erro" : "senha-da-gerencia__input"}
          value={senha}
          onChange={(e) => onSenha(e.target.value)}
          aria-invalid={erro ? true : undefined}
          autoComplete="off"
        />
        <button
          type="button"
          className="senha-da-gerencia__olho"
          onClick={() => setMostrando((v) => !v)}
          aria-label={mostrando ? "Ocultar senha" : "Mostrar senha"}
        >
          {mostrando ? <LuEyeOff aria-hidden="true" /> : <LuEye aria-hidden="true" />}
        </button>
      </div>
      {erro ? <p className="senha-da-gerencia__erro" role="alert">{erro}</p> : null}
    </div>
  );
}
