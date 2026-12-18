import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import {
  decodificarArquivo,
  detectarSeparador,
  parsearCSV,
  normalizarTexto,
  normalizarCabecalho,
  normalizarTelefone,
  parsearPrecoBR,
  parsearBooleanoBR,
  validarPlanilhaProdutos,
  validarPlanilhaClientes,
  validarPlanilhaEstoque,
  montarCSVProdutos,
  montarCSVClientes,
  montarCSVEstoque,
  gerarModeloCSV,
  gerarModeloClientesCSV,
  gerarModeloEstoqueCSV,
  COLUNAS_MODELO,
} from "./planilha";

describe("decodificarArquivo", () => {
  it("lê UTF-8 com acento", () => {
    const buf = new TextEncoder().encode("Pão de queijo");
    expect(decodificarArquivo(buf)).toBe("Pão de queijo");
  });

  it("cai pro Windows-1252 quando o UTF-8 é inválido (Excel BR)", () => {
    // "Pão" em Windows-1252: P=0x50, ã=0xE3, o=0x6F — 0xE3 sozinho é UTF-8 inválido
    const buf = new Uint8Array([0x50, 0xe3, 0x6f]);
    expect(decodificarArquivo(buf)).toBe("Pão");
  });
});

describe("detectarSeparador", () => {
  it("prefere ; (Excel pt-BR)", () => {
    expect(detectarSeparador("nome;preco\na;1")).toBe(";");
  });
  it("usa , quando não há ;", () => {
    expect(detectarSeparador("nome,preco\na,1")).toBe(",");
  });
  it("cai pra tab sem ; nem ,", () => {
    expect(detectarSeparador("nome\tpreco")).toBe("\t");
  });
});

describe("parsearCSV", () => {
  it("separa células e linhas, ignorando vazias", () => {
    expect(parsearCSV("a;b\n1;2\n\n3;4\n")).toEqual([["a", "b"], ["1", "2"], ["3", "4"]]);
  });
  it("respeita aspas com separador dentro", () => {
    expect(parsearCSV('nome;obs\n"X; grande";ok')).toEqual([["nome", "obs"], ["X; grande", "ok"]]);
  });
  it("desescapa aspas duplas", () => {
    expect(parsearCSV('a\n"diz ""oi"""')).toEqual([["a"], ['diz "oi"']]);
  });
  it("aceita CRLF do Windows e BOM", () => {
    expect(parsearCSV("﻿a;b\r\n1;2")).toEqual([["a", "b"], ["1", "2"]]);
  });
});

describe("normalizarTexto / normalizarCabecalho", () => {
  it("tira acento, caixa e espaços duplicados", () => {
    expect(normalizarTexto("  Pão  de   Queijo ")).toBe("pao de queijo");
  });
  it("cabeçalho casa Preço/preco/PREÇO", () => {
    expect(normalizarCabecalho("Preço")).toBe("preco");
    expect(normalizarCabecalho(" PRECO ")).toBe("preco");
  });
});

describe("parsearPrecoBR", () => {
  it.each([
    ["24,90", 24.9],
    ["R$ 24,90", 24.9],
    ["1.234,56", 1234.56],
    ["24.90", 24.9],
    ["1.234", 1234],
    ["9", 9],
    [24.9, 24.9],
  ])("entende %s → %s", (entrada, esperado) => {
    expect(parsearPrecoBR(entrada)).toBe(esperado);
  });

  it.each([["abc"], [""], ["12,34,56"], [null]])("rejeita %s", (entrada) => {
    expect(parsearPrecoBR(entrada)).toBeNull();
  });

  it("aceita valor exatamente no teto de magnitude (1.000.000)", () => {
    expect(parsearPrecoBR("1000000")).toBe(1_000_000);
    expect(parsearPrecoBR(1_000_000)).toBe(1_000_000);
  });

  it("rejeita valor acima do teto de magnitude, provável erro de digitação/planilha corrompida", () => {
    expect(parsearPrecoBR("1000000,01")).toBeNull();
    expect(parsearPrecoBR("999999999999")).toBeNull();
    expect(parsearPrecoBR(999999999999)).toBeNull();
  });

  it("valor normal dentro do teto continua passando", () => {
    expect(parsearPrecoBR("24,90")).toBe(24.9);
  });
});

