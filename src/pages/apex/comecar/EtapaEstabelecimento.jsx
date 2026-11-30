import { useState } from "react";
import { LuCircleCheck } from "react-icons/lu";
import { normalizarSlug } from "@/lib/slugEstabelecimento";
import { validarEstabelecimento, mascararDocumentoDoPagador } from "@/features/cadastro/regras/cadastro";
import { useEnderecoDisponivel } from "@/features/cadastro/hooks/useEnderecoDisponivel";

const ROOT_DOMAIN = (import.meta.env.VITE_ROOT_DOMAIN || "").toLowerCase();

/**
 * Etapa 2: o nome do negócio e o endereço do sistema. O endereço se escreve
 * sozinho a partir do nome (e continua editável), e o campo diz na hora se
 * está livre; ocupado vem com o próximo livre a um clique.
 */
export default function EtapaEstabelecimento({ inicial, erroDoServidor, aoContinuar }) {
  const [estabelecimento, setEstabelecimento] = useState(inicial.estabelecimento ?? "");
  const [endereco, setEndereco] = useState(inicial.endereco ?? "");
  const [enderecoTocado, setEnderecoTocado] = useState(!!inicial.endereco);
  const [documento, setDocumento] = useState(mascararDocumentoDoPagador(inicial.documento ?? ""));
  const [erros, setErros] = useState(() => (erroDoServidor ? { [erroDoServidor.campo === "documento" ? "documento" : "endereco"]: erroDoServidor.mensagem } : {}));

  const enderecoEfetivo = enderecoTocado ? normalizarSlug(endereco) : normalizarSlug(estabelecimento);
  const disponibilidade = useEnderecoDisponivel(enderecoEfetivo);
  const sugestao = disponibilidade.sugestao || erroDoServidor?.sugestao || "";
  const ocupado = disponibilidade.estado === "ocupado";

  const usarSugestao = () => {
    setEndereco(sugestao);
    setEnderecoTocado(true);
    setErros((prev) => ({ ...prev, endereco: undefined }));
  };

  const aoEnviar = (e) => {
    e.preventDefault();
    const dados = { estabelecimento, endereco: enderecoEfetivo, documento };
    const { valido, erros: novos } = validarEstabelecimento(dados);
    if (valido && ocupado) novos.endereco = "Este endereço já está em uso. Escolha outro.";
    setErros(novos);
    if (!valido || ocupado) return;
    aoContinuar({ estabelecimento: estabelecimento.trim(), endereco: enderecoEfetivo, documento: documento.replace(/\D/g, "") });
  };

  const erroEndereco = erros.endereco || (ocupado ? "Este endereço já está em uso." : "");

  return (
    <form className="apex-porta__form" onSubmit={aoEnviar} noValidate>
      <label className="apex-porta__campo">
        <span>Nome do estabelecimento</span>
        <input
          type="text"
          value={estabelecimento}
          onChange={(e) => {
            setEstabelecimento(e.target.value);
            setErros((prev) => ({ ...prev, estabelecimento: undefined, endereco: undefined }));
          }}
          placeholder="Bar do Zé"
          aria-invalid={!!erros.estabelecimento}
          autoComplete="organization"
        />
        {erros.estabelecimento && <span className="apex-porta__erro">{erros.estabelecimento}</span>}
      </label>

      <label className="apex-porta__campo">
        <span>Endereço do seu sistema</span>
        <div className="apex-porta__endereco">
          <input
            type="text"
            value={enderecoEfetivo}
            onChange={(e) => {
              setEndereco(e.target.value);
              setEnderecoTocado(true);
              setErros((prev) => ({ ...prev, endereco: undefined }));
            }}
            placeholder="bardoze"
            aria-invalid={!!erroEndereco}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
          />
          {ROOT_DOMAIN && <span className="apex-porta__sufixo" aria-hidden="true">.{ROOT_DOMAIN}</span>}
        </div>
        {erroEndereco ? (
          <span className="apex-porta__erro" role="alert">
            {erroEndereco}
            {sugestao && (
              <button type="button" className="apex-porta__sugestao" onClick={usarSugestao}>
                Usar {sugestao}
              </button>
            )}
          </span>
        ) : disponibilidade.estado === "livre" ? (
          <span className="comecar-livre">
            <LuCircleCheck aria-hidden="true" /> Endereço livre, é por aqui que sua equipe vai entrar.
          </span>
        ) : (
          <span className="apex-porta__ajuda" aria-live="polite">
            {disponibilidade.estado === "conferindo"
              ? "Conferindo se o endereço está livre…"
              : "Só letras e números, é o endereço por onde sua equipe entra."}
          </span>
        )}
      </label>

      <label className="apex-porta__campo">
        <span>CPF ou CNPJ de quem vai pagar</span>
        <input
          type="text"
          inputMode="numeric"
          value={documento}
          onChange={(e) => {
            setDocumento(mascararDocumentoDoPagador(e.target.value));
            setErros((prev) => ({ ...prev, documento: undefined }));
          }}
          placeholder="000.000.000-00"
          aria-invalid={!!erros.documento}
          autoComplete="off"
        />
        {erros.documento
          ? <span className="apex-porta__erro" role="alert">{erros.documento}</span>
          : <span className="apex-porta__ajuda">Vai na cobrança da mensalidade. Pode ser o seu CPF ou o CNPJ do negócio.</span>}
      </label>

      <button type="submit" className="apex-botao apex-botao--primario apex-porta__enviar">
        Continuar
      </button>
    </form>
  );
}
