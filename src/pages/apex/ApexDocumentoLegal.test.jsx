// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import ApexTermosPage from "./ApexTermosPage";
import ApexPrivacidadePage from "./ApexPrivacidadePage";
import ApexRodape from "./ApexRodape";
import EtapaConta from "./comecar/EtapaConta";
import { TERMOS_DE_USO, POLITICA_DE_PRIVACIDADE, camposPendentes } from "@/features/apex/regras/documentosLegais";

describe("páginas de termos de uso e de privacidade", () => {
  it.each([
    ["termos", ApexTermosPage, TERMOS_DE_USO],
    ["privacidade", ApexPrivacidadePage, POLITICA_DE_PRIVACIDADE],
  ])("%s mostra o título, o índice e cada seção", (_nome, Pagina, documento) => {
    render(<Pagina />);
    expect(screen.getByRole("heading", { level: 1, name: documento.titulo })).toBeInTheDocument();
    const secoes = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(secoes).toEqual(documento.secoes.map((s) => s.titulo));
    const indice = screen.getByRole("navigation", { name: "Nesta página" });
    expect(indice.querySelectorAll("a")).toHaveLength(documento.secoes.length);
    expect(document.title).toBe(`${documento.titulo} · Kora`);
  });

  it("enquanto falta dado da empresa, avisa que está em revisão e destaca o campo", () => {
    render(<ApexTermosPage />);
    if (camposPendentes().length > 0) {
      expect(screen.getByRole("note")).toHaveTextContent("ainda não vale");
      expect(document.querySelectorAll("mark.apex-legal__pendente").length).toBeGreaterThan(0);
    } else {
      expect(screen.queryByRole("note")).toBeNull();
      expect(document.querySelector("mark.apex-legal__pendente")).toBeNull();
    }
  });

  it("tem a saída de volta ao site e o link para o outro documento", () => {
    render(<ApexPrivacidadePage />);
    for (const link of screen.getAllByRole("link", { name: /voltar ao site/i })) expect(link).toHaveAttribute("href", "/");
    expect(screen.getAllByRole("link", { name: "Termos de uso" })[0]).toHaveAttribute("href", "/termos");
  });

  it("o rodapé do site leva aos dois documentos", () => {
    render(<ApexRodape />);
    expect(screen.getByRole("link", { name: "Termos de uso" })).toHaveAttribute("href", "/termos");
    expect(screen.getByRole("link", { name: "Política de privacidade" })).toHaveAttribute("href", "/privacidade");
  });

  it("o cadastro mostra os dois documentos antes de criar a conta", () => {
    render(<EtapaConta enviando={false} aoCriarConta={() => ({ ok: true })} />);
    expect(screen.getByRole("link", { name: "Termos de uso" })).toHaveAttribute("href", "/termos");
    expect(screen.getByRole("link", { name: "Política de privacidade" })).toHaveAttribute("href", "/privacidade");
  });
});