describe("parsearBooleanoBR", () => {
  it.each([["sim", true], ["Não", false], ["S", true], ["n", false], ["1", true], ["0", false]])(
    "%s → %s",
    (entrada, esperado) => expect(parsearBooleanoBR(entrada)).toBe(esperado)
  );
  it("vazio usa o padrão", () => {
    expect(parsearBooleanoBR("", true)).toBe(true);
    expect(parsearBooleanoBR("", false)).toBe(false);
  });
  it("não reconhecido → null (vira aviso, não erro)", () => {
    expect(parsearBooleanoBR("talvez")).toBeNull();
  });
});

describe("validarPlanilhaProdutos", () => {
  const cabecalho = "nome;preco;categoria;ativo;unidade";

  it("caminho feliz com dinheiro pt-BR e acento", () => {
    const r = validarPlanilhaProdutos(`${cabecalho}\nPão na chapa;R$ 8,50;Cafés;sim;un`);
    expect(r.erros).toEqual([]);
    expect(r.produtos).toEqual([
      { linha: 2, nome: "Pão na chapa", preco: 8.5, categoria: "Cafés", ativo: true, unidade: "un" },
    ]);
  });

  // Decisão 037: o produto não tem mais emoji. Um export antigo, com a coluna
  // emoji, continua importando: a coluna é ignorada.
  it("planilha antiga com a coluna emoji importa e ignora o emoji", () => {
    const r = validarPlanilhaProdutos("nome;preco;categoria;emoji;ativo;unidade\nPão na chapa;R$ 8,50;Cafés;🍞;sim;un");
    expect(r.erros).toEqual([]);
    expect(r.produtos).toEqual([
      { linha: 2, nome: "Pão na chapa", preco: 8.5, categoria: "Cafés", ativo: true, unidade: "un" },
    ]);
  });

  it("cabeçalho tolerante (Preço, ordem trocada) e opcionais com default", () => {
    const r = validarPlanilhaProdutos("Categoria;Nome;Preço\nBebidas;Suco;9,00");
    expect(r.erros).toEqual([]);
    // Coluna unidade ausente ⇒ null ("não informado"), não "un" — assim um
    // import mínimo não sobrescreve a unidade já cadastrada. O default "un"
    // é aplicado no CREATE (paraPayloadProduto), não aqui.
    expect(r.produtos[0]).toMatchObject({ nome: "Suco", preco: 9, categoria: "Bebidas", ativo: true, unidade: null });
  });

  it("aponta erro por linha, com número visível do Excel, sem derrubar as boas", () => {
    const r = validarPlanilhaProdutos(`${cabecalho}\nBom;10,00;Pratos;;;\n;5,00;Pratos;;;\nSem preço;abc;Pratos;;;`);
    expect(r.produtos).toHaveLength(1);
    expect(r.erros).toEqual([
      { linha: 3, mensagem: "Nome do produto vazio." },
      { linha: 4, mensagem: 'Preço "abc" não é um valor válido (use 24,90).' },
    ]);
  });

  it("preço zero ou negativo é bloqueante", () => {
    const r = validarPlanilhaProdutos(`${cabecalho}\nGrátis;0;Pratos;;;`);
    expect(r.erros[0].mensagem).toMatch(/maior que zero/);
  });

  it("duplicado no arquivo: vale a última linha, com aviso", () => {
    const r = validarPlanilhaProdutos(`${cabecalho}\nCafé;5,00;Cafés;;;\ncafe;6,00;Cafés;;;`);
    expect(r.produtos).toHaveLength(1);
    expect(r.produtos[0].preco).toBe(6);
    expect(r.avisos[0].mensagem).toMatch(/mais de uma vez/);
  });

  it("cabeçalho sem coluna obrigatória explica qual falta", () => {
    const r = validarPlanilhaProdutos("nome;emoji\nX;🍔");
    expect(r.produtos).toEqual([]);
    expect(r.erros[0].mensagem).toMatch(/preco, categoria/);
  });

  it("arquivo vazio", () => {
    expect(validarPlanilhaProdutos("").erros[0].mensagem).toMatch(/vazio/);
  });

  it("preço absurdo (acima do teto de magnitude) é rejeitado com mensagem clara, sem derrubar as boas", () => {
    const r = validarPlanilhaProdutos(`${cabecalho}\nBom;10,00;Pratos;;\nAbsurdo;999999999999;Pratos;;`);
    expect(r.produtos).toHaveLength(1);
    expect(r.produtos[0].nome).toBe("Bom");
    expect(r.erros[0].mensagem).toMatch(/não é um valor válido/);
  });
});

