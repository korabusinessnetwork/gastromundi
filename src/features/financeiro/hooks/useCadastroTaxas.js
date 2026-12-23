import { useState } from "react";
import { useConfig, useOffline, useSessao } from "@/context/AppContext";
import { ehGerencia } from "@/constants/roles";
import { logAction } from "@/features/auditoria/dados/logger";
import { salvarTaxa } from "@/features/financeiro/dados/taxas";
import {
  avisoSemMudanca, conferirTaxa, consequenciaDoInicio, dicaDoDia, efeitoDeSalvar, formatarTaxa, inicioNaAtividade, oQueFalta,
  quandoCai, recusaDaTaxa, situacaoDaForma, sugestaoDeDias,
} from "@/features/financeiro/regras/cadastroTaxa";
import { faixasPorForma, formasParaTaxa } from "@/features/financeiro/regras/taxas";
import { hojeLocalISO } from "@/utils/datas";
import { useTaxasPagamento } from "./useTaxasPagamento";

/**
 * Estado e ações do cadastro das taxas em Configurações, Meios de Pagamento, no
 * computador e no celular (rodada 250). Quem confere o gerente ou administrador e
 * guarda quem mudou é o banco; aqui a tela só não oferece o que ele recusaria.
 */
export function useCadastroTaxas() {
  const { currentUser } = useSessao();
  const { aindaComQuemPediu, redeOnline } = useOffline();
  const { meiosPagamento, metodosCustom } = useConfig();
  const { estado, linhas, estabelecimento, semEstabelecimento, carregar, tentarDeNovo } = useTaxasPagamento();
  const [aberto, setForm] = useState(null); // null: não está editando
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState(null); // { texto, salvou }

  const hoje = hojeLocalISO();
  const faixas = faixasPorForma(linhas);
  const formas = formasParaTaxa({ meiosPagamento, metodosCustom }).map((f) => ({
    ...f,
    ...situacaoDaForma(faixas[f.id], hoje),
    // As linhas vêm da mais nova para a mais antiga.
    ultima: linhas.find((l) => l.metodo === f.id) ?? null,
  }));

  // A forma pode ser excluída, no mesmo cartão de cima, com o formulário dela aberto.
  const form = formas.some((f) => f.id === aberto?.metodo) ? aberto : null;
  const faixasDoForm = faixas[form?.metodo] ?? [];
  const { dados, erros } = form ? conferirTaxa(form, hoje) : { dados: null, erros: {} };
  const escolha = form && !erros.desde ? { faixas: faixasDoForm, hoje, desde: form.desde, anteriores: form.anteriores, dados } : null;
  // Salvar o que já vale não mudaria nada: a tela diz isso antes, em vez de depois.
  const podeSalvar = Boolean(dados) && efeitoDeSalvar(escolha) !== "igual";

  const editar = ({ id, label, atual, proximas }) => {
    const base = atual ?? proximas[0];
    setErro("");
    setAviso(null);
    setForm({
      metodo: id,
      label,
      taxa: base ? formatarTaxa(base.taxa).replace("%", "") : "",
      dias: base ? String(base.dias) : sugestaoDeDias(id),
      desde: hoje,
      // Só a primeira taxa pergunta pelas vendas anteriores; null é sem resposta.
      anteriores: base ? false : null,
    });
  };
  const cancelar = () => {
    setForm(null);
    setErro("");
  };
  const mudar = (parte) => {
    setErro("");
    setForm((f) => ({ ...f, ...parte }));
  };

  // Só diz que salvou quando o banco confirma que mudou, e relê: a tela mostra o que
  // ficou lá.
  const salvar = async () => {
    if (!podeSalvar || salvando) return;
    setSalvando(true);
    setErro("");
    const { data, error } = await (async () => salvarTaxa({ estabelecimento, metodo: form.metodo, ...dados }))().catch((falha) => ({ error: falha }));
    const recusa = recusaDaTaxa(error);
    if (recusa) setErro(recusa);
    else {
      const mudou = data?.mudou !== false;
      if (mudou && aindaComQuemPediu()) {
        logAction(currentUser?.username, "config:taxa_pagamento", {
          msg: `Taxa de ${form.label}: ${formatarTaxa(dados.taxa)}, cai ${quandoCai(dados.dias)}, ${inicioNaAtividade({ ...escolha, valeDesde: data?.vale_desde })}`,
          name: currentUser?.name, role: currentUser?.role,
        });
      }
      await carregar();
      setForm(null);
      setAviso({
        salvou: mudou,
        texto: mudou ? `Taxa de ${form.label} salva.` : avisoSemMudanca({ ...dados, label: form.label, valeDesde: data.vale_desde, hoje }),
      });
    }
    setSalvando(false);
  };

  return {
    estado, semEstabelecimento, online: redeOnline !== false,
    formas, podeMudar: ehGerencia(currentUser), primeira: faixasDoForm.length === 0, form, dados, erros, podeSalvar,
    consequencia: escolha ? consequenciaDoInicio(escolha) : "",
    dica: escolha ? dicaDoDia(escolha) : "",
    falta: form ? oQueFalta(form, erros) : "",
    hoje, salvando, erro, aviso, editar, cancelar, mudar, salvar, tentarDeNovo,
  };
}
