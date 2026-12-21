// Certificado digital A1 e senha do CSC do estabelecimento.
//
// A tela só lê a FICHA pública (titular, CNPJ, validade). O arquivo, a senha e
// o CSC vão para a Edge Function `certificado-fiscal`, que confere o CNPJ e
// guarda no cofre; eles nunca voltam para o navegador. Não lança: falha vira
// resultado `{ ok: false, erro }`.

import { supabase } from "@/lib/supabase";

const EDGE_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/certificado-fiscal`;

/** Ficha do certificado do estabelecimento, ou `data: null` se não houver. */
export function lerFichaCertificado() {
  return supabase
    .from("tenant_certificado_fiscal")
    .select("titular, cnpj, valido_de, valido_ate, tem_csc, atualizado_em")
    .maybeSingle();
}

async function chamar(corpo) {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
    const res = await fetch(EDGE_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${session.access_token}`,
        "apikey": import.meta.env.VITE_SUPABASE_ANON_KEY,
      },
      body: JSON.stringify(corpo),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, erro: json?.error ?? "Não deu para falar com o servidor. Tente de novo.", motivo: json?.motivo ?? null };
    return { ok: true, ...json };
  } catch {
    return { ok: false, erro: "Sem conexão com o servidor. Confira a internet e tente de novo." };
  }
}

/** Lê o arquivo escolhido e devolve o conteúdo em base64. */
export function arquivoParaBase64(arquivo) {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => {
      const bytes = new Uint8Array(leitor.result);
      let binario = "";
      for (let i = 0; i < bytes.length; i++) binario += String.fromCharCode(bytes[i]);
      resolve(btoa(binario));
    };
    leitor.onerror = () => reject(new Error("Não deu para ler o arquivo."));
    leitor.readAsArrayBuffer(arquivo);
  });
}

export function enviarCertificado(pfxBase64, senha) {
  return chamar({ acao: "salvar", pfxBase64, senha });
}

export function enviarCsc(csc) {
  return chamar({ acao: "salvar_csc", csc });
}

export function removerCertificado() {
  return chamar({ acao: "remover" });
}

/**
 * Testa a conexão com a Sefaz com o certificado guardado (consulta de status
 * do serviço, sem emitir nota). Só o dono. O resultado vem pronto para a
 * tela: `{ ok:true, conectou, tom, mensagem }` ou `{ ok:false, erro }`.
 */
export function testarConexaoSefaz() {
  return chamar({ acao: "testar_conexao" });
}
