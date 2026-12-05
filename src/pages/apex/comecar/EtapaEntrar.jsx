import { useState } from "react";

/**
 * Etapa 1, para quem já criou a conta: entrar com e-mail e senha e seguir de
 * onde parou. Aparece sozinha quando a pessoa chega pelo link de confirmação
 * do e-mail, e também pelo "Já criei minha conta, entrar".
 */
export default function EtapaEntrar({ confirmado, enviando, erroGeral, aoEntrar, aoCriarConta }) {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [verSenha, setVerSenha] = useState(false);
  const podeEnviar = email.trim().length > 3 && senha.length > 0 && !enviando;

  const aoEnviar = (e) => {
    e.preventDefault();
    if (podeEnviar) aoEntrar({ email: email.trim(), senha });
  };

  return (
    <form className="apex-porta__form" onSubmit={aoEnviar} noValidate>
      {confirmado && (
        <p className="apex-porta__sucesso-texto" role="status">
          E-mail confirmado. Entre com o e-mail e a senha que você criou para continuar de onde parou.
        </p>
      )}
      <label className="apex-porta__campo">
        <span>E-mail</span>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="voce@seunegocio.com.br" />
      </label>
      <label className="apex-porta__campo">
        <span>Senha</span>
        <div className="comecar-senha">
          <input
            type={verSenha ? "text" : "password"}
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            autoComplete="current-password"
          />
          <button type="button" className="comecar-senha__ver" onClick={() => setVerSenha((v) => !v)} aria-pressed={verSenha}>
            {verSenha ? "Esconder" : "Mostrar"}
          </button>
        </div>
      </label>
      {erroGeral && <span className="apex-porta__erro-envio" role="alert">{erroGeral}</span>}
      <button type="submit" className="apex-botao apex-botao--primario apex-porta__enviar" disabled={!podeEnviar} aria-busy={enviando}>
        {enviando ? "Entrando…" : "Entrar e continuar"}
      </button>
      <button type="button" className="comecar-voltar" onClick={aoCriarConta} disabled={enviando}>
        Ainda não tenho conta, criar
      </button>
    </form>
  );
}
