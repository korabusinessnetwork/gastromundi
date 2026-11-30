import { LuCircleCheck } from "react-icons/lu";
import { urlDeAcessoDoTenant } from "@/lib/tenantSlug";

const ROOT_DOMAIN = (import.meta.env.VITE_ROOT_DOMAIN || "").toLowerCase();

/**
 * Etapa 5: o sistema existe. A tela entrega as três coisas que a pessoa
 * precisa para entrar, sem nada para adivinhar: o endereço, o usuário e de
 * onde vem a senha (a que ela acabou de criar).
 */
export default function EtapaPronto({ pronto, estabelecimento }) {
  const enderecoVisivel = ROOT_DOMAIN ? `${pronto.endereco}.${ROOT_DOMAIN}` : pronto.endereco;
  const base = urlDeAcessoDoTenant(pronto.endereco);
  const linkDeEntrada = base ? `${base.replace(/\/$/, "")}/login` : null;

  return (
    <div className="apex-porta__sucesso">
      <div className="apex-porta__sucesso-icone" aria-hidden="true"><LuCircleCheck /></div>
      <p className="apex-porta__sucesso-texto">
        O sistema do <strong>{estabelecimento}</strong> está no ar.
      </p>
      <dl className="comecar-resumo">
        <div><dt>Endereço</dt><dd>{enderecoVisivel}</dd></div>
        <div><dt>Seu usuário</dt><dd>{pronto.usuario}</dd></div>
        <div><dt>Sua senha</dt><dd>a que você criou agora</dd></div>
      </dl>
      {linkDeEntrada && (
        <a href={linkDeEntrada} className="apex-botao apex-botao--primario apex-porta__enviar">
          Entrar no meu sistema
        </a>
      )}
      <span className="apex-porta__aviso">
        Guarde o endereço, é por ele que você e sua equipe entram todos os dias.
      </span>
    </div>
  );
}
