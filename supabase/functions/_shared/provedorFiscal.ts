/**
 * Emissor de notas por PROVEDOR (rodada 240), por adaptador.
 *
 * As funções de nota (emitir, cancelar, inutilizar e reenviar) e a função
 * provedor-fiscal só conversam com a interface `ProvedorFiscal`. O caminho
 * direto da Sefaz continua existindo e é o padrão: o provedor só entra quando
 * `tenant_fiscal_config.provedor` diz 'brasilnfe' (quem escolhe é o
 * super-admin da plataforma, pela fiscal_definir_provedor).
 *
 * PROVEDOR: Brasil NFe (www.brasilnfe.com.br). A Kora tem UMA conta no
 * provedor; o UserToken dela é segredo das funções. Cada estabelecimento é
 * cadastrado na conta pela API (AdicionarEmpresa) e recebe um Token de
 * empresa próprio, guardado no Vault (fiscal_gravar_provedor_empresa) e lido
 * só pelo servidor (fiscal_ler_token_provedor). Liga com:
 *
 *     BRASILNFE_USER_TOKEN=<UserToken da conta da Kora>   (segredo das funções)
 *     BRASILNFE_URL=<base da API>                          (opcional; padrão oficial)
 *     BRASILNFE_TIMEOUT_MS=<milissegundos>                 (opcional; padrão 40000)
 *
 * Contrato da API (SDK oficial, npm brasilnfe 3.7.0): toda chamada é POST
 * {base}{Metodo} com JSON; header Token (empresa) e UserToken (conta, só para
 * cadastrar empresa). Rejeição da Sefaz NÃO vira erro HTTP: vem no corpo, com
 * ReturnNF.Ok falso; quem lê é brasilNfe.js (lerRetornoEmissao).
 *
 * SEGREDO: o UserToken e o Token de empresa nunca entram em log, em mensagem
 * de erro nem no que o app recebe. As mensagens de erro saem do campo de erro
 * do provedor (Error, Avisos, erros[].descricao), passam por `mensagemSegura`
 * (troca cada token por *** e corta em 300) e nunca carregam o corpo cru.
 *
 * Sem global de Deno e sem import por URL, para o Vitest carregar este
 * arquivo direto (src/features/fiscal/regras/provedores/provedorFiscal.test.js),
 * como o _shared/pagamento.ts.
 */

import {
  PROVEDOR_BRASILNFE,
  escolherEmpresaDaConta,
  extrairUrlQrCode,
  lerConsultaNota,
  lerRetornoEmissao,
} from "../../../src/features/fiscal/regras/provedores/brasilNfe.js";
import { montarQrCodeNfce } from "../../../src/features/fiscal/regras/nfceQrCode.js";

export const URL_PADRAO_BRASILNFE = "https://api.brasilnfe.com.br/services/";
const TIMEOUT_PADRAO_MS = 40_000;
const STATUS_PASSAGEIROS = new Set([408, 425, 429]);

export type BuscarFn = (url: string, init?: RequestInit) => Promise<Response>;

export interface LeitorAmbiente {
  get(nome: string): string | undefined | null;
}

// Modelos do SDK (só o que este sistema usa; nomes exatamente como lá).
export type EmpresaEnvio = Record<string, unknown>;
export interface CertificadoEnvio { Base64CertificateFile: string; Senha: string }
export type NotaFiscalEnvio = Record<string, unknown>;
export type NotaFiscalRetorno = Record<string, unknown>;
export interface ConsultarNotaFiscalEnvio {
  Chave?: string;
  IdentificadorInterno?: string;
  TipoAmbiente?: number;
  ModeloDocumento?: number;
  RetornarArquivos?: boolean;
}
export type ConsultarNotaFiscalRetorno = Record<string, unknown>;
export type CancelarNotaFiscalEnvio = Record<string, unknown>;
export type InutilizarNumeracaoEnvio = Record<string, unknown>;
export type EventoNotaFiscalRetorno = Record<string, unknown>;

/**
 * Falha ao falar com o provedor. `tipo`:
 *   transmissao: não deu para saber o que aconteceu (rede, tempo, 5xx, 408,
 *                425, 429, corpo ilegível). Na emissão, a nota fica pendente e
 *                a consulta decide.
 *   acesso:      o provedor recusou a credencial (401/403), ou ela falta.
 *   recusa:      o provedor recusou o pedido (4xx, ou status falso no corpo).
 * A mensagem é legível e nunca leva token nem corpo cru.
 */
