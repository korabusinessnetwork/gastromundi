import { useCallback, useEffect, useState } from "react";
import { useSessao } from "@/context/AppContext";
import {
  guardarCopiaDaChavePix, lerChavePix, listarTrocasDaChavePix, removerChavePix, salvarChavePix,
} from "@/features/caixa/dados/chavePix";
import {
  CHAVE_PIX_OUTRA_ABA, CHAVE_PIX_SEM_CONFIRMACAO, conferirCadastroPix, formatarChavePix, QUEM_LE_A_CHAVE_PIX, recusaDaChavePix, SEM_LEITURA,
} from "@/features/caixa/regras/chavePix";
import { LIMITE_NOME_PIX, textoDoPix } from "@/features/caixa/regras/codigoPix";
import { logAction } from "@/features/auditoria/dados/logger";
import { nomeExibicaoTenant } from "@/lib/tema";
import { estabelecimentoDoToken } from "@/lib/tokenSessao";
import { lerTokenAuthLocal } from "@/utils/session";

/** Quantas mudanças aparecem de cara, e quantas a mais a cada toque. */
const TROCAS_NA_TELA = 5;
const TROCAS_POR_VEZ = 20;
/** `falha`: null, "leitura" (tentar de novo pode resolver) ou "acesso" (só entrando de novo). */
const SEM_TROCAS = { linhas: [], temMais: false, falha: null };

/**
 * Estado e ações do cadastro da chave Pix em Configurações, Meios de pagamento,
 * no computador e no celular (rodada 230). Quem confere o administrador e
 * registra a troca é o banco; aqui a tela só não oferece o que ele recusaria.
 */
