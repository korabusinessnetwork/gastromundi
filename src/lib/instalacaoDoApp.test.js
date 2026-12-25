import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { matchPath } from "react-router-dom";
import { rotaMesaPublica } from "@/app/rotas/mesaPublica";
import { rotaCardapioPublico } from "@/app/rotas/cardapioPublico";
import { buscarVersaoNova, cuidaDoAppInstalado, ehPaginaDeCliente } from "./instalacaoDoApp";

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
    for (const caminho of DE_CLIENTE) expect(cuidaDoAppInstalado({ caminho }), caminho).toBe(false);
  });

  // Registrar traria a troca de versão junto, e o app instalado é um só por endereço:
  // a página da mesa esquecida numa aba de trás recarregava a Frente de Caixa em uso, e
  // o pedido que ainda não tinha sido lançado se perdia.
  it("nem registra onde ele já está: só manda buscar a versão nova, sem trocar", async () => {
    for (const caminho of DE_CLIENTE) expect(cuidaDoAppInstalado({ caminho }), caminho).toBe(false);
    const update = vi.fn(async () => {});
    await buscarVersaoNova({ caminho: MESA, servico: { getRegistration: async () => ({ update }) } });
    await buscarVersaoNova({ caminho: "/cardapio", servico: { getRegistration: async () => ({ update }) } });
    expect(update).toHaveBeenCalledTimes(2);
  });

  it("o sistema da equipe não passa por aí, e sem app, sem suporte ou sem internet nada quebra", async () => {
    const getRegistration = vi.fn(async () => undefined);
    await buscarVersaoNova({ caminho: "/app/pdv", servico: { getRegistration } });
    expect(getRegistration).not.toHaveBeenCalled();
    await buscarVersaoNova({ caminho: MESA, servico: { getRegistration } });
    await buscarVersaoNova({ caminho: MESA, servico: undefined });
    await buscarVersaoNova({ caminho: MESA, servico: { getRegistration: async () => ({ update: async () => { throw new Error("sem internet"); } }) } });
    await buscarVersaoNova({ caminho: MESA, servico: { getRegistration: async () => { throw new Error("bloqueado"); } } });
    expect(getRegistration).toHaveBeenCalledTimes(1);
  });

  it("o sistema da equipe instala como sempre, e o endereço das pautas nunca", () => {
    for (const caminho of DA_EQUIPE) {
      expect(cuidaDoAppInstalado({ caminho }), String(caminho)).toBe(true);
      expect(cuidaDoAppInstalado({ caminho, noHostDasPautas: true }), String(caminho)).toBe(false);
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
    expect(main).toMatch(/if \(cuidaDoAppInstalado\(\{ caminho: window\.location\.pathname, noHostDasPautas \}\)\) \{\s+const updateSW = registerSW\(/);
    expect(main).toMatch(/\} else if \(!noHostDasPautas\) \{\s+buscarVersaoNova\(\{ caminho: window\.location\.pathname \}\);\s+\}/);
  });
});
