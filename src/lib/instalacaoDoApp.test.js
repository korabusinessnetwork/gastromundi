import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { matchPath } from "react-router-dom";
import { rotaMesaPublica } from "@/app/rotas/mesaPublica";
import { rotaCardapioPublico } from "@/app/rotas/cardapioPublico";
import { cuidaDoAppInstalado, ehPaginaDeCliente } from "./instalacaoDoApp";

/**
 * Rodada 301, ajuste 2: o cliente que abria o cardápio online instalava no celular o
 * sistema inteiro, no mesmo endereço do QR Code da mesa. Lendo o QR Code depois, o
 * aparelho entregava a versão guardada, e ele caía no login da equipe.
 */
const MESA = "/mesa/aB3_dE6-gH9jK2mN5pQ8rS";
const DE_CLIENTE = ["/cardapio", "/cardapio/", "/cardapio/pedido/7", "/Cardapio", MESA, `${MESA}/`, "/Mesa/x"];
const DA_EQUIPE = ["/", "/login", "/app/pdv", "/app/mesas", "/mesa", "/mesas/5", "/cardapios", "/console", "", null];

describe("a página é de cliente?", () => {
  it.each(DE_CLIENTE)("%s é", (caminho) => expect(ehPaginaDeCliente(caminho)).toBe(true));
  it.each(DA_EQUIPE)("%s não é", (caminho) => expect(ehPaginaDeCliente(caminho)).toBe(false));

  it("as rotas abertas a visitante contam", () => {
    expect(ehPaginaDeCliente(rotaCardapioPublico.path)).toBe(true);
    for (const caminho of [MESA, `${MESA}/`, "/Mesa/x"]) expect(matchPath(rotaMesaPublica.path, caminho)).not.toBeNull();
  });
});

describe("quem registra o app instalável", () => {
  it("a página de cliente nunca instala", () => {
    for (const caminho of DE_CLIENTE) expect(cuidaDoAppInstalado({ caminho, jaInstalado: false }), caminho).toBe(false);
  });

  it("mas, onde ele já está, continua buscando a versão nova: senão o aparelho ficaria preso na velha", () => {
    for (const caminho of DE_CLIENTE) expect(cuidaDoAppInstalado({ caminho, jaInstalado: true }), caminho).toBe(true);
  });

  it("o sistema da equipe instala como sempre, e o endereço das pautas nunca", () => {
    for (const caminho of DA_EQUIPE) {
      expect(cuidaDoAppInstalado({ caminho, jaInstalado: false }), String(caminho)).toBe(true);
      expect(cuidaDoAppInstalado({ caminho, jaInstalado: true, noHostDasPautas: true }), String(caminho)).toBe(false);
    }
  });
});

describe("a página da mesa vem sempre da rede", () => {
  const ler = (nome) => readFileSync(join(process.cwd(), nome), "utf8");

  it("o app instalado não responde por ela com a página guardada", () => {
    const lista = ler("vite.config.js").match(/navigateFallbackDenylist: \[(.*)\],/)?.[1] ?? "";
    expect(lista.split(", ")).toEqual(["/^\\/relatorios\\//", "/^\\/mesa\\//"]);
  });

  it("quem decide se registra é a função testada aqui", () => {
    const main = ler("src/main.jsx");
    expect(main.match(/registerSW\(/g)).toHaveLength(1);
    expect(main).toMatch(/if \(cuidaDoAppInstalado\(\{[^}]*jaInstalado: Boolean\(navigator\.serviceWorker\?\.controller\)[^}]*\}\)\) \{\s+const updateSW = registerSW\(/);
  });
});
