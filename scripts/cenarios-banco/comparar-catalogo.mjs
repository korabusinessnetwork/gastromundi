// Compara duas fotos do catálogo (supabase/ops/CATALOGO_PARA_COMPARAR.sql), a da
// produção e a do banco montado do repositório. Uso:
//   node scripts/cenarios-banco/comparar-catalogo.mjs producao.json repositorio.json
// Cada arquivo é o resultado da consulta: [{ "catalogo": [...] }] ou só a lista.
// Fica de fora o que não é diferença de verdade: espaço e quebra de linha no corpo
// das funções (o texto é comparado normalizado por quem quiser ver o corpo) e o
// acesso de visitante às tabelas, que o Supabase dá por padrão e o banco local não.
import { readFileSync } from "node:fs";

const ler = (arquivo) => {
  const bruto = JSON.parse(readFileSync(arquivo, "utf8"));
  const lista = Array.isArray(bruto) && bruto[0]?.catalogo ? bruto[0].catalogo : bruto;
  return new Map(lista.filter((x) => !x.nome.includes("vigia")).map((x) => [`${x.tipo} ${x.nome}`, x.a]));
};
const IGNORAR = new Set(["src", "anon_sel", "anon_ins"]);
const comparavel = (a) => JSON.stringify(Object.fromEntries(Object.entries(a).filter(([c]) => !IGNORAR.has(c)).sort()));

const [producao, repositorio] = process.argv.slice(2).map(ler);
const soProducao = [...producao.keys()].filter((k) => !repositorio.has(k));
const soRepositorio = [...repositorio.keys()].filter((k) => !producao.has(k));
const diferentes = [...producao.keys()].filter((k) => repositorio.has(k) && comparavel(producao.get(k)) !== comparavel(repositorio.get(k)));

console.log(`Produção: ${producao.size} objetos. Repositório: ${repositorio.size}.`);
for (const [titulo, lista] of [["Só na produção", soProducao], ["Só no repositório", soRepositorio], ["Diferentes", diferentes]]) {
  console.log(`${titulo}: ${lista.length}`);
  for (const k of lista.sort()) console.log(`  ${k}`);
}
process.exitCode = soProducao.length + soRepositorio.length + diferentes.length > 0 ? 1 : 0;
