import { useEffect, useState } from "react";
import { normalizarSlug } from "@/lib/slugEstabelecimento";
import { validarEndereco } from "../regras/cadastro";
import { verificarEndereco } from "../dados/cadastro";

/** Espera a pessoa parar de digitar antes de perguntar ao servidor. */
const ESPERA_MS = 400;

/**
 * Confere, enquanto a pessoa digita, se o endereço do sistema está livre.
 *
 * @param {string} endereco o que está no campo
 * @returns {{ estado: "vazio"|"invalido"|"conferindo"|"livre"|"ocupado"|"desconhecido", sugestao: string|null }}
 *   `desconhecido` quando o servidor não respondeu: a tela não trava por isso,
 *   o servidor confere de novo na hora de pagar.
 */
export function useEnderecoDisponivel(endereco) {
  const slug = normalizarSlug(endereco);
  const invalido = !slug ? false : validarEndereco(slug) !== null;
  const [resultado, setResultado] = useState({ slug: "", estado: "vazio", sugestao: null });

  useEffect(() => {
    if (!slug || invalido) return undefined;
    let vivo = true;
    const espera = setTimeout(async () => {
      const resposta = await verificarEndereco(slug);
      if (!vivo) return;
      if (!resposta.ok) setResultado({ slug, estado: "desconhecido", sugestao: null });
      else setResultado({ slug, estado: resposta.disponivel ? "livre" : "ocupado", sugestao: resposta.sugestao });
    }, ESPERA_MS);
    return () => { vivo = false; clearTimeout(espera); };
  }, [slug, invalido]);

  if (!slug) return { estado: "vazio", sugestao: null };
  if (invalido) return { estado: "invalido", sugestao: null };
  // Resultado de outro endereço (a pessoa continuou digitando) ainda não vale.
  if (resultado.slug !== slug) return { estado: "conferindo", sugestao: null };
  return { estado: resultado.estado, sugestao: resultado.sugestao };
}
