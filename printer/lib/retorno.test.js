import { describe, it, expect } from "vitest";
import { instaladorDaVersao, scriptDeRetorno, decidirAoAbrir, ESPERA_RETORNO_S, ARQUIVO_ANTERIOR, ARQUIVO_OK } from "./retorno.js";

const D = "a".repeat(64);
const release = {
  assets: [
    { name: "KoraPrinter-Setup-1.6.0.exe.blockmap", browser_download_url: "https://github.com/x/y/releases/download/kora-printer-v1.6.0/KoraPrinter-Setup-1.6.0.exe.blockmap", digest: `sha256:${D}` },
    { name: "KoraPrinter-Setup-1.6.0.exe", browser_download_url: "https://github.com/x/y/releases/download/kora-printer-v1.6.0/KoraPrinter-Setup-1.6.0.exe", digest: `sha256:${D.toUpperCase()}` },
  ],
};

describe("instaladorDaVersao", () => {
  it("acha o instalador da versão, com link do GitHub e digital", () => {
    expect(instaladorDaVersao(release, "1.6.0")).toEqual({
      link: "https://github.com/x/y/releases/download/kora-printer-v1.6.0/KoraPrinter-Setup-1.6.0.exe",
      digital: D,
    });
  });
  it("sem digital, link fora do GitHub ou versão estranha, nada", () => {
    expect(instaladorDaVersao({ assets: [{ ...release.assets[1], digest: "" }] }, "1.6.0")).toBeNull();
    expect(instaladorDaVersao({ assets: [{ ...release.assets[1], browser_download_url: "https://exemplo.com/a.exe" }] }, "1.6.0")).toBeNull();
    expect(instaladorDaVersao(release, "1.6.0 & del")).toBeNull();
    expect(instaladorDaVersao(null, "1.6.0")).toBeNull();
  });
});

describe("scriptDeRetorno", () => {
  it("espera, sai se a versão nova confirmou, senão reinstala a anterior", () => {
    const s = scriptDeRetorno();
    expect(s).toContain(`timeout /t ${ESPERA_RETORNO_S} /nobreak`);
    expect(s).toContain(`if exist "%~dp0${ARQUIVO_OK}" exit /b 0`);
    expect(s).toContain(`"%~dp0${ARQUIVO_ANTERIOR}" /S --force-run`);
    expect(s).toMatch(/\r\n/);
  });
  it("não leva caminho de fora: só o da própria pasta", () => {
    expect(scriptDeRetorno()).not.toMatch(/[A-Z]:\\/);
  });
});

describe("decidirAoAbrir", () => {
  const marca = { anterior: "1.6.0", nova: "1.7.0" };
  it("sem marca, nada a fazer", () => {
    expect(decidirAoAbrir(null, "1.7.0")).toEqual({ acao: "nada" });
  });
  it("abriu a versão nova: confirma", () => {
    expect(decidirAoAbrir(marca, "1.7.0")).toEqual({ acao: "confirmar" });
  });
  it("voltou para a anterior: avisa em português", () => {
    expect(decidirAoAbrir(marca, "1.6.0")).toEqual({
      acao: "voltou",
      aviso: "A versão 1.7.0 não abriu, e o Kora Printer voltou para a versão 1.6.0. Tudo segue funcionando.",
    });
  });
  it("marca de outra história: só limpa", () => {
    expect(decidirAoAbrir(marca, "1.8.0")).toEqual({ acao: "limpar" });
    expect(decidirAoAbrir({ lixo: 1 }, "1.8.0")).toEqual({ acao: "limpar" });
  });
});