describe("montarCSVProdutos / gerarModeloCSV (portabilidade)", () => {
  it("export reimporta sem editar nada (round-trip)", () => {
    const csv = montarCSVProdutos([
      { name: "X-Salada", price: 24.9, category: "Lanches", emoji: "🍔", active: true, unidade_estoque: "un" },
      { name: "Item; com separador", price: 7, category: "Pratos", active: false },
    ]);
    const r = validarPlanilhaProdutos(csv);
    expect(r.erros).toEqual([]);
    expect(r.produtos).toEqual([
      { linha: 2, nome: "X-Salada", preco: 24.9, categoria: "Lanches", ativo: true, unidade: "un" },
      { linha: 3, nome: "Item; com separador", preco: 7, categoria: "Pratos", ativo: false, unidade: "un" },
    ]);
  });

  it("modelo é válido por construção", () => {
    const r = validarPlanilhaProdutos(gerarModeloCSV());
    expect(r.erros).toEqual([]);
    expect(r.produtos).toHaveLength(2);
  });
});

describe("montarCSVProdutos, proteção contra CSV injection (I1)", () => {
  it.each(["=", "+", "-", "@", "\t", "\r"])(
    "prefixa com aspa simples quando o nome começa com %j (fórmula em Excel/Sheets)",
    (charPerigoso) => {
      const nomePerigoso = `${charPerigoso}cmd|'/C calc'!A1`;
      const csv = montarCSVProdutos([{ name: nomePerigoso, price: 10, category: "Pratos" }]);
      const linhaProduto = csv.split("\r\n")[1];
      const celulaNome = linhaProduto.split(";")[0].replace(/^"|"$/g, "");
      expect(celulaNome.startsWith("'" + charPerigoso)).toBe(true);
    }
  );

  it("valor normal (sem caractere perigoso no início) não é alterado", () => {
    const csv = montarCSVProdutos([{ name: "X-Salada", price: 10, category: "Pratos" }]);
    expect(csv).toContain("X-Salada");
    expect(csv).not.toContain("'X-Salada");
  });

  it("caractere perigoso no meio do nome (não no início) não é prefixado", () => {
    const csv = montarCSVProdutos([{ name: "Combo=Duplo", price: 10, category: "Pratos" }]);
    expect(parsearCSV(csv)[1][0]).toBe("Combo=Duplo");
  });

  it("continua escapando aspas/separador/quebra de linha normalmente, mesmo com prefixo de proteção", () => {
    const csv = montarCSVProdutos([{ name: '=diz "oi"; ok', price: 10, category: "Pratos" }]);
    const linhaProduto = csv.split("\r\n")[1];
    // prefixo ' + aspas internas dobradas + célula entre aspas por ter ; e "
    expect(linhaProduto).toContain('"\'=diz ""oi""; ok"');
  });

  // Decisão 037: o export não leva mais o emoji, mesmo que o produto ainda o
  // tenha no banco (o valor antigo fica lá, sem uso).
  it("export não tem coluna emoji, nem com o produto tendo emoji no banco", () => {
    const csv = montarCSVProdutos([{ name: "X", price: 10, category: "Pratos", emoji: "🍔" }]);
    expect(csv).not.toContain("emoji");
    expect(csv).not.toContain("🍔");
    expect(parsearCSV(csv)[1].length).toBe(COLUNAS_MODELO.length);
  });

  it("unidade_estoque com caractere de fórmula é neutralizada", () => {
    const csv = montarCSVProdutos([
      { name: "X", price: 10, category: "Pratos", unidade_estoque: "=cmd" },
    ]);
    const colunaUnidade = csv.split("\r\n")[1].split(";")[COLUNAS_MODELO.indexOf("unidade")].replace(/^"|"$/g, "");
    expect(colunaUnidade.startsWith("'=")).toBe(true);
  });
});