export class ErroProvedorFiscal extends Error {
  tipo: "transmissao" | "acesso" | "recusa";
  status: number | null;
  /** Ajuste 3: o 401/403 veio da conta da Kora (UserToken), não do estabelecimento. */
  daContaDaKora: boolean;
  constructor(tipo: "transmissao" | "acesso" | "recusa", mensagem: string, status: number | null = null, daContaDaKora = false) {
    super(mensagem);
    this.name = "ErroProvedorFiscal";
    this.tipo = tipo;
    this.status = status;
    this.daContaDaKora = daContaDaKora;
  }
}

/** Ajuste 3 da revisão: as frases que vão para a tela, sem código HTTP. */
export const MENSAGEM_CONTA_DA_KORA = "A conta da Kora no emissor de notas não foi aceita. Fale com o suporte da Kora.";
const MENSAGEM_ACESSO_DA_EMPRESA = "O emissor de notas não aceitou o acesso deste estabelecimento.";
const MENSAGEM_FORA_DO_AR = "O emissor de notas está com problema agora.";
const MENSAGEM_ESPERAR = "O emissor de notas pediu para esperar um pouco.";
const MENSAGEM_RECUSA_SEM_TEXTO = "O emissor de notas recusou o pedido.";

/**
 * Ajuste 3 da revisão (S-1): os segredos que vão no corpo de uma chamada
 * (o CSC do EmpresaEnvio), para a mensagem de erro sair sem eles.
 */
export function segredosDaEmpresa(empresa: EmpresaEnvio | null | undefined): string[] {
  const nfce = ((empresa as Record<string, unknown> | null)?.Configuracao as Record<string, unknown> | undefined)?.NFCe as
    | Record<string, unknown>
    | undefined;
  return [nfce?.CSCProducao, nfce?.CSCHomologacao].map((v) => String(v ?? "")).filter((v) => v !== "");
}

export interface ProvedorFiscal {
  nome: string;
  /** A conta da Kora (UserToken) está configurada: dá para cadastrar empresa. */
  temContaDaKora: boolean;
  /** AdicionarEmpresa: cadastra o estabelecimento na conta da Kora. O token volta só para ir ao cofre. */
  cadastrarEmpresa(empresa: EmpresaEnvio): Promise<{ token: string; avisos: string[] }>;
  /**
   * BuscarTodasEmpresas (UserToken da conta): as empresas da conta da Kora,
   * EmpresaEnvio[] do SDK, com o Token de cada uma. Só para recuperar o token
   * do próprio estabelecimento (escolherEmpresaDaConta); nunca sai daqui.
   */
  buscarEmpresasDaConta(): Promise<EmpresaEnvio[]>;
  /** EditarEmpresa: atualiza o cadastro (CSC, endereço, regime) de quem já tem token. */
  editarEmpresa(token: string, empresa: EmpresaEnvio): Promise<{ avisos: string[] }>;
  /** AlterarCertificado: envia o certificado A1 e a senha do estabelecimento. */
  enviarCertificado(token: string, certificado: CertificadoEnvio): Promise<{ expirado: boolean; dtExpiracao: string | null }>;
  /** EnviarNotaFiscal (síncrono). Rejeição da Sefaz volta no corpo, não como erro. */
  emitirNfce(token: string, nota: NotaFiscalEnvio): Promise<NotaFiscalRetorno>;
  /** ConsultarNotaFiscal, por Chave ou IdentificadorInterno. */
  consultarNfce(token: string, consulta: ConsultarNotaFiscalEnvio): Promise<ConsultarNotaFiscalRetorno>;
  /** CancelarNotaFiscal. */
  cancelarNfce(token: string, envio: CancelarNotaFiscalEnvio): Promise<EventoNotaFiscalRetorno>;
  /** InutilizarNumeracao. */
  inutilizarNumeracao(token: string, envio: InutilizarNumeracaoEnvio): Promise<EventoNotaFiscalRetorno>;
}

/** Troca cada segredo por *** e corta em 300 caracteres. */
export function mensagemSegura(texto: unknown, segredos: Array<string | null | undefined>): string {
  let s = String(texto ?? "");
  for (const segredo of segredos) {
    if (segredo && segredo.length >= 4) s = s.split(segredo).join("***");
  }
  return s.slice(0, 300);
}

