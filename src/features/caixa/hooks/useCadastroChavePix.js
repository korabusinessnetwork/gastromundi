import { useCallback, useEffect, useState } from "react";
import { useSessao } from "@/context/AppContext";
import {
  guardarCopiaDaChavePix, lerChavePix, listarTrocasDaChavePix, removerChavePix, salvarChavePix,
} from "@/features/caixa/dados/chavePix";
import {
  CHAVE_PIX_NAO_SALVA, CHAVE_PIX_OUTRA_ABA, CHAVE_PIX_SEM_CONFIRMACAO, conferirCadastroPix, formatarChavePix, recusaDaChavePix,
} from "@/features/caixa/regras/chavePix";
import { LIMITE_NOME_PIX, textoDoPix } from "@/features/caixa/regras/codigoPix";
import { logAction } from "@/features/auditoria/dados/logger";
import { nomeExibicaoTenant } from "@/lib/tema";
import { estabelecimentoDoToken } from "@/lib/tokenSessao";
import { lerTokenAuthLocal } from "@/utils/session";

/**
 * Estado e ações do cadastro da chave Pix em Configurações, Meios de pagamento,
 * no computador e no celular (rodada 230). Quem confere o administrador e
 * registra a troca é o banco; aqui a tela só não oferece o que ele recusaria.
 */
export function useCadastroChavePix() {
  const { currentUser, tenant } = useSessao();
  const tenantId = tenant?.id ?? null;
  const podeMudar = currentUser?.role === "admin";
  const [leitura, setLeitura] = useState({ estado: "carregando", chave: null, trocas: [] });
  const [form, setForm] = useState(null); // null: não está editando
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");

  const carregar = useCallback(async () => {
    const [{ data, error }, trocas] = await Promise.all([
      lerChavePix(),
      podeMudar ? listarTrocasDaChavePix() : null,
    ]);
    // A chave de outro estabelecimento (outra aba do navegador entrou nele) não
    // serve: mostrar ou salvar aqui mexeria na chave do outro.
    if (error || (data && tenantId && data.tenant_id !== tenantId)) {
      setLeitura({ estado: "erro", chave: null, trocas: [] });
      return;
    }
    guardarCopiaDaChavePix(data);
    setLeitura({ estado: data ? "cadastrada" : "sem_chave", chave: data, trocas: trocas?.data ?? [] });
  }, [podeMudar, tenantId]);

  useEffect(() => { carregar(); }, [carregar]);

  const tentarDeNovo = () => {
    setLeitura({ estado: "carregando", chave: null, trocas: [] });
    carregar();
  };

  const editar = () => {
    const { chave } = leitura;
    setErro("");
    setAviso("");
    setForm(chave
      ? { tipo: chave.tipo, chave: formatarChavePix(chave.tipo, chave.chave), nome: chave.nome, cidade: chave.cidade }
      : { tipo: "aleatoria", chave: "", nome: textoDoPix(nomeExibicaoTenant(tenant?.tema, tenant?.nome ?? ""), LIMITE_NOME_PIX), cidade: "" });
  };
  const cancelar = () => {
    setForm(null);
    setErro("");
  };
  const mudar = (parte) => {
    setErro("");
    // A chave de um tipo nunca serve no outro.
    setForm((f) => ({ ...f, ...("tipo" in parte && parte.tipo !== f.tipo ? { chave: "" } : {}), ...parte }));
  };

  const { dados, erros } = form ? conferirCadastroPix(form) : { dados: null, erros: {} };

  // Grava, e só diz que deu certo quando o banco confirma. Depois relê: a tela
  // mostra a chave que ficou no banco, e não a que foi digitada.
  const gravar = async (chamada, confirmou, frase) => {
    if (salvando || !podeMudar) return;
    // O token do navegador é um só para todas as abas, e o banco grava no
    // estabelecimento dele. Se outra aba entrou em outro, a chave iria para lá.
    const doToken = estabelecimentoDoToken(lerTokenAuthLocal());
    if (doToken && tenantId && doToken !== tenantId) {
      setErro(CHAVE_PIX_OUTRA_ABA);
      return;
    }
    setSalvando(true);
    setErro("");
    setAviso("");
    try {
      const { data, error } = await chamada();
      const recusa = recusaDaChavePix(error) ?? (confirmou(data) ? null : CHAVE_PIX_SEM_CONFIRMACAO);
      if (recusa) {
        setErro(recusa);
        return;
      }
      // Sem a chave no registro geral, que o gerente também lê; a chave de antes
      // e a de depois ficam em chave_pix_trocas, gravadas pelo banco.
      logAction(currentUser?.username, "config:chave_pix", { msg: frase, name: currentUser?.name, role: currentUser?.role });
      await carregar();
      setForm(null);
      setAviso(frase);
    } catch {
      setErro(CHAVE_PIX_NAO_SALVA);
    } finally {
      setSalvando(false);
    }
  };
  const salvar = () => (dados
    ? gravar(() => salvarChavePix(dados), (r) => r?.chave === dados.chave, "Chave Pix salva.")
    : undefined);
  const remover = () => gravar(removerChavePix, (r) => typeof r?.removida === "boolean", "Chave Pix removida.");

  return {
    ...leitura, podeMudar, form, dados, erros, salvando, erro, aviso,
    editar, cancelar, mudar, salvar, remover, tentarDeNovo,
  };
}