describe("aliases de cabeçalho (export cru de outros PDVs)", () => {
  it("produtos: Produto/Valor/Grupo entram sem renomear coluna", () => {
    const r = validarPlanilhaProdutos("Produto;Valor;Grupo\nX-Bacon;27,90;Lanches");
    expect(r.erros).toEqual([]);
    expect(r.produtos[0]).toMatchObject({ nome: "X-Bacon", preco: 27.9, categoria: "Lanches" });
  });

  it("coluna exata do modelo ganha do apelido quando as duas existem", () => {
    const r = validarPlanilhaProdutos("nome;produto;preco;categoria\nCerto;Errado;10,00;Pratos");
    expect(r.produtos[0].nome).toBe("Certo");
  });
});

describe("normalizarTelefone", () => {
  it.each([
    ["(51) 99999-0001", "51999990001"],
    ["+55 51 9 9999-0001", "5551999990001"],
    ["51999990001", "51999990001"],
    ["", ""],
    [null, ""],
  ])("%s → %s", (entrada, esperado) => {
    expect(normalizarTelefone(entrada)).toBe(esperado);
  });
});

describe("validarPlanilhaClientes", () => {
  const cabecalho = "nome;telefone;endereco;observacoes";

  it("caminho feliz, telefone normalizado pra só dígitos", () => {
    const r = validarPlanilhaClientes(`${cabecalho}\nAna Souza;(51) 99999-0001;Rua A, 1;Fiado ok`);
    expect(r.erros).toEqual([]);
    expect(r.clientes).toEqual([
      { linha: 2, nome: "Ana Souza", telefone: "51999990001", endereco: "Rua A, 1", observacoes: "Fiado ok" },
    ]);
  });

  it("aliases: Cliente/Celular casam com nome/telefone", () => {
    const r = validarPlanilhaClientes("Cliente;Celular\nCarlos;51 98888-0002");
    expect(r.erros).toEqual([]);
    expect(r.clientes[0]).toMatchObject({ nome: "Carlos", telefone: "51988880002" });
  });

  it("nome e telefone vazios ou telefone curto são erros por linha", () => {
    const r = validarPlanilhaClientes(`${cabecalho}\n;51 99999-0001;;\nSem fone;;;\nFone curto;123;;`);
    expect(r.clientes).toEqual([]);
    expect(r.erros).toEqual([
      { linha: 2, mensagem: "Nome do cliente vazio." },
      { linha: 3, mensagem: "Telefone vazio, é o contato mínimo pra fiado e delivery." },
      { linha: 4, mensagem: 'Telefone "123" não parece válido (use DDD + número).' },
    ]);
  });

  it("telefone duplicado no arquivo: vale a última linha, com aviso", () => {
    const r = validarPlanilhaClientes(`${cabecalho}\nAna;51999990001;;\nAna Souza;(51)99999-0001;;`);
    expect(r.clientes).toHaveLength(1);
    expect(r.clientes[0].nome).toBe("Ana Souza");
    expect(r.avisos[0].mensagem).toMatch(/mais de uma vez/);
  });

  it("export reimporta sem editar nada (round-trip) e modelo é válido", () => {
    const csv = montarCSVClientes([
      { nome: "Ana; Souza", telefone: "51 99999-0001", endereco: "Rua A", observacoes: null },
    ]);
    const r = validarPlanilhaClientes(csv);
    expect(r.erros).toEqual([]);
    expect(r.clientes[0]).toMatchObject({ nome: "Ana; Souza", telefone: "51999990001", endereco: "Rua A" });
    expect(validarPlanilhaClientes(gerarModeloClientesCSV()).erros).toEqual([]);
  });
});