export function useCadastroChavePix() {
  const { currentUser, tenant } = useSessao();
  const tenantId = tenant?.id ?? null;
  const podeMudar = currentUser?.role === "admin";
  const podeVer = QUEM_LE_A_CHAVE_PIX.includes(currentUser?.role);
  const [leitura, setLeitura] = useState({ estado: "carregando", chave: null });
  const [trocas, setTrocas] = useState(SEM_TROCAS);
  const [lendoTrocas, setLendoTrocas] = useState(false);
  const [form, setForm] = useState(null); // null: não está editando
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");

  // O token do navegador é um só para todas as abas, e o banco lê e grava no
  // estabelecimento dele. Se outra aba entrou em outro, nada aqui serve.
  const tokenDeOutroEstabelecimento = useCallback(() => {
    const doToken = estabelecimentoDoToken(lerTokenAuthLocal());
    return Boolean(doToken && tenantId && doToken !== tenantId);
  }, [tenantId]);

  // O login deste navegador não tem o cargo que lê, ou é de outro
  // estabelecimento: tentar de novo dá sempre no mesmo, e o que resolve é sair e
  // entrar de novo. Sem o estabelecimento carregado não dá para afirmar isso.
  const acessoMudou = useCallback(
    (error) => Boolean(tenantId) && (error?.code === SEM_LEITURA || tokenDeOutroEstabelecimento()),
    [tenantId, tokenDeOutroEstabelecimento],
  );

  // Uma página do registro. Pede uma linha a mais, só para saber se há outras.
  const lerTrocas = useCallback(async (quantas, antesDe = null) => {
    const { data, error } = await listarTrocasDaChavePix({ tenantId, limite: quantas + 1, antesDe });
    if (acessoMudou(error)) return { ...SEM_TROCAS, falha: "acesso" };
    if (error) return { ...SEM_TROCAS, falha: "leitura" };
    const linhas = data ?? [];
    return { linhas: linhas.slice(0, quantas), temMais: linhas.length > quantas, falha: null };
  }, [tenantId, acessoMudou]);

  /** Lê a chave e o registro. Devolve se leu, e a chave que está no banco. */
  const carregar = useCallback(async () => {
    if (!podeVer) {
      setLeitura({ estado: "sem_permissao", chave: null });
      return { leu: false, chave: null };
    }
    const [{ data, error }, registro] = await Promise.all([
      lerChavePix(tenantId),
      podeMudar ? lerTrocas(TROCAS_NA_TELA) : SEM_TROCAS,
    ]);
    // A chave de outro estabelecimento (outra aba do navegador entrou nele) não
    // serve: mostrar ou salvar aqui mexeria na chave do outro.
    const semAcesso = acessoMudou(error) || Boolean(data && tenantId && data.tenant_id !== tenantId);
    if (error || semAcesso) {
      setLeitura({ estado: semAcesso ? "acesso_mudou" : "erro", chave: null });
      setTrocas(SEM_TROCAS);
      return { leu: false, chave: null };
    }
    guardarCopiaDaChavePix(data);
    setLeitura({ estado: data ? "cadastrada" : "sem_chave", chave: data });
    setTrocas(registro);
    return { leu: true, chave: data };
  }, [podeMudar, podeVer, tenantId, lerTrocas, acessoMudou]);

  useEffect(() => { carregar(); }, [carregar]);

  const tentarDeNovo = () => {
    setLeitura({ estado: "carregando", chave: null });
    carregar();
  };

  // As mais antigas, a partir da última linha na tela (ou a primeira página, se
  // ela falhou). Se o registro foi relido no meio, a página que chega não serve.
  const verMaisTrocas = async () => {
    setLendoTrocas(true);
    const pagina = trocas.linhas.length > 0
      ? await lerTrocas(TROCAS_POR_VEZ, trocas.linhas.at(-1).id)
      : await lerTrocas(TROCAS_NA_TELA);
    setTrocas((atual) => {
      if (atual !== trocas) return atual;
      return pagina.falha ? { ...atual, falha: pagina.falha } : { ...pagina, linhas: [...atual.linhas, ...pagina.linhas] };
    });
    setLendoTrocas(false);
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
  //
  // Quando a resposta se perde (rede, tempo limite), o banco pode ter gravado, e
  // os caixas já estariam cobrando na chave nova: quem decide é a releitura
  // (`entrou`). Se ela também falha, a tela não afirma chave nenhuma.
  const gravar = async ({ chamada, confirmou, entrou, frase }) => {
    if (salvando || !podeMudar) return;
    if (tokenDeOutroEstabelecimento()) {
      setErro(CHAVE_PIX_OUTRA_ABA);
      return;
    }
    setSalvando(true);
    setErro("");
    setAviso("");
    try {
      const { data, error } = await chamada().catch((falha) => ({ data: null, error: falha }));
      const recusa = recusaDaChavePix(error) ?? (confirmou(data) ? null : CHAVE_PIX_SEM_CONFIRMACAO);
      if (recusa && recusa !== CHAVE_PIX_SEM_CONFIRMACAO) {
        setErro(recusa);
        return;
      }
      const noBanco = await carregar();
      if (recusa && !(noBanco.leu && entrou(noBanco.chave))) {
        setErro(recusa);
        return;
      }
      // Sem a chave no registro geral, que o gerente também lê; a chave de antes
      // e a de depois ficam em chave_pix_trocas, gravadas pelo banco.
      logAction(currentUser?.username, "config:chave_pix", { msg: frase, name: currentUser?.name, role: currentUser?.role });
      setForm(null);
      setAviso(frase);
    } finally {
      setSalvando(false);
    }
  };
  const salvar = () => (dados
    ? gravar({
      chamada: async () => salvarChavePix(dados),
      confirmou: (r) => r?.chave === dados.chave,
      entrou: (chave) => Object.keys(dados).every((campo) => chave?.[campo] === dados[campo]),
      frase: "Chave Pix salva.",
    })
    : undefined);
  const remover = () => gravar({
    chamada: async () => removerChavePix(),
    confirmou: (r) => typeof r?.removida === "boolean",
    entrou: (chave) => chave === null,
    frase: "Chave Pix removida.",
  });

  return {
    ...leitura, trocas, lendoTrocas, podeMudar, form, dados, erros, salvando, erro, aviso,
    editar, cancelar, mudar, salvar, remover, tentarDeNovo, verMaisTrocas,
  };
}
