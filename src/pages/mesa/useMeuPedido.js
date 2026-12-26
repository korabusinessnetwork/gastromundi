import { useEffect, useRef, useState } from "react";
import { lerMeusPedidos, mandarPedido } from "@/features/qrNaMesa/dados/mesaPublica";
import { guardarSacola, lerSacola } from "@/features/qrNaMesa/dados/sacolaGuardada";
import {
  avisoDoPreco, chaveAleatoria, comObservacao, comQuantidade, depoisDeConsultar, depoisDeMandar, depoisDeMandarComOutraAba, naTela, paraMandar,
  podeMandar, quantosItens, textoDaFalhaDoEnvio, totalDaSacola, MAX_ITENS, MUDOU_EM_OUTRA_ABA, VALE_POR_MS,
} from "@/features/qrNaMesa/regras/sacolaDaMesa";
import { useRepetirEnquantoVisivel } from "@/pages/delivery/useRepetirEnquantoVisivel";
import { useFuncaoEstavel } from "@/hooks/useFuncaoEstavel";

const ESPERANDO_MS = 15_000;
const PARADO_MS = 60_000;
const SEM_PEDIDOS = [];
const NADA_RECUSADO = { pagina: null, refs: [] };
const iguais = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const doEnvio = ({ chave, envio, mandouEm }) => [chave, envio, mandouEm];

/**
 * O pedido do cliente na página da mesa (rodada 320): o que ele está escolhendo, guardado
 * no celular dele, e o que ele já mandou, consultado de tempos em tempos.
 *
 * O envio leva um número sorteado antes de sair. Sem resposta, ninguém sabe se ele chegou:
 * a sacola fica como está, repetir manda o mesmo número, e o banco não cria outro.
 *
 * Ler o QR Code de novo costuma abrir outra aba, com a mesma sacola guardada. A que foi
 * mexida por último é a que vale nas duas: cada uma a relê quando a outra grava, quando a
 * pessoa volta para ela, e antes de mexer ou mandar. O envio que chega tira da sacola o que
 * foi nele, mesmo mexida no meio, e quem estava com ela aberta na outra aba lê o que houve.
 *
 * @param {string} codigo o do QR Code
 * @param {{ pagina: object|null, pronta: boolean, recarregar: () => void, invalidar: () => void }} p da `useMesaPublica`
 */