describe("validarPlanilhaEstoque", () => {
  const cabecalho = "produto;quantidade;minimo";

  it("caminho feliz, quantidade decimal pt-BR e mínimo vazio vira null", () => {
    const r = validarPlanilhaEstoque(`${cabecalho}\nX-Salada;30;10\nSuco;2,5;`);
    expect(r.erros).toEqual([]);
    expect(r.itens).toEqual([
      { linha: 2, produto: "X-Salada", quantidade: 30, minimo: 10 },
      { linha: 3, produto: "Suco", quantidade: 2.5, minimo: null },
    ]);
  });

  it("quantidade inválida/negativa e mínimo inválido são erros por linha", () => {
    const r = validarPlanilhaEstoque(`${cabecalho}\nA;abc;\nB;10;xyz`);
    expect(r.itens).toEqual([]);
    expect(r.erros[0].mensagem).toMatch(/não é um número válido/);
    expect(r.erros[1].mensagem).toMatch(/Mínimo "xyz"/);
  });

  it("aliases: Item/Qtd/Estoque mínimo casam com o modelo", () => {
    const r = validarPlanilhaEstoque("Item;Qtd;Estoque mínimo\nCafé;12;4");
    expect(r.erros).toEqual([]);
    expect(r.itens[0]).toMatchObject({ produto: "Café", quantidade: 12, minimo: 4 });
  });

  it("produto duplicado no arquivo: vale a última linha, com aviso", () => {
    const r = validarPlanilhaEstoque(`${cabecalho}\nCafé;5;\ncafe;8;`);
    expect(r.itens).toHaveLength(1);
    expect(r.itens[0].quantidade).toBe(8);
    expect(r.avisos[0].mensagem).toMatch(/mais de uma vez/);
  });

  it("export reimporta sem editar nada (round-trip) e modelo é válido", () => {
    const csv = montarCSVEstoque([{ produto: "X-Salada", quantidade: 2.5, minimo: 10 }]);
    const r = validarPlanilhaEstoque(csv);
    expect(r.erros).toEqual([]);
    expect(r.itens[0]).toMatchObject({ produto: "X-Salada", quantidade: 2.5, minimo: 10 });
    expect(validarPlanilhaEstoque(gerarModeloEstoqueCSV()).erros).toEqual([]);
  });

  it("quantidade absurda (acima do teto de magnitude) é rejeitada com mensagem clara", () => {
    const r = validarPlanilhaEstoque(`${cabecalho}\nX-Salada;999999999999;`);
    expect(r.itens).toEqual([]);
    expect(r.erros[0].mensagem).toMatch(/não é um número válido/);
  });

  it("quantidade exatamente no teto (1.000.000) é aceita", () => {
    const r = validarPlanilhaEstoque(`${cabecalho}\nX-Salada;1000000;`);
    expect(r.erros).toEqual([]);
    expect(r.itens[0].quantidade).toBe(1_000_000);
  });
});

