// Ponte estreita entre a janela e o processo principal: só estas ações.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("koraPrinter", {
  aoMudarEstado: (fn) => ipcRenderer.on("estado", (_e, dados) => fn(dados)),
  aoPedirTeste: (fn) => ipcRenderer.on("pedir-teste", () => fn()),
  estadoAgora: () => ipcRenderer.invoke("estado-agora"),
  imprimirTeste: (nome) => ipcRenderer.invoke("imprimir-teste", nome),
  reimprimir: (id) => ipcRenderer.invoke("reimprimir", id),
  tentarDeNovo: () => ipcRenderer.invoke("tentar-de-novo"),
  abrirComWindows: (ligar) => ipcRenderer.invoke("abrir-com-windows", ligar),
  baixarVersao: () => ipcRenderer.invoke("baixar-versao"),
  procurarVersao: () => ipcRenderer.invoke("procurar-versao"),
  codigoPareamento: () => ipcRenderer.invoke("codigo-pareamento"),
  trocarChave: () => ipcRenderer.invoke("trocar-chave"),
  liberarFirewall: () => ipcRenderer.invoke("liberar-firewall"),
  editorImpressao: () => ipcRenderer.invoke("editor-impressao"),
  salvarImpressao: (config) => ipcRenderer.invoke("salvar-impressao", config),
});