export function useMeuPedido(codigo, { pagina, pronta, recarregar, invalidar }) {
  const [sacola, setSacola] = useState(() => lerSacola(codigo));
  const [pedidos, setPedidos] = useState(SEM_PEDIDOS);
  const [mandando, setMandando] = useState(false);
  const [aviso, setAviso] = useState("");
  // O que o banco disse que não se vende mais, enquanto esta página não relê o cardápio.
  const [recusadas, setRecusadas] = useState(NADA_RECUSADO);
  // Só a resposta mais nova vale, como nos botões da mesa.
  const vez = useRef(0);
  const ocupado = useRef(false);
  const deAgora = useRef(sacola);
  const paginaDeAgora = useRef(pagina);
  paginaDeAgora.current = pagina;
  // A sacola que esta aba mostrava com um envio sem resposta, se foi a outra que o resolveu.
  const porContar = useRef(null);

  const mudar = (nova) => {
    deAgora.current = nova;
    setSacola(nova);
    guardarSacola(codigo, nova);
  };
  /** Fica com a sacola guardada, se outra aba a mexeu por último. Diz se alguma coisa mudou. */
  const adotar = () => {
    const guardada = lerSacola(codigo);
    if (ocupado.current || guardada.mexidaEm < deAgora.current.mexidaEm || iguais(guardada, deAgora.current)) return false;
    if (!iguais(guardada.linhas, deAgora.current.linhas)) setAviso("");
    if (deAgora.current.envio && guardada.envio !== deAgora.current.envio) porContar.current = deAgora.current;
    deAgora.current = guardada;
    setSacola(guardada);
    return true;
  };

  const ativo = pagina?.pede === true;
  const linhas = ativo ? naTela(sacola.linhas, pagina.itens, recusadas.pagina === pagina ? recusadas.refs : []) : [];

  const consultar = async () => {
    adotar();
    const { chave } = deAgora.current;
    if (ocupado.current || !chave) return;
    const minha = ++vez.current;
    const { data, error } = await lerMeusPedidos(codigo, chave);
    if (minha !== vez.current || error) return;
    if (!data) { invalidar(); return; }
    setPedidos(data);
    adotar();
    const acerto = depoisDeConsultar(deAgora.current, data);
    if (acerto) mudar(acerto.sacola);
    // A outra aba já acertou a sacola, e quem mexeu nela foi a pessoa que está nesta.
    const contar = acerto ?? (porContar.current && depoisDeConsultar(porContar.current, data));
    porContar.current = null;
    if (acerto || contar?.aviso) setAviso(contar.aviso);
  };
  const reler = useFuncaoEstavel(() => {
    const antes = doEnvio(deAgora.current);
    // A outra mandou: traz em que pé está. O que ela só escolheu não pede ida ao banco.
    if (adotar() && !iguais(antes, doEnvio(deAgora.current))) consultar();
  });
  useEffect(() => {
    globalThis.addEventListener("storage", reler);
    document.addEventListener("visibilitychange", reler);
    return () => {
      globalThis.removeEventListener("storage", reler);
      document.removeEventListener("visibilitychange", reler);
    };
  }, [reler]);
  /** `como` recebe as linhas de agora, que outra aba pode ter mudado, e devolve as novas. */
  const mexer = (como) => {
    if (ocupado.current) return;
    reler();
    setAviso("");
    mudar({ ...deAgora.current, linhas: como(deAgora.current.linhas), mexidaEm: Date.now() });
  };
  const acompanhando = pronta && Boolean(sacola.chave) && Date.now() - sacola.mandouEm < VALE_POR_MS;
  const consultarAgora = useRef(consultar);
  useEffect(() => { consultarAgora.current = consultar; });
  useEffect(() => { if (acompanhando) consultarAgora.current(); }, [acompanhando]);
  const espera = sacola.envio !== null || pedidos.some((p) => p.estado === "enviado");
  useRepetirEnquantoVisivel(consultar, espera ? ESPERANDO_MS : PARADO_MS, acompanhando);

  const mandar = async () => {
    if (ocupado.current || !podeMandar(linhas)) return;
    // O que a pessoa está vendo pode já ter ido pela outra aba.
    const vistas = deAgora.current.linhas;
    reler();
    if (!iguais(vistas, deAgora.current.linhas)) { setAviso(MUDOU_EM_OUTRA_ABA); return; }
    ocupado.current = true;
    setMandando(true);
    setAviso("");
    // Ela está mandando o que vê: o aviso do que faltava, se ainda viesse, chegaria depois.
    porContar.current = null;
    const agora = Date.now();
    const antes = deAgora.current;
    const totalVisto = totalDaSacola(linhas);
    // Guardada antes de sair: fechar a página no meio do envio não perde o número dele.
    const chave = antes.chave || chaveAleatoria();
    const envio = antes.envio ?? chaveAleatoria();
    mudar({ ...antes, chave, envio, mexidaEm: agora, mandouEm: agora });
    vez.current += 1;
    const { data, error } = await mandarPedido(codigo, chave, envio, paraMandar(antes.linhas));
    vez.current += 1; // o que foi lido no meio do envio é de antes dele
    ocupado.current = false;
    setMandando(false);
    if (error) {
      consultar();
      setAviso(textoDaFalhaDoEnvio(error));
      return;
    }
    if (!data) { invalidar(); return; }
    const depois = adotar() ? depoisDeMandarComOutraAba(deAgora.current, data) : depoisDeMandar(deAgora.current, data);
    const entrou = data.resultado === "enviado" ? data.pedidos.find((p) => p.envio === envio) : null;
    const preco = entrou ? avisoDoPreco(totalVisto, entrou) : "";
    mudar(depois.sacola);
    setAviso(depois.aviso || preco);
    setPedidos(data.pedidos);
    if (data.resultado === "mudou") setRecusadas({ pagina: paginaDeAgora.current, refs: data.fora });
    // O cardápio ou a situação desta página está velho: traz o de agora.
    if (preco || ["mudou", "desligado", "fechado"].includes(data.resultado)) recarregar();
  };

  return {
    ativo,
    linhas,
    quantos: quantosItens(linhas),
    total: totalDaSacola(linhas),
    podeMandar: podeMandar(linhas),
    cheio: linhas.length >= MAX_ITENS,
    pedidos,
    mandando,
    aviso,
    quantidadeDe: (ref) => linhas.find((l) => l.ref === ref)?.qtd ?? 0,
    porQuantidade: (item, qtd) => mexer((atuais) => comQuantidade(atuais, item, qtd)),
    anotar: (ref, obs) => mexer((atuais) => comObservacao(atuais, ref, obs)),
    mandar,
  };
}
