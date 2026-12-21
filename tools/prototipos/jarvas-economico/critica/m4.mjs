// Mede o tamanho do pedido que a rodada 216 manda à IA, sem chamar API nenhuma.
import { montarPedidoJarvas, INSTRUCOES_JARVAS, GUIA_DO_SISTEMA, LEMBRETE_JARVAS, blocoDeDados } from "../../../../supabase/functions/_shared/conversaJarvas.ts";

const CH_POR_TOKEN = 17000 / 7000; // razão dada pela medição da rodada 216
const tok = (n) => Math.round(n / CH_POR_TOKEN);
const pad = (s, n) => (s + " ".repeat(n)).slice(0, n).trim() || s;
const nome = (i) => `P${i} nome de exemplo xx`.slice(0, 16);

function dadosNoTeto() {
  const por_dia = {};
  for (let d = 1; d <= 30; d++) por_dia[`2026-11-${String(d).padStart(2, "0")}`] = 1234.56 + d;
  const top_produtos = Array.from({ length: 15 }, (_, i) => ({ nome: nome(i), unidades: 120 + i, receita: 2345.67 + i }));
  const estoque_no_minimo = {};
  for (let i = 0; i < 30; i++) estoque_no_minimo[nome(100 + i)] = { quantidade: 3, minimo: 10 };
  const titulo = "x".repeat(41), descricao = "y".repeat(130); // médias medidas em produção
  const insights_jarvas_abertos = Array.from({ length: 20 }, () => ({ tipo: "alerta", severidade: "media", modulo: "estoque", titulo, descricao, status: "novo", created_at: "2026-12-19T15:00:00.000000+00:00" }));
  return {
    estabelecimento: "Restaurante Exemplo do Centro", pessoa: { nome: "Ana Paula", cargo: "gerente" },
    data_atual: "2026-12-20T15:00:00.000Z", caixa_aberto: true,
    vendas_30_dias: { total: 45678.9, numero_de_vendas: 1530, por_dia, top_produtos },
    estoque_no_minimo, ultimos_fechamentos: ["2026-12-19", "2026-12-18", "2026-12-17", "2026-12-16", "2026-12-15"],
    insights_jarvas_abertos,
  };
}
const dados = dadosNoTeto();
const pergunta = "Quanto vendemos nos últimos 30 dias e o que devo comprar esta semana?";
const p1 = montarPedidoJarvas({ modelo: "claude-haiku-5-5", dados, historico: [], pergunta });
const hist6 = Array.from({ length: 6 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: i % 2 ? "r".repeat(450) : "p".repeat(80) }));
const pLonga = montarPedidoJarvas({ modelo: "claude-haiku-5-5", dados, historico: hist6, pergunta });
const histTeto = Array.from({ length: 6 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: "z".repeat(2000) }));
const pTeto = montarPedidoJarvas({ modelo: "claude-haiku-5-5", dados, historico: histTeto, pergunta: "q".repeat(1000) });

const len = (o) => JSON.stringify(o).length;
const partes = {
  instrucoes_sem_guia: INSTRUCOES_JARVAS.length - GUIA_DO_SISTEMA.length,
  guia_do_sistema: GUIA_DO_SISTEMA.length,
  lembrete: LEMBRETE_JARVAS.length,
  bloco_dados_total: blocoDeDados(dados).length,
  dados_por_dia: len(dados.vendas_30_dias.por_dia),
  dados_top15: len(dados.vendas_30_dias.top_produtos),
  dados_estoque30: len(dados.estoque_no_minimo),
  dados_alertas20: len(dados.insights_jarvas_abertos),
  dados_resto: len({ estabelecimento: dados.estabelecimento, pessoa: dados.pessoa, data_atual: dados.data_atual, caixa_aberto: true, f: dados.ultimos_fechamentos }),
};
for (const [k, v] of Object.entries(partes)) console.log(k.padEnd(22), String(v).padStart(6), "car.", String(tok(v)).padStart(5), "tokens");
console.log("pedido 1a pergunta     ", len(p1), "car.", tok(len(p1)), "tokens");
console.log("pedido conversa longa  ", len(pLonga), "car.", tok(len(pLonga)), "tokens");
console.log("pedido no teto         ", len(pTeto), "car.", tok(len(pTeto)), "tokens");

// Versões enxutas (o que cada uma manda), mesma pergunta.
const so = (chaves) => Object.fromEntries(Object.entries(dados).filter(([k]) => chaves.includes(k)));
const alertasCurtos = dados.insights_jarvas_abertos.slice(0, 5).map(({ titulo, severidade }) => ({ titulo, severidade }));
const enxuto = { ...dados, insights_jarvas_abertos: alertasCurtos, vendas_30_dias: { ...dados.vendas_30_dias, por_dia: Object.fromEntries(Object.entries(dados.vendas_30_dias.por_dia).slice(-7)) } };
const pEnx = montarPedidoJarvas({ modelo: "claude-haiku-5-5", dados: enxuto, historico: [], pergunta });
console.log("enxuto A (5 alertas so titulo, 7 dias)", len(pEnx), "car.", tok(len(pEnx)), "tokens");
const pVendas = montarPedidoJarvas({ modelo: "claude-haiku-5-5", dados: so(["estabelecimento", "pessoa", "data_atual", "vendas_30_dias"]), historico: [], pergunta });
console.log("enxuto B (so o assunto vendas)        ", len(pVendas), "car.", tok(len(pVendas)), "tokens");
const pSemDados = montarPedidoJarvas({ modelo: "claude-haiku-5-5", dados: so(["estabelecimento", "pessoa", "data_atual"]), historico: [], pergunta: "Como montar a escala dos atendentes para o fim de semana?" });
console.log("enxuto C (gestao geral, sem numeros)  ", len(pSemDados), "car.", tok(len(pSemDados)), "tokens");
const hist2 = hist6.slice(-2);
const pLongaEnx = montarPedidoJarvas({ modelo: "claude-haiku-5-5", dados: enxuto, historico: hist2, pergunta });
console.log("enxuto A + historico 2 falas          ", len(pLongaEnx), "car.", tok(len(pLongaEnx)), "tokens");
const conteudo = (p) => p.system.map(b=>b.text).join("").length + p.messages.map(m => typeof m.content === "string" ? m.content.length : m.content.map(b=>b.text).join("").length).reduce((a,b)=>a+b,0);
console.log("CONTEUDO (sem escape JSON) 1a pergunta", conteudo(p1), " teto", conteudo(pTeto));
console.log("bloco dados com fechamentos so data:", blocoDeDados(dados).length);