function textoOuNada(v: unknown): string | null {
  const s = typeof v === "string" ? v.trim() : "";
  return s === "" ? null : s;
}

/** Só os campos de erro do provedor (Erros e NewError do SDK), nunca o corpo inteiro. */
function mensagemDoCorpo(corpo: unknown): string | null {
  if (!corpo || typeof corpo !== "object") return null;
  const c = corpo as Record<string, unknown>;
  const partes: string[] = [];
  const erro = textoOuNada(c.Error);
  if (erro) partes.push(erro);
  if (Array.isArray(c.erros)) {
    for (const e of c.erros) {
      const d = textoOuNada((e as Record<string, unknown>)?.descricao);
      const corr = textoOuNada((e as Record<string, unknown>)?.correcao);
      if (d) partes.push(d);
      if (corr) partes.push(corr);
    }
  }
  for (const lista of [c.Avisos, c.avisos]) {
    if (Array.isArray(lista)) for (const a of lista) { const t = textoOuNada(a); if (t) partes.push(t); }
  }
  return partes.length ? partes.join(". ") : null;
}

function avisosDe(corpo: Record<string, unknown>): string[] {
  return Array.isArray(corpo.Avisos) ? corpo.Avisos.map((a) => String(a ?? "")).filter(Boolean) : [];
}

export interface OpcoesBrasilNfe {
  userToken: string;
  base?: string;
  buscar?: BuscarFn;
  timeoutMs?: number;
}

/** Base https com barra no fim, ou null. Token só viaja por https. */
function baseValida(base: string | null | undefined): string | null {
  const b = String(base ?? "").trim() || URL_PADRAO_BRASILNFE;
  if (!/^https:\/\/[^\s/]+/i.test(b)) return null;
  return b.endsWith("/") ? b : `${b}/`;
}