// Teste de intrusão (frente XSS): "Fórmula de planilha plantada pelo cliente
// anônimo no CSV de Exportar clientes, por um CR solto no nome ou no
// endereço". O cliente do delivery grava o nome e o endereço direto pelo
// banco, e um CR no meio do texto saía cru, fora de aspas: o leitor de
// planilha abria ali uma linha nova começando com fórmula. A conferência é
// feita lendo o arquivo com um leitor de planilha de verdade (o SheetJS que o
// projeto já usa), e não olhando o prefixo do texto.
describe("CSV exportado não vira fórmula na planilha de quem abre", () => {
  const HYPERLINK = "=HYPERLINK(CHAR(104)&CHAR(116)&CHAR(116)&CHAR(112)&CHAR(58)&CHAR(47)&CHAR(47)&CHAR(120)&B3)";
  const DDE = "=cmd|' /C calc'!A0";
  const CARGAS = [
    `Ana\r${HYPERLINK}`,
    `Rua X 10\r${DDE}`,
    "Ana\r=1+1",
    "\r=1+1",
    "Ana,=1+1,",
    `Ana,${DDE},`,
    " =1+1",
    "\t=1+1",
    "\n=1+1",
    "  \r\n+1+1",
    "Ana\n=1+1",
    "Ana\r\n@SUM(1,1)",
    "Ana\r\n\r\n -1+1",
    'Ana\r=1+1 "citado"',
    "=1+1",
    "+1+1",
    "-1+1",
    "@SUM(1,1)",
    "Ana\r;=1+1",
    'Ana\r";=1+1',
    "Ana\r1;=1+1",
    "Ana\r,=1+1",
    "Ana\n1\t @SUM(1,1)",
  ];

  /** Células com fórmula lidas pelo SheetJS, separando por `separador`. */
  function formulas(csv, separador) {
    const wb = XLSX.read(csv.replace(/^\uFEFF/, ""), { type: "string", FS: separador });
    const ws = wb.Sheets[wb.SheetNames[0]];
    return Object.entries(ws).filter(([k, c]) => !k.startsWith("!") && c.f).map(([k, c]) => `${k}: ${c.f}`);
  }

  /**
   * Leitor que respeita aspas, mas parte a linha em toda quebra, mesmo dentro
   * de aspas, e esquece que estava entre aspas na linha nova (a célula que vira
   * várias linhas). Nenhuma célula lida assim, separando por ";", "," ou tab,
   * pode começar com fórmula.
   */
  function celulasDoLeitorQuePerdeAspas(csv, separador) {
    const celulas = [];
    let atual = "";
    let entreAspas = false;
    const texto = csv.replace(/^\uFEFF/, "");
    for (let i = 0; i < texto.length; i++) {
      const c = texto[i];
      if (c === '"') {
        if (entreAspas && texto[i + 1] === '"') { atual += '"'; i++; } else entreAspas = !entreAspas;
      } else if (c === "\r" || c === "\n") {
        celulas.push(atual); atual = ""; entreAspas = false;
      } else if (c === separador && !entreAspas) {
        celulas.push(atual); atual = "";
      } else atual += c;
    }
    celulas.push(atual);
    return celulas;
  }

  function linhasQueComecamComFormula(csv) {
    return [";", ",", "\t"].flatMap((sep) => celulasDoLeitorQuePerdeAspas(csv, sep))
      .filter((celula) => /^\s*[=+\-@]/.test(celula));
  }

  const EXPORTADORES = {
    clientes: () => montarCSVClientes(CARGAS.map((c) => ({ nome: c, telefone: "51999970001", endereco: c, observacoes: c }))),
    produtos: () => montarCSVProdutos(CARGAS.map((c) => ({ name: c, price: 10, category: c, unidade_estoque: c }))),
    estoque: () => montarCSVEstoque(CARGAS.map((c) => ({ produto: c, quantidade: 1, minimo: 2 }))),
  };

  it.each(Object.keys(EXPORTADORES))("%s: zero fórmula lendo com ponto e vírgula e com vírgula", (tipo) => {
    const csv = EXPORTADORES[tipo]();
    expect(formulas(csv, ";")).toEqual([]);
    expect(formulas(csv, ",")).toEqual([]);
  });

  it.each(Object.keys(EXPORTADORES))("%s: nenhuma linha do arquivo começa com fórmula, nem dentro de célula com quebra", (tipo) => {
    expect(linhasQueComecamComFormula(EXPORTADORES[tipo]())).toEqual([]);
  });

  it("as linhas exatas do banco do teste de intrusão não geram fórmula", () => {
    const linhas = [
      { nome: `Ana\r${HYPERLINK}`, telefone: "51999970001", endereco: `Rua X 10\r${DDE}`, observacoes: null },
      { nome: "Bruno Vizinho", telefone: "51988880000", endereco: "Rua Y 20", observacoes: null },
    ];
    const csv = montarCSVClientes(linhas);
    expect(formulas(csv, ";")).toEqual([]);
    expect(formulas(csv, ",")).toEqual([]);
    // Lido com ";", cada cliente continua numa linha só da planilha.
    const ws = XLSX.read(csv.replace(/^\uFEFF/, ""), { type: "string", FS: ";" }).Sheets.Sheet1;
    expect(XLSX.utils.decode_range(ws["!ref"]).e.r).toBe(2);
    expect(ws.A3.v).toBe("Bruno Vizinho");
  });

  it("o texto continua o mesmo na reimportação, só com a aspa simples de proteção", () => {
    const csv = montarCSVClientes([
      { nome: "Ana\r=1+1", telefone: "51999970001", endereco: "Rua A, 10\nfundos", observacoes: " =1+1" },
    ]);
    expect(parsearCSV(csv)[1]).toEqual(["Ana\r'=1+1", "51999970001", "Rua A, 10\nfundos", "' =1+1"]);
  });
});
