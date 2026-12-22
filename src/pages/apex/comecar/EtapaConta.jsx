import { useState } from "react";
import { validarConta, MIN_SENHA } from "@/features/cadastro/regras/cadastro";

/**
 * Etapa 1: nome, e-mail e senha. A senha que a pessoa cria aqui é a mesma
 * com que ela vai entrar no sistema dela depois; por isso a regra aparece
 * embaixo do campo antes de qualquer erro.
 */
export default function EtapaConta({ enviando, erroGeral, confirmarEmail, aoCriarConta, aoJaConfirmei, aoQuererEntrar }) {
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [verSenha, setVerSenha] = useState(false);
  const [erros, setErros] = useState({});
  const [erroEnvio, setErroEnvio] = useState("");

  if (confirmarEmail) {
    return (
      <div className="apex-porta__form">
        <p className="apex-porta__sucesso-texto">
          Mandamos um link para <strong>{confirmarEmail.email}</strong>. Abra o seu
          e-mail e toque no link: ele traz você de volta aqui para entrar e
          continuar de onde parou. Se confirmou neste aparelho, pode tocar abaixo.
        </p>
        {erroGeral && <span className="apex-porta__erro-envio" role="alert">{erroGeral}</span>}
        <button
          type="button"
          className="apex-botao apex-botao--primario apex-porta__enviar"
          onClick={aoJaConfirmei}
          disabled={enviando}
          aria-busy={enviando}
        >
          {enviando ? "Conferindo…" : "Já confirmei, continuar"}
        </button>
      </div>
    );
  }

  const limpar = (campo) => setErros((prev) => (prev[campo] ? { ...prev, [campo]: undefined } : prev));

  const aoEnviar = async (e) => {
    e.preventDefault();
    if (enviando) return;
    const dados = { nome, email, senha };
    const { valido, erros: novos } = validarConta(dados);
    setErros(novos);
    setErroEnvio("");
    if (!valido) return;
    const resposta = await aoCriarConta(dados);
    if (resposta?.ok || !resposta?.erro) return;
    if (resposta.campo) setErros((prev) => ({ ...prev, [resposta.campo]: resposta.erro }));
    else setErroEnvio(resposta.erro);
  };

  return (
    <form className="apex-porta__form" onSubmit={aoEnviar} noValidate>
      <label className="apex-porta__campo">
        <span>Seu nome</span>
        <input
          type="text"
          value={nome}
          onChange={(e) => { setNome(e.target.value); limpar("nome"); }}
          placeholder="Seu nome completo"
          aria-invalid={!!erros.nome}
          autoComplete="name"
          disabled={enviando}
        />
        {erros.nome && <span className="apex-porta__erro">{erros.nome}</span>}
      </label>

      <label className="apex-porta__campo">
        <span>E-mail</span>
        <input
          type="email"
          value={email}
          onChange={(e) => { setEmail(e.target.value); limpar("email"); }}
          placeholder="voce@seunegocio.com.br"
          aria-invalid={!!erros.email}
          autoComplete="email"
          autoCapitalize="none"
          disabled={enviando}
        />
        {erros.email && <span className="apex-porta__erro">{erros.email}</span>}
      </label>

      <label className="apex-porta__campo">
        <span>Crie uma senha</span>
        <div className="comecar-senha">
          <input
            type={verSenha ? "text" : "password"}
            value={senha}
            onChange={(e) => { setSenha(e.target.value); limpar("senha"); }}
            placeholder={`Pelo menos ${MIN_SENHA} caracteres`}
            aria-invalid={!!erros.senha}
            autoComplete="new-password"
            disabled={enviando}
          />
          <button
            type="button"
            className="comecar-senha__ver"
            onClick={() => setVerSenha((v) => !v)}
            aria-pressed={verSenha}
          >
            {verSenha ? "Esconder" : "Mostrar"}
          </button>
        </div>
        {erros.senha ? (
          <span className="apex-porta__erro">{erros.senha}</span>
        ) : (
          <span className="apex-porta__ajuda">
            Letras e números, pelo menos {MIN_SENHA}. É com ela que você vai entrar no seu sistema.
          </span>
        )}
      </label>

      {(erroEnvio || erroGeral) && (
        <span className="apex-porta__erro-envio" role="alert">{erroEnvio || erroGeral}</span>
      )}

      <button
        type="submit"
        className="apex-botao apex-botao--primario apex-porta__enviar"
        disabled={enviando}
        aria-busy={enviando}
      >
        {enviando ? "Criando sua conta…" : "Criar conta e continuar"}
      </button>
      <span className="apex-porta__aviso">
        Ao criar a conta, você aceita os{" "}
        <a href="/termos" target="_blank" rel="noopener noreferrer">Termos de uso</a> e a{" "}
        <a href="/privacidade" target="_blank" rel="noopener noreferrer">Política de privacidade</a>.
      </span>
      {aoQuererEntrar && (
        <button type="button" className="comecar-voltar" onClick={aoQuererEntrar} disabled={enviando}>
          Já criei minha conta, entrar
        </button>
      )}
    </form>
  );
}