export function criarProvedorBrasilNfe({ userToken, base, buscar = fetch, timeoutMs = TIMEOUT_PADRAO_MS }: OpcoesBrasilNfe): ProvedorFiscal | null {
  const raiz = baseValida(base);
  if (!raiz) return null;
  const contaKora = String(userToken ?? "").trim();

  // Ajuste 3 da revisão (S-1): `extras` são os segredos que vão no corpo
  // desta chamada (a senha do certificado, o CSC). Toda mensagem que sai
  // daqui passa por eles, em todos os ramos, como passa pelos tokens.
  async function pedir(
    metodo: string,
    corpo: unknown,
    credencial: { Token?: string; UserToken?: string },
    extras: Array<string | null | undefined> = [],
  ): Promise<Record<string, unknown>> {
    const segredos = [credencial.Token, credencial.UserToken, contaKora, ...extras];
    const ctrl = new AbortController();
    const relogio = setTimeout(() => ctrl.abort(), timeoutMs);
    let res: Response;
    try {
      res = await buscar(`${raiz}${metodo}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json", ...credencial },
        body: JSON.stringify(corpo ?? {}),
        signal: ctrl.signal,
      });
    } catch (e) {
      const tempo = ctrl.signal.aborted || (e as Error)?.name === "AbortError";
      throw new ErroProvedorFiscal(
        "transmissao",
        tempo ? "O emissor de notas não respondeu a tempo." : "Não deu para falar com o emissor de notas.",
      );
    } finally {
      clearTimeout(relogio);
    }
    const bruto = await res.text().catch(() => "");
    let dados: unknown = null;
    try {
      dados = bruto ? JSON.parse(bruto) : {};
    } catch {
      dados = null;
    }
    // Ajuste 3 da revisão: o código HTTP vai só para o log (sem segredo); a
    // mensagem é a que a tela mostra.
    if (!res.ok) console.error(`[provedor] ${metodo} respondeu HTTP ${res.status}`);
    if (res.status === 401 || res.status === 403) {
      // Com o UserToken, quem foi recusada é a conta da Kora, não o estabelecimento.
      const daConta = Boolean(credencial.UserToken) && !credencial.Token;
      throw new ErroProvedorFiscal("acesso", daConta ? MENSAGEM_CONTA_DA_KORA : MENSAGEM_ACESSO_DA_EMPRESA, res.status, daConta);
    }
    if (res.status >= 500) {
      throw new ErroProvedorFiscal("transmissao", MENSAGEM_FORA_DO_AR, res.status);
    }
    // Tempo esgotado do lado dele, cedo demais e limite de pedidos: o pedido
    // pode ter chegado, ou vai passar depois. Não é recusa (ajuste 1).
    if (STATUS_PASSAGEIROS.has(res.status)) {
      throw new ErroProvedorFiscal("transmissao", MENSAGEM_ESPERAR, res.status);
    }
    if (!res.ok) {
      const msg = mensagemDoCorpo(dados);
      throw new ErroProvedorFiscal("recusa", mensagemSegura(msg ?? MENSAGEM_RECUSA_SEM_TEXTO, segredos), res.status);
    }
    if (!dados || typeof dados !== "object") {
      throw new ErroProvedorFiscal("transmissao", "O emissor de notas respondeu algo que não deu para ler.", res.status);
    }
    return dados as Record<string, unknown>;
  }

  function daEmpresa(token: string) {
    const t = String(token ?? "").trim();
    if (!t) throw new ErroProvedorFiscal("acesso", "Este estabelecimento ainda não está cadastrado no emissor de notas.");
    return { Token: t };
  }

  function recusouNoCorpo(corpo: Record<string, unknown>, segredos: string[], padrao: string): never {
    throw new ErroProvedorFiscal("recusa", mensagemSegura(mensagemDoCorpo(corpo) ?? padrao, segredos));
  }

  return {
    nome: PROVEDOR_BRASILNFE,
    temContaDaKora: contaKora !== "",

    async cadastrarEmpresa(empresa) {
      if (!contaKora) throw new ErroProvedorFiscal("acesso", "A conta da Kora no emissor de notas ainda não está ligada.");
      const csc = segredosDaEmpresa(empresa);
      const r = await pedir("AdicionarEmpresa", empresa, { UserToken: contaKora }, csc);
      const token = textoOuNada(r.token);
      const segredos = [contaKora, token ?? "", ...csc];
      if (r.status === false || textoOuNada(r.Error) || !token) {
        recusouNoCorpo(r, segredos, "O emissor de notas não aceitou o cadastro do estabelecimento.");
      }
      return { token: token!, avisos: avisosDe(r).map((a) => mensagemSegura(a, segredos)) };
    },

    async buscarEmpresasDaConta() {
      if (!contaKora) throw new ErroProvedorFiscal("acesso", "A conta da Kora no emissor de notas ainda não está ligada.");
      const r = await pedir("BuscarTodasEmpresas", {}, { UserToken: contaKora });
      if (!Array.isArray(r)) {
        if (textoOuNada((r as Record<string, unknown>).Error)) {
          recusouNoCorpo(r, [contaKora], "O emissor de notas não devolveu as empresas da conta.");
        }
        throw new ErroProvedorFiscal("transmissao", "O emissor de notas respondeu algo que não deu para ler.");
      }
      return r as EmpresaEnvio[];
    },

    async editarEmpresa(token, empresa) {
      const cred = daEmpresa(token);
      const csc = segredosDaEmpresa(empresa);
      const r = await pedir("EditarEmpresa", empresa, cred, csc);
      const segredos = [cred.Token, contaKora, ...csc];
      if (r.status === false || textoOuNada(r.Error)) {
        recusouNoCorpo(r, segredos, "O emissor de notas não aceitou a atualização do cadastro.");
      }
      return { avisos: avisosDe(r).map((a) => mensagemSegura(a, segredos)) };
    },

    async enviarCertificado(token, certificado) {
      const cred = daEmpresa(token);
      const r = await pedir(
        "AlterarCertificado",
        { Base64CertificateFile: certificado.Base64CertificateFile, Senha: certificado.Senha },
        cred,
        [certificado.Senha],
      );
      const segredos = [cred.Token, contaKora, certificado.Senha];
      if (r.status === false || textoOuNada(r.Error)) {
        recusouNoCorpo(r, segredos, "O emissor de notas não aceitou o certificado digital.");
      }
      if (r.Expirado === true) {
        throw new ErroProvedorFiscal("recusa", "O emissor de notas diz que o certificado digital está vencido.");
      }
      return { expirado: false, dtExpiracao: textoOuNada(r.DtExpiracao) };
    },

    async emitirNfce(token, nota) {
      return await pedir("EnviarNotaFiscal", nota, daEmpresa(token));
    },

    async consultarNfce(token, consulta) {
      return await pedir("ConsultarNotaFiscal", consulta, daEmpresa(token));
    },

    async cancelarNfce(token, envio) {
      return await pedir("CancelarNotaFiscal", envio, daEmpresa(token));
    },

    async inutilizarNumeracao(token, envio) {
      return await pedir("InutilizarNumeracao", envio, daEmpresa(token));
    },
  };
}

/**
 * O adaptador do provedor escolhido para o estabelecimento, ou null quando é
 * a Sefaz direta (ou um provedor que este sistema não conhece). A emissão só
 * precisa do Token da empresa; o UserToken da conta da Kora só é exigido no
 * cadastro (temContaDaKora diz se ele existe).
 */
export function escolherProvedorFiscal(ambiente: LeitorAmbiente, buscar?: BuscarFn, provedor: string = PROVEDOR_BRASILNFE): ProvedorFiscal | null {
  if (provedor !== PROVEDOR_BRASILNFE) return null;
  const tempo = Number(ambiente.get("BRASILNFE_TIMEOUT_MS") ?? "");
  return criarProvedorBrasilNfe({
    userToken: String(ambiente.get("BRASILNFE_USER_TOKEN") ?? "").trim(),
    base: ambiente.get("BRASILNFE_URL") ?? undefined,
    timeoutMs: Number.isFinite(tempo) && tempo >= 5_000 && tempo <= 120_000 ? tempo : TIMEOUT_PADRAO_MS,
    ...(buscar ? { buscar } : {}),
  });
}

/**
 * O provedor da configuração fiscal lida com a sessão de quem chamou
 * (`select('provedor').maybeSingle()`). Sem linha, ou com o banco ainda sem a
 * coluna (função publicada antes da migration), é a Sefaz direta, que é o
 * padrão. Qualquer outro erro, ou valor desconhecido, devolve null: quem chama
 * recusa, em vez de cair calado na Sefaz.
 */
export function provedorDaConfig(resultado: { data: { provedor?: unknown } | null; error: { code?: string; message?: string } | null }): "sefaz" | "brasilnfe" | null {
  const { data, error } = resultado ?? { data: null, error: null };
  if (error) {
    const semColuna = error.code === "42703" || error.code === "PGRST204" || /provedor/.test(String(error.message ?? "")) && /does not exist|não existe/.test(String(error.message ?? ""));
    return semColuna ? "sefaz" : null;
  }
  if (!data) return "sefaz";
  const p = String(data.provedor ?? "sefaz");
  return p === "sefaz" || p === PROVEDOR_BRASILNFE ? p : null;
}

/**
 * Nota pendente do provedor (sem contingência offline, decisão 054): CONSULTA
 * pelo IdentificadorInterno antes de mandar de novo, para nunca duplicar.
 *   autorizada, cancelada, rejeitada: o desfecho da consulta (quando o
 *   número da nota consultada é o do envio guardado; outro número é nota
 *   antiga da mesma venda e conta como não encontrada);
 *   em processamento ou consulta que falha: continua pendente, sem mandar;
 *   não encontrada: manda o MESMO envio (mesmo número) uma vez.
 */
export async function conciliarNotaPendente({ provedor, token, identificadorInterno, envio, tpAmb, numero, montarQr }: {
  provedor: ProvedorFiscal;
  token: string;
  identificadorInterno: string;
  /** O envio guardado em nfce_envio_provedor (só do servidor), ou null. */
  envio: NotaFiscalEnvio | null;
  tpAmb: number;
  /** Número da nota, para quando não há envio guardado. */
  numero?: number | null;
  /**
   * Ajuste 3 da revisão: com ele, a autorizada que volta sem XML ou sem QR
   * é completada (completarArquivosDaAutorizada) antes de voltar.
   */
  montarQr?: MontarQr;
}): Promise<{ desfecho: ReturnType<typeof lerConsultaNota>; reenviada: boolean; erro: string | null }> {
  const r = await conciliarSemCompletar({ provedor, token, identificadorInterno, envio, tpAmb, numero });
  if (!montarQr || r.desfecho.status !== "autorizada") return r;
  return { ...r, desfecho: await completarArquivosDaAutorizada({ provedor, token, desfecho: r.desfecho, tpAmb, montarQr }) };
}

async function conciliarSemCompletar({ provedor, token, identificadorInterno, envio, tpAmb, numero }: {
  provedor: ProvedorFiscal;
  token: string;
  identificadorInterno: string;
  envio: NotaFiscalEnvio | null;
  tpAmb: number;
  numero?: number | null;
}): Promise<{ desfecho: ReturnType<typeof lerConsultaNota>; reenviada: boolean; erro: string | null }> {
  // Ajuste 1 da revisão: o envio só vai ao emissor se for desta nota. Ele mora
  // numa tabela que só o servidor grava; a conferência é a segunda tranca.
  const tpAmbNota = Number(tpAmb) === 1 ? 1 : 2;
  if (envio) {
    const e = envio as Record<string, unknown>;
    if (String(e.IdentificadorInterno ?? "") !== String(identificadorInterno) || Number(e.TipoAmbiente) !== tpAmbNota) {
      return {
        desfecho: { ...lerConsultaNota(null), status: "pendente" },
        reenviada: false,
        erro: "O envio guardado não confere com a nota. Nada foi enviado ao emissor; fale com o suporte da Kora.",
      };
    }
  }
  let consulta;
  try {
    consulta = await provedor.consultarNfce(token, {
      IdentificadorInterno: identificadorInterno,
      TipoAmbiente: tpAmbNota,
      ModeloDocumento: 65,
      RetornarArquivos: true,
    });
  } catch (e) {
    return { desfecho: { ...lerConsultaNota(null), status: "pendente" }, reenviada: false, erro: mensagemDeFalha(e) };
  }
  let d = lerConsultaNota(consulta);
  // A mesma venda pode ter tido uma nota antes (rejeitada, número antigo): se
  // a consulta devolve outro número, a NOSSA nota não chegou ao emissor.
  const nosso = Number((envio as Record<string, unknown> | null)?.Numero ?? numero);
  if (d.numero != null && Number.isInteger(nosso) && d.numero !== nosso) {
    d = { ...lerConsultaNota(null), status: "nao_encontrada" };
  }
  if (d.status !== "nao_encontrada") return { desfecho: d, reenviada: false, erro: null };
  if (!envio) {
    return {
      desfecho: { ...d, status: "rejeitada", xMotivo: "O emissor não recebeu esta nota. O número precisa ser inutilizado." },
      reenviada: false,
      erro: null,
    };
  }
  try {
    const retorno = await provedor.emitirNfce(token, envio);
    return { desfecho: lerRetornoEmissao(retorno), reenviada: true, erro: null };
  } catch (e) {
    return { desfecho: { ...lerConsultaNota(null), status: "pendente" }, reenviada: false, erro: mensagemDeFalha(e) };
  }
}

/** Monta a URL do QR Code da NFC-e no servidor (CSC do cofre), ou null quando não dá. */
export type MontarQr = (chave: string, tpAmb: number) => Promise<string | null>;

/**
 * Ajuste 3 da revisão (A-02): o QR Code 2.00 da emissão normal montado no
 * servidor, como o caminho direto faz (montarQrCodeNfce), com o CSC lido do
 * cofre só na hora (`lerCsc`). null quando falta o CSC, o id do CSC ou a URL
 * de consulta, ou quando a nota é de outro ambiente que não o da URL.
 */
export function montadorDeQr(p: {
  lerCsc: () => Promise<string | null>;
  idCsc: unknown;
  urlConsulta: unknown;
  tpAmb: number;
}): MontarQr {
  return async (chave, tpAmbNota) => {
    const idCsc = String(p.idCsc ?? "").trim();
    const urlConsulta = String(p.urlConsulta ?? "").trim();
    if (!idCsc || !urlConsulta || Number(tpAmbNota) !== Number(p.tpAmb)) return null;
    const csc = await p.lerCsc();
    if (!csc) return null;
    return await montarQrCodeNfce({ chave, tpAmb: Number(p.tpAmb) === 1 ? 1 : 2, idCsc, csc, urlConsulta });
  };
}

type DesfechoComArquivos = {
  status: string;
  chave: string | null;
  xmlAutorizado: string | null;
  urlQrCode: string | null;
};

/**
 * Ajuste 3 da revisão (A-02): a nota autorizada sem o XML (Base64Xml é
 * opcional no retorno do EnviarNotaFiscal) ou sem QR legível sairia sem o QR
 * Code obrigatório no cupom e na reimpressão, para sempre. Antes de responder:
 *   1. consulta a nota pela chave com RetornarArquivos e usa o XML e o QR que
 *      vierem (só da mesma nota, autorizada);
 *   2. se o QR ainda falta, monta no servidor com o CSC do cofre (montarQr),
 *      como o caminho direto faz.
 * Falha em qualquer passo não muda o desfecho: a nota continua autorizada.
 */
export async function completarArquivosDaAutorizada<D extends DesfechoComArquivos>({ provedor, token, desfecho, tpAmb, montarQr }: {
  provedor: ProvedorFiscal;
  token: string;
  desfecho: D;
  tpAmb: number;
  montarQr?: MontarQr;
}): Promise<D> {
  if (desfecho.status !== "autorizada" || !desfecho.chave) return desfecho;
  let xml = desfecho.xmlAutorizado ?? null;
  let qr = desfecho.urlQrCode ?? null;
  if (!xml || !qr) {
    try {
      const c = lerConsultaNota(await provedor.consultarNfce(token, {
        Chave: desfecho.chave, TipoAmbiente: Number(tpAmb) === 1 ? 1 : 2, ModeloDocumento: 65, RetornarArquivos: true,
      }));
      if (c.status === "autorizada" && c.chave === desfecho.chave) {
        if (!xml && c.xmlAutorizado) xml = c.xmlAutorizado;
        if (!qr) qr = c.urlQrCode ?? extrairUrlQrCode(xml);
      }
    } catch {
      console.error("[provedor] consultar os arquivos da nota autorizada falhou");
    }
  }
  if (!qr && montarQr) {
    try {
      qr = await montarQr(desfecho.chave, Number(tpAmb) === 1 ? 1 : 2);
    } catch {
      console.error("[provedor] montar o QR da nota autorizada falhou");
    }
  }
  return { ...desfecho, xmlAutorizado: xml, urlQrCode: qr ?? null };
}

export type SituacaoGravada = {
  situacao: "cadastrada" | "recusada";
  mensagem: string | null;
  token?: string | null;
  ambiente: number | null;
};

/**
 * Cadastra (ou atualiza) o estabelecimento no emissor e envia o certificado.
 * `gravar` guarda a situação (fiscal_gravar_provedor_empresa, pelo
 * service_role); o token só passa por ele e nunca volta no resultado.
 *
 * Ajuste 1 da revisão:
 * - quem já está "cadastrada" e falha numa nova tentativa (EditarEmpresa ou
 *   AlterarCertificado, inclusive por queda do emissor) CONTINUA cadastrada:
 *   o token e o certificado antigos seguem valendo no emissor. Só a mensagem
 *   da tentativa é guardada, sem mexer no ambiente do cadastro;
 * - o AdicionarEmpresa que falha por transmissão, ou que o emissor recusa
 *   (por exemplo, "CNPJ já cadastrado" depois de uma resposta perdida),
 *   procura a empresa na conta da Kora (BuscarTodasEmpresas) pelo CNPJ e
 *   pelo CodigoInterno igual ao id do estabelecimento; achou, guarda o token
 *   e segue com EditarEmpresa e AlterarCertificado. Mesmo CNPJ com outro
 *   CodigoInterno é de outro cadastro: recusa, sem tocar no token dele.
 */
export async function cadastrarNoProvedor(p: {
  emissor: ProvedorFiscal;
  tenantId: string;
  cnpj: string;
  empresa: EmpresaEnvio;
  certificado: CertificadoEnvio;
  cadastro: { situacao: string; token: string | null; ambiente: number | null } | null;
  ambiente: 1 | 2;
  gravar: (g: SituacaoGravada) => Promise<void>;
}): Promise<{ ok: boolean; situacao: "cadastrada" | "recusada"; mensagem: string; contaDaKora?: boolean }> {
  const { emissor, empresa, ambiente } = p;
  let token = p.cadastro?.token ?? null;
  // Ajuste 3 da revisão (S-1): a mensagem é mascarada de novo aqui, com
  // todos os segredos do cadastro, antes de ir ao banco e à resposta.
  const limpar = (texto: string) => mensagemSegura(texto, [token, p.cadastro?.token, p.certificado.Senha, ...segredosDaEmpresa(empresa)]);
  const gravar = (g: SituacaoGravada) => p.gravar({ ...g, mensagem: g.mensagem == null ? null : limpar(g.mensagem) });
  const jaValia = p.cadastro?.situacao === "cadastrada" && Boolean(token);
  const avisos: string[] = [];
  try {
    if (token) {
      avisos.push(...(await emissor.editarEmpresa(token, empresa)).avisos);
    } else {
      let recuperada = false;
      try {
        const novo = await emissor.cadastrarEmpresa(empresa);
        token = novo.token;
        avisos.push(...novo.avisos);
      } catch (e) {
        if (!(e instanceof ErroProvedorFiscal) || e.tipo === "acesso") throw e;
        token = await recuperarTokenDaConta(emissor, p.cnpj, p.tenantId, e);
        recuperada = true;
      }
      // Guarda o token já: se o certificado for recusado em seguida, a
      // próxima tentativa edita em vez de cadastrar de novo o mesmo CNPJ.
      await gravar({
        situacao: "recusada", token, ambiente,
        mensagem: "Estabelecimento cadastrado no emissor, falta o certificado digital.",
      });
      if (recuperada) avisos.push(...(await emissor.editarEmpresa(token!, empresa)).avisos);
    }
    await emissor.enviarCertificado(token!, p.certificado);
  } catch (e) {
    if (!(e instanceof ErroProvedorFiscal)) throw e;
    const motivo = limpar(motivoDaFalha(e));
    const contaDaKora = e.daContaDaKora;
    if (jaValia) {
      const mensagem = limpar(`A atualização do cadastro não deu certo. ${motivo} O cadastro anterior continua valendo.`);
      await gravar({ situacao: "cadastrada", mensagem, ambiente: null });
      return { ok: false, situacao: "cadastrada", mensagem, contaDaKora };
    }
    await gravar({ situacao: "recusada", mensagem: motivo, ambiente });
    return { ok: false, situacao: "recusada", mensagem: motivo, contaDaKora };
  }

  const mensagem = limpar([
    `Estabelecimento cadastrado no emissor de notas, em ${ambiente === 1 ? "produção" : "homologação (teste, sem valor fiscal)"}.`,
    ...avisos,
  ].join(" "));
  await gravar({ situacao: "cadastrada", mensagem, ambiente });
  return { ok: true, situacao: "cadastrada", mensagem };
}

/**
 * O texto da falha do cadastro para a tela (ajuste 3 da revisão): sem código
 * HTTP, sem repetir "O emissor de notas recusou", e a conta da Kora recusada
 * não culpa o estabelecimento.
 */
function motivoDaFalha(e: ErroProvedorFiscal): string {
  if (e.tipo === "transmissao") return `${e.message} Tente de novo em alguns minutos.`;
  if (e.daContaDaKora) return MENSAGEM_CONTA_DA_KORA;
  if (/^(O emissor de notas|A conta da Kora|Este estabelecimento)/.test(e.message)) return e.message;
  return `O emissor de notas recusou: ${e.message}`;
}

/** O token da empresa deste estabelecimento na conta da Kora, ou o erro original do AdicionarEmpresa. */
async function recuperarTokenDaConta(emissor: ProvedorFiscal, cnpj: string, tenantId: string, original: ErroProvedorFiscal): Promise<string> {
  let lista: EmpresaEnvio[];
  try {
    lista = await emissor.buscarEmpresasDaConta();
  } catch {
    throw original;
  }
  const achada = escolherEmpresaDaConta(lista, { cnpj, codigoInterno: tenantId });
  if (achada && "conflito" in achada) {
    throw new ErroProvedorFiscal(
      "recusa",
      "este CNPJ já está na conta da Kora no emissor por outro cadastro, que não é deste estabelecimento. Fale com o suporte da Kora.",
    );
  }
  if (!achada?.token) throw original;
  return achada.token;
}

/** Texto da falha para guardar no motivo da nota: o do ErroProvedorFiscal, ou um genérico. */
export function mensagemDeFalha(e: unknown): string {
  return e instanceof ErroProvedorFiscal ? e.message : "Falha inesperada ao falar com o emissor de notas.";
}

/**
 * cNF de 8 dígitos do sorteio criptográfico (mesma regra da emitir-nfce):
 * é a parte imprevisível da chave de acesso. Cauda descartada para não
 * enviesar os primeiros códigos.
 */
export function sortearCodigoNumerico(): string {
  const FAIXA = 100_000_000;
  const teto = Math.floor(0x1_0000_0000 / FAIXA) * FAIXA;
  const buf = new Uint32Array(1);
  let n: number;
  do {
    crypto.getRandomValues(buf);
    n = buf[0];
  } while (n >= teto);
  return String(n % FAIXA).padStart(8, "0");
}
