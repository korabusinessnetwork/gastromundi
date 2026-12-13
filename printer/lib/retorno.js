// Volta para a versão anterior quando a nova não abre (P-12 da revisão de
// 2026-12). Regras puras, sem Electron nem disco, por isso com teste.
//
// Como funciona, na hora de atualizar (main.js):
// 1. baixa também o instalador da versão que está rodando, conferido pela
//    digital do GitHub, e guarda na pasta do Kora Printer;
// 2. grava a marca { anterior, nova } e apaga a confirmação antiga;
// 3. instala a nova e deixa um vigia (script do Windows) esperando;
// 4. a versão nova, ao abrir, grava a confirmação; sem ela no prazo, o vigia
//    reinstala a anterior, que ao abrir avisa o que aconteceu.

import { linkDeAtualizacaoConfiavel, versaoValida } from "./estado.js";

export const ESPERA_RETORNO_S = 180;
// Nomes fixos: nada que vem da internet entra no caminho do que é executado.
export const ARQUIVO_ANTERIOR = "KoraPrinter-Setup-anterior.exe";
export const ARQUIVO_OK = "atualizacao-ok";
export const ARQUIVO_MARCA = "atualizacao.json";
export const ARQUIVO_VIGIA = "voltar-versao.cmd";

/** Link e digital do instalador de uma versão, lidos do Release no GitHub. */
export function instaladorDaVersao(release, versao) {
  if (!versaoValida(versao)) return null;
  const nome = `KoraPrinter-Setup-${versao}.exe`;
  const assets = Array.isArray(release?.assets) ? release.assets : [];
  const asset = assets.find((a) => a?.name === nome);
  const link = String(asset?.browser_download_url ?? "");
  const m = /^sha256:([0-9a-f]{64})$/i.exec(String(asset?.digest ?? ""));
  if (!m || !linkDeAtualizacaoConfiavel(link)) return null;
  return { link, digital: m[1].toLowerCase() };
}

/** O vigia: espera, e sem a confirmação da versão nova reinstala a anterior. */
export function scriptDeRetorno() {
  return [
    "@echo off",
    `timeout /t ${ESPERA_RETORNO_S} /nobreak >nul`,
    `if exist "%~dp0${ARQUIVO_OK}" exit /b 0`,
    `if not exist "%~dp0${ARQUIVO_ANTERIOR}" exit /b 0`,
    `"%~dp0${ARQUIVO_ANTERIOR}" /S --force-run`,
    "",
  ].join("\r\n");
}

/** O que fazer ao abrir, conforme a marca deixada pela atualização. */
export function decidirAoAbrir(marca, versaoAtual) {
  if (!marca) return { acao: "nada" };
  if (marca.nova && marca.nova === versaoAtual) return { acao: "confirmar" };
  if (marca.anterior && marca.anterior === versaoAtual && versaoValida(marca.nova)) {
    return {
      acao: "voltou",
      aviso: `A versão ${marca.nova} não abriu, e o Kora Printer voltou para a versão ${marca.anterior}. Tudo segue funcionando.`,
    };
  }
  return { acao: "limpar" };
}
