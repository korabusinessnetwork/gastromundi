# Raio-x da nota fiscal, os achados confirmados (2026-12-20)

Cada achado foi confirmado por um verificador adversarial independente. A gravidade é a ajustada por ele.

## C-1, Nota em contingência sai sem dhCont e sem xJust, e toda nota de contingência será recusada sem ninguém saber

- Gravidade: critico. Tipo: conformidade. Impede emitir: sim. Quem resolve: codigo. Esforço: medio.
- Arquivos: src/features/fiscal/regras/nfceXml.js, supabase/functions/emitir-nfce/index.ts, src/features/fiscal/regras/nfceContingenciaDecisao.js, src/features/fiscal/regras/decidirDesfechoReenvio.js, supabase/functions/reenviar-nfce/index.ts

**O que acontece.** O grupo ide do XML é igual para emissão normal e para contingência. Quando tpEmis é 9, faltam a data e hora de entrada em contingência (dhCont) e a justificativa (xJust). A SEFAZ recusa a nota de contingência sem esses campos. Além disso, a rejeição na hora da emissão em contingência vira 'pendente' e o operador lê que a nota 'será transmitida quando a SEFAZ voltar'. Depois, o reenvio a marca como rejeitada em silêncio, e não existe caminho para corrigir e retransmitir a mesma nota.

**Para quem usa.** No dia em que a SEFAZ cair, cada cliente leva um cupom de contingência que nunca vira nota válida. O caixa vê 'emitida em contingência', a lista de notas mostra 'Pendente' e depois 'Rejeitada', e ninguém recebe aviso. O estabelecimento acha que está em dia e acumula vendas sem documento fiscal.

**Evidência.** src/features/fiscal/regras/nfceXml.js:345-369 monta o ide sem dhCont nem xJust para qualquer tpEmis. Um grep por dhCont e xJust só acha o evento de cancelamento e a inutilização. Sonda rodada numa worktree: montarXmlNfce com tpEmis 9 gera '<ide>...<tpEmis>9</tpEmis>...<verProc>GastroMundi</verProc></ide>' e imprime 'tem dhCont: false tem xJust: false'. A emitir-nfce também não acrescenta os campos (montarEntradaXml, index.ts:839-878). decidirDesfechoEmissao (nfceContingenciaDecisao.js:201-211) devolve 'pendente' para tpEmis 9 não autorizada, qualquer que seja o cStat; sonda com cStat 539 deu {status:'pendente', motivo:'sefaz_indisponivel'}. O reenvio marca rejeitada (decidirDesfechoReenvio.js:95-106) e nunca reassina (reenviar-nfce/index.ts:7-8). Norma: a rejeição 557, 'A Justificativa de entrada em contingência deve ser informada', vale quando tpEmis é diferente de 1, e dhCont e xJust passam a ser obrigatórios (fontes secundárias: buscadorncm.com.br/nfe/rejeicoes/557 e oobj.com.br/bc/rejeicao-557-como-resolver). Confirmar no MOC 7.0, regras do grupo B.

**Correção sugerida.** Em montarEntradaXml, quando tpEmis for 9, mandar dhCont (contingencia_desde do estabelecimento ou o instante da primeira falha da emissão) e um xJust fixo de 15 a 256 caracteres, por exemplo 'SEFAZ indisponivel, emissao em contingencia offline'. Teste puro em nfceXml.test.js. Tratar a rejeição de nota de contingência como 'corrigir e retransmitir a mesma nota' (mesmo número, cNF e dhEmi, assinada de novo), em vez de desfecho final, e avisar o gerente quando uma contingência for recusada.

**Verificação.** Código conferido. nfceXml.js:347-369 monta o ide igual para qualquer tpEmis, sem dhCont nem xJust; grep em src e supabase/functions só acha xJust no evento de cancelamento e na inutilização. Sonda numa worktree própria: montarXmlNfce com tpEmis 9 gerou '<ide>...<tpEmis>9</tpEmis>...<verProc>GastroMundi</verProc></ide>', 'tem dhCont: false tem xJust: false'. montarEntradaXml (emitir-nfce/index.ts:839-878) não manda os campos. decidirDesfechoEmissao está em nfceContingenciaDecisao.js:84-95 (a linha 201-211 citada não existe, o arquivo tem 95 linhas); sonda: tpEmis 9 com cStat 539 e com cStat 557 devolvem {status:'pendente', contingencia:true, motivo:'sefaz_indisponivel'}. O banner do caixa (ModalCupomNfce.jsx:118-119) diz 'Será transmitida à SEFAZ automaticamente quando o serviço voltar'. Reenvio: decidirDesfechoReenvio com 557 devolve 'rejeitada' (linhas 95-106), e reenviar-nfce/index.ts:7-8 confirma que não reassina. Agravante que o achado não citou: com contingencia_ativa, decidirTpEmisInicial manda toda venda em tpEmis 9, e a saída da contingência só acontece com emissão autorizada (emitir-nfce/index.ts:517); como toda tpEmis 9 volta recusada, um único timeout de 12 s (nfceTransmissao.ts:38) deixa o estabelecimento preso em contingência, com todas as notas seguintes recusadas, e a reenviar-nfce não desliga a contingência. Norma: abri o leiaute oficial NF-e 4.00 (leiauteNFe_v4.00.xsd do pacote PL_009, cópia em raw.githubusercontent.com/nfephp-org/sped-nfe/master/schemes/PL_009_V4/), que diz no grupo dhCont/xJust 'Informar apenas para tpEmis diferente de 1', com xJust de 15 a 256 caracteres. O código da rejeição (557) vem só de fontes secundárias (buscadorncm, oobj, omie, alterdata), confirmar no MOC 7.0; o portal www.nfe.fazenda.gov.br não abre nesta sessão (host bloqueado).

## E-1, O QR Code sai com o ID do CSC com zeros à esquerda, e o esquema recusa toda nota emitida online

- Gravidade: critico. Tipo: bug. Impede emitir: sim. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: src/features/fiscal/regras/nfceQrCode.js, src/features/fiscal/regras/nfceQrCode.test.js, supabase/functions/emitir-nfce/index.ts

**O que acontece.** montarQrCodeNfce completa o idCSC com zeros até 6 dígitos ("1" vira "000001") e usa esse valor no parâmetro p e no hash. O leiaute do QR Code versão 2 só aceita o identificador sem zeros não significativos. Como o infNFeSupl faz parte do esquema da NF-e, a Sefaz recusa a nota inteira na validação de esquema (rejeição 225, código a confirmar no MOC). Só um idCSC de 100000 para cima escaparia. O próprio teste trava o formato errado. Ponto a favor de trocar de versão: a Receita Estadual do RS informa que a QR Code versão 3 (NT 2025.001) está em produção desde 01/09/2025 e que a versão 2 segue aceita por tempo indeterminado (confirmar). Na versão 3 online o QR é só chave, versão 3 e ambiente, sem CSC, e o único estabelecimento hoje não tem CSC.

**Para quem usa.** Com a emissão ligada, nenhuma nota seria autorizada: toda venda volta como nota recusada e cada tentativa gasta um número que depois precisa ser inutilizado.

**Evidência.** src/features/fiscal/regras/nfceQrCode.js:85-86 (idToken.padStart(6, "0")) e :184 no QR de contingência; nfceQrCode.test.js:33 espera "000001". Esquema PL_010_V1.30, leiauteNFe_v4.00.xsd:6707-6711, padrão QRCODE V2 ONLINE: ...\?p=([0-9]{34}(1|3|4)[0-9]{9})\|[2]\|[1-2]\|(0|[1-9]{1}([0-9]{1,5})?)\|[A-Fa-f0-9]{40}. Sonda: a nota 01_simples_102_troco.xml gerada com os módulos reais é inválida só pelo qrCode; trocando "|000001|" por "|1|" a mesma nota fica válida no esquema (lxml). Produção: tenant_fiscal_config.csc_id nulo e certificado sem CSC. Fontes da versão 3: https://atendimento.receita.rs.gov.br/01-09-2025-regras-de-validacao-da-nt-2025-001 (resultado de busca, página não aberta), https://www.avalara.com/br/pt/blog/2025/09/nt-qrcode-versao3-nfe-nfce.html, https://blog.tecnospeed.com.br/nota-tecnica-2025-001-nfc-e-qr-code/

**Correção sugerida.** Preferência: adotar a QR Code versão 3 para emissão online (p = chave|3|tpAmb), o que também tira a exigência do CSC da emissão online e destrava o estabelecimento sem pedir CSC à Sefaz. Alternativa mínima: tirar os zeros do idCSC no parâmetro e no hash. Nos dois casos, corrigir nfceQrCode.test.js e pôr na suíte uma validação do XML gerado contra o XSD oficial.

**Verificação.** Código: nfceQrCode.js:84-86 faz idToken.padStart(6, "0") e usa o valor no p e no hash; :184 repete no QR de contingência; nfceQrCode.test.js:33 espera "000001" e :39 calcula o hash com 000001. Esquema oficial (leiauteNFe_v4.00.xsd editado pela PROCERGS, que baixei do pacote nfelib 3.4.0 no PyPI; é mais novo que o PL_010_V1.30 citado, mas os padrões do qrCode são idênticos), padrão QRCODE V2 ONLINE: ...\|[2]\|[1-2]\|(0|[1-9]{1}([0-9]{1,5})?)\|[A-Fa-f0-9]{40}, que recusa zero à esquerda. Minha sonda (/tmp/claude-0/s/115466249999/scratchpad/vemi/probe/gerar.mjs com os módulos reais, assinada, validada com lxml): 01_simples_102 inválida só no qrCode; 01b, igual com |1| no lugar de |000001|, válida. O mesmo XSD traz o padrão V3 ONLINE "chave|3|[1-2]" sem idCSC e sem hash, o que confirma o formato da versão 3; a data de produção no RS e a aceitação da v2 não conferi (atendimento.receita.rs.gov.br bloqueado nesta sessão). Produção (só leitura): tenant_fiscal_config csc_id nulo, tenant_certificado_fiscal tem_csc false e valido_ate 2026-12-16; hoje a função devolve sem_chave antes do QR, então o defeito morde na primeira nota depois do CSC.

## E-2, A contingência sai num formato que a Sefaz recusa e prende o estabelecimento em contingência para sempre

- Gravidade: critico. Tipo: bug. Impede emitir: sim. Quem resolve: codigo. Esforço: medio.
- Arquivos: src/features/fiscal/regras/nfceQrCode.js, src/features/fiscal/regras/nfceXml.js, src/features/fiscal/regras/nfceContingenciaDecisao.js, supabase/functions/emitir-nfce/index.ts, src/features/fiscal/desktop/PainelFiscal.jsx

**O que acontece.** Três defeitos juntos. (1) O QR Code de contingência mistura a versão 1 e a versão 2: põe dhEmi inteiro em hexadecimal, vICMS e o digest em 40 hexadecimais, quando a versão 2 offline pede chave|2|tpAmb|dia da emissão|vNF|digVal em 56 hexadecimais|idCSC sem zeros|hash. Não casa com nenhum padrão do esquema. (2) O ide da nota em contingência não leva dhCont nem xJust, que o leiaute manda informar quando tpEmis é diferente de 1 (rejeição a confirmar no MOC). (3) Um único estouro de 12 segundos, ou qualquer falha de TLS, liga contingencia_ativa; a partir daí toda venda já nasce com tpEmis 9, e a contingência só desliga quando uma nota é autorizada. Como toda nota em contingência é recusada, o estabelecimento nunca sai desse estado. Não existe saída manual: o aviso do Painel fiscal é só leitura e diz que os cupons são válidos. O reenviar-nfce também não desliga a contingência.

**Para quem usa.** Basta a Sefaz demorar uma vez para o estabelecimento passar a vender sem nenhuma nota válida, sem aviso de problema: a tela diz que está tudo certo e as notas vão sendo recusadas em silêncio no reenvio.

**Evidência.** nfceQrCode.js:184-187 (hexDeAscii(dhEmi), money2(vICMS), hexDeBase64(digVal), idTokenPad); nfceXml.js:348-369 (ide sem dhCont e xJust); esquema PL_010_V1.30 leiauteNFe_v4.00.xsd:286-302 ("Informar apenas para tpEmis diferente de 1", dhCont e xJust) e :6709 (padrão QRCODE V2 OFFLINE). Sonda: 12_contingencia_qr_real.xml montada com montarQrCodeNfceContingencia e digestInfNfe reais é inválida no esquema; a mesma sonda imprime "tem dhCont/xJust? false false". Máquina de estados: emitir-nfce/index.ts:226-231 (decidirTpEmisInicial), :501-520 (fallback e alternarContingencia); nfceContingenciaDecisao.js deveSairContingencia só com autorizada; decidirDesfechoEmissao trata toda nota tpEmis 9 não autorizada como pendente. PainelFiscal.jsx:226-242 (aviso só leitura: "os cupons são válidos"). grep por set_contingencia_fiscal em reenviar-nfce: nenhum resultado.

**Correção sugerida.** Montar o QR offline no leiaute certo (versão 2 corrigida ou versão 3 com a assinatura do certificado, que dispensa CSC), incluir dhCont e xJust quando tpEmis for 9, sair da contingência também por consulta ao serviço de status (NFeStatusServico4) ou por nova tentativa online depois de alguns minutos, e dar ao gerente um botão para encerrar a contingência. O aviso do painel deve mostrar quantas notas de contingência foram recusadas.

**Verificação.** (1) Minha sonda 12_contingencia (montarQrCodeNfceContingencia e digestInfNfe reais) é inválida no qrCode: sai p=chave|2|2|<dhEmi em 50 hex>|10.00|0.00|<digest em 40 hex>|000001|hash; o padrão oficial V2 OFFLINE pede chave|2|tpAmb|dia (01 a 31)|vNF|digVal em 56 hex|idCSC sem zero|hash, e o dhEmi em 50 hex é o do padrão V1. (2) A mesma sonda imprime dhCont false e xJust false; nfceXml.js:348-369 não tem os campos, e o XSD oficial documenta o grupo como "Informar apenas para tpEmis diferente de 1" (opcional no esquema, então a rejeição exata fica a confirmar). (3) index.ts:226-231 começa em 9 quando contingencia_ativa; :501-511 entra em contingência com qualquer erroTransmissao (timeout de 12 s, TLS); :515-520 só desliga com d.status autorizada; decidirDesfechoEmissao (nfceContingenciaDecisao.js:84-95) devolve pendente para todo tpEmis 9 não autorizado. set_contingencia_fiscal só é chamada em emitir-nfce (grep em src e supabase/functions); reenviar-nfce não mexe no estado; PainelFiscal.jsx:226-242 é só leitura e diz "os cupons são válidos". Como a nota em contingência sai inválida no esquema, nunca é autorizada e o estado não desliga.

## F-1, O estabelecimento em produção não tem credencial válida: certificado vencido, sem CSC, sem IE e sem credenciamento comprovado

- Gravidade: critico. Tipo: operacao. Impede emitir: sim. Quem resolve: dono. Esforço: pequeno.
- Arquivos: src/features/fiscal/desktop/CertificadoDigital.jsx, src/features/fiscal/regras/tutoriaisFiscais.js, supabase/functions/_shared/credenciaisFiscais.ts, docs/NFCE_CHECKLIST_GO_LIVE.md

**O que acontece.** A única configuração fiscal de produção não consegue assinar nem montar o QR Code. O certificado venceu há 4 dias, não há CSC guardado, o ID do CSC está vazio e a Inscrição Estadual também. Nada no repositório registra que o CNPJ esteja credenciado como emissor de NFC-e na Receita Estadual do RS. O servidor recusa certificado vencido (conferirCertificadoDoEmitente em credenciaisFiscais.ts:50-51), então qualquer emissão volta com erro 412.

**Para quem usa.** Se o dono ligar a nota hoje, nenhuma venda sai com NFC-e, e a tela de certificado já mostra que ele venceu.

**Evidência.** Produção, consulta só de leitura em tenant_fiscal_config: um registro, slug casacoffeecolab, uf RS, crt 1, ambiente 2, ativo false, tem_ie false, tem_csc_id false, proximo_numero 1. Em tenant_certificado_fiscal: valido_ate 2026-12-16 15:31:44+00 (validade de 365 dias), tem_csc false. nfce_emitidas: 0 linhas. Requisitos de IE ativa, certificado ICP-Brasil do CNPJ e CSC gerado no site da Sefaz com o certificado aparecem em resultado de busca restrito a receita.rs.gov.br e svrs.rs.gov.br (página 'Dúvidas Gerais NFC-e', https://atendimento.receita.rs.gov.br/duvidas-gerais-nfc-e). A página não abriu aqui (confirmar).

**Correção sugerida.** Dono: comprar um novo A1 e-CNPJ (cerca de R$ 120 a 250 por ano) e enviar pela tela Certificado digital. Pedir ao contador a IE e conferir, na consulta de cadastro de contribuinte do RS, que ela está ativa. Com o certificado, entrar no portal da Receita Estadual, fazer o credenciamento de emissor de NFC-e e gerar o CSC de homologação. Depois informar o ID na configuração e o código na área do certificado, seguindo o tutorial já existente (tutoriaisFiscais.js:43-52).

**Verificação.** Refiz em produção (só leitura, 2026-12-20 23:21 UTC): tenant_fiscal_config tem 1 linha, casacoffeecolab, RS, crt 1, ambiente 2, ativo false, IE vazia, csc_id vazio, serie 1, proximo_numero 1, contingencia_ativa false. tenant_certificado_fiscal: valido_de 2025-12-16, valido_ate 2026-12-16 15:31:44+00, tem_csc false. nfce_emitidas e nfce_inutilizacoes com 0 linhas. No código, certificadoA1.js:161-162 devolve 'vencido', credenciaisFiscais.ts:50-51 repassa como recusado e emitir-nfce/index.ts:242-243 responde 412. Sem CSC a função para em sem_chave (index.ts:303-307). IE vazia também reprova no XSD oficial (tipo TIe, padrão '[0-9]{2,14}|ISENTO'). O credenciamento aparece como pré-requisito sem marcar em docs/NFCE_CHECKLIST_GO_LIVE.md:23; a regra da Sefaz-RS sobre credenciamento não abriu (sites gov.br fora da rede desta sessão) e essa parte segue confirmar, mas o núcleo do achado não depende dela.

## F-2, Nenhum produto tem cadastro fiscal, e a tela obriga a cadastrar um por um

- Gravidade: critico. Tipo: lacuna. Impede emitir: sim. Quem resolve: contador. Esforço: medio.
- Arquivos: src/features/fiscal/desktop/ImpostosAdmin.jsx, src/features/fiscal/desktop/impostos/ModalFiscal.jsx, src/features/fiscal/dados/itensFiscal.js

**O que acontece.** A emissão exige NCM, CFOP e CSOSN (Simples) ou CST (regime normal) em cada produto e recusa a venda se faltar algum. Em produção, os dois estabelecimentos têm zero produtos com cadastro fiscal. A tela de impostos só abre o formulário de um produto por vez; tem filtros, mas não tem como aplicar o mesmo perfil fiscal a vários produtos. Isso é trabalho do contador (definir NCM, CFOP, CSOSN, CEST das bebidas com substituição tributária, CST de PIS e COFINS), e a ferramenta não ajuda a fazer em escala.

**Para quem usa.** A primeira venda com nota volta com 'Cadastro fiscal pendente' para todos os itens. O dono não tem como preencher sozinho sem o contador, e 273 formulários é trabalho de dias.

**Evidência.** Produção, leitura: itens_fiscal com 0 linhas para casacoffeecolab (273 produtos em products) e para gastromundi (18 produtos). emitir-nfce/index.ts:329 devolve a lista do que falta e não emite. ImpostosAdmin.jsx:17-18 e :61 só filtram por categoria e status. ModalFiscal.jsx:37 exige NCM produto a produto.

**Correção sugerida.** Contador: montar a tabela por grupo de produto. Exemplos a confirmar com ele: CFOP 5102 para preparo próprio, 5405 para mercadoria com ST; CSOSN 102 ou 500 no Simples; CEST nas bebidas com ST; CST de PIS e COFINS. Código: cadastro em lote (aplicar um perfil fiscal a uma categoria ou a vários produtos marcados) e uma planilha de importação com validação de dígitos.

**Verificação.** Produção (leitura): itens_fiscal tem 0 linhas no total; casacoffeecolab tem 273 produtos elegíveis e ativos (fora Produção e Insumo), gastromundi tem 13 elegíveis (18 no total, o achado citou 18). emitir-nfce/index.ts:329-337 devolve 422 com a lista do que falta. ImpostosAdmin.jsx só tem busca, filtro de categoria (:17) e de status (:18, :62-63) e abre um produto por vez (:216, setModalItem). O único gravador da tabela é itensFiscal.js:16 (upsert de um item); importação e Jarvas não tocam itens_fiscal. ModalFiscal.jsx:37 só exige NCM ao salvar; CFOP e CSOSN são cobrados só na emissão. Os códigos sugeridos por grupo de produto são do contador (confirmar).

## F-3, Opções que a tela de impostos oferece geram XML fora do leiaute, e a Sefaz recusa no schema

- Gravidade: critico. Tipo: bug. Impede emitir: sim. Quem resolve: codigo. Esforço: medio.
- Arquivos: src/features/fiscal/regras/nfceXml.js, src/features/fiscal/regras/nfceItemFiscal.js, src/features/fiscal/desktop/impostos/apoio.jsx, src/features/fiscal/desktop/impostos/ModalFiscal.jsx, src/features/fiscal/regras/validarConfigFiscal.js, src/features/fiscal/desktop/PainelFiscal.jsx

**O que acontece.** Quatro caminhos que a própria tela permite geram XML inválido.
(a) CST de PIS e COFINS 49 e 99 aparecem na tela e são comuns no Simples (confirmar com o contador). Eles saem dentro de PISNT e COFINSNT, que no leiaute só aceitam os CST 04 a 09. Os CST 49 e 99 pertencem a PISOutr e COFINSOutr, que exigem base, alíquota e valor.
(b) CST de ICMS 10, 20, 70 e 90 aparecem na tela e saem só com origem e CST, sem a base, a alíquota e o valor que esses grupos exigem. A redução de base cadastrada só é aplicada no CST 00, que é o de tributação integral.
(c) Os campos NCM e CFOP sugerem o formato com ponto ('0000.00.00' e 'Ex: 5.102'). O valor é salvo e gravado no XML do jeito que foi digitado, e o leiaute aceita só dígitos.
(d) A configuração aceita IE 'isenta' e o XML sai com IE vazia. Na NFC-e o emitente precisa de IE (confirmar).
Rejeição esperada: 225, falha no schema (confirmar no XSD do pacote PL_009).

**Para quem usa.** O contador preenche o produto do jeito certo para ele, a venda é feita e a nota volta recusada com uma mensagem técnica. O dono não tem como saber que o problema é a combinação escolhida.

**Evidência.** Sonda no montador (worktree descartável): CST de PIS 49 gera '<PIS><PISNT><CST>49</CST></PISNT></PIS>'; CRT 3 com CST 20 gera '<ICMS><ICMS20><orig>0</orig><CST>20</CST></ICMS20></ICMS>'; IE 'ISENTO' gera '<IE></IE>'. Código: nfceXml.js:179-203 (tudo que não é 01 ou 02 vira PISNT/COFINSNT), nfceXml.js:169-171 (CST que não é 00 sai só com orig e CST), nfceItemFiscal.js:118-124 (redução só no 00), apoio.jsx:55-64 e :67-77 (opções da tela), ModalFiscal.jsx:51-53, :138 e :149 (salva sem limpar, placeholders com ponto), nfceXml.js:224-225 (NCM e CFOP gravados como vieram), validarConfigFiscal.js:47 e PainelFiscal.jsx:280 (aceita isenta).

**Correção sugerida.** Montar PISOutr e COFINSOutr para os CST 49 a 99. Montar os grupos completos de ICMS 10, 20, 70 e 90, ou tirar da lista o que o montador não sabe montar. Limpar NCM, CFOP e CEST para só dígitos e validar 8, 4 e 7 dígitos antes de salvar. Não aceitar 'isenta' para o emitente da NFC-e. Criar um teste por opção oferecida na tela, validando contra o XSD oficial (pacote de schemas gratuito do Portal da NF-e).

**Verificação.** Refiz a sonda numa worktree e validei os XML contra o XSD oficial do pacote PL_009 (leiauteNFe_v4.00.xsd redistribuído no nfelib 3.4.0 do PyPI, baixado por mim e conferido contra duas outras cópias, mesmo resultado; o Portal da NF-e não abriu). (a) PIS e COFINS 49 e 99 saem em PISNT/COFINSNT e o schema reprova: 'The value 49 is not an element of the set {04, 05, 06, 07, 08, 09}'. (b) CST 10, 20 e 70 reprovam ('ICMS20: Missing child element(s). Expected is modBC'); o CST 90 só com orig e CST PASSA no schema, então o 90 sai da lista. A redução de base só entra no 00 (nfceItemFiscal.js:123-129). (c) NCM '2202.10.00' e CFOP '5.102' reprovam nos padrões '[0-9]{2}|[0-9]{8}' e '[1,2,3,5,6,7]{1}[0-9]{3}'; ModalFiscal.jsx:51-53 só faz trim, placeholders em :138 e :149. (d) O schema aceita o texto ISENTO na IE do emitente, mas nfceXml.js:391 aplica soDigitos e gera '<IE></IE>', que reprova; o botão 'A empresa é isenta de IE' está em PainelFiscal.jsx:279-281 e validarConfigFiscal.js:47 aceita. Se emitente isento pode emitir NFC-e segue confirmar. O número 225 para falha de schema é o usual, não aberto na fonte.

## T-1, Nenhum produto tem cadastro fiscal, e nenhuma tela diz que isso impede a nota

- Gravidade: critico. Tipo: lacuna. Impede emitir: sim. Quem resolve: codigo. Esforço: medio.
- Arquivos: src/features/fiscal/regras/preenchimentoFiscal.js, src/features/configuracoes/regras/pendencias.js, src/features/fiscal/desktop/impostos/ModalFiscal.jsx, src/features/fiscal/desktop/ImpostosAdmin.jsx, src/features/fiscal/dados/fiscal.js, src/features/fiscal/regras/nfceMensagem.js, src/app/useDrenoFilaOffline.js

**O que acontece.** Para emitir, todo item da venda precisa de NCM, CFOP e CSOSN (ou CST). Hoje nada leva o dono a cadastrar isso. (1) O quadro "Situação da nota fiscal" e as pendências da Configuração não têm o passo "impostos dos produtos": oQueFaltaParaEmitir só olha certificado, IE, CSC, dados da empresa e endereços da Sefaz. Com tudo isso pronto, ele mostra "Tudo pronto para emitir" ou "Nota fiscal ligada" mesmo com zero produtos cadastrados. (2) A tela de impostos salva e marca "✓ Configurado" com só o NCM preenchido, mas a emissão recusa o produto sem CFOP ou sem CSOSN. (3) Os exemplos dos campos ensinam o formato errado, "0000.00.00" no NCM e "Ex: 5.102" no CFOP, e o valor vai para o XML do jeito que foi digitado, com ponto. (4) No caixa, a recusa da função (422, "Cadastro fiscal pendente: X-Burguer") vira status "erro". A tela diz que a nota "entrou na fila" e que o sistema tenta "assim que a conexão voltar", a fila insiste para sempre e o nome do produto que falta nunca aparece.

**Para quem usa.** O dono liga a nota achando que está tudo pronto. A partir daí nenhuma venda sai com nota, e o caixa lê que é problema de internet. Ninguém fica sabendo que o problema é o cadastro dos produtos.

**Evidência.** Produção, só leitura: select count(*) from public.itens_fiscal devolveu total 0. preenchimentoFiscal.js:98-111 (oQueFaltaParaEmitir sem item de produto) e :161-162. ModalFiscal.jsx:37 (só o NCM é obrigatório ao salvar), :138 (placeholder "0000.00.00"), :149 (placeholder "Ex: 5.102"), :51-53 (salva o texto como veio). ImpostosAdmin.jsx: o selo Configurado é só "existe linha". nfceItemFiscal.js:71-72 e :103 (a emissão exige CFOP e CSOSN). nfceXml.js:224-225 (NCM e CFOP vão sem limpeza). emitir-nfce/index.ts:329-336 (422 com status erro). fiscal.js:117 (não ok vira erro). useDrenoFilaOffline.js:162-165 (erro fica na fila). Sonda: com a resposta 422 real, a frase é "A venda está registrada e a nota entrou na fila: o sistema tenta emitir sozinho assim que a conexão voltar". Recusa por formato: o XSD da NF-e pede NCM com 8 dígitos e CFOP com 4 dígitos, o que daria a rejeição 225 por falha de schema (confirmar no MOC 4.00).

**Correção sugerida.** Incluir no quadro "Situação da nota fiscal" e nas pendências o passo "Impostos dos produtos: N de M prontos", com link para a tela de impostos. Tratar como pronto só o item que tem NCM, CFOP e CSOSN ou CST. Limpar a máscara de NCM, CEST e CFOP para só dígitos antes de salvar, e trocar os exemplos. No app, mapear o 422 com cadastroFiscalPendente para um desfecho próprio ("Faltam os impostos de: X-Burguer, Coca lata. Cadastre em Gestão, Impostos"), sem entrar na fila de reenvio.

**Verificação.** Produção, só leitura, refeito: select count(*) from public.itens_fiscal devolveu 0 (nfce_emitidas 0, nfce_inutilizacoes 0, tenant_fiscal_config 1). Código: preenchimentoFiscal.js:98-111 (oQueFaltaParaEmitir olha só certificado, IE, CSC, dados e endereços, nada de produto) e PainelFiscal.jsx:251-253 ("Tudo pronto para emitir" ou "Nota fiscal ligada" quando essa lista está vazia); pendencias.js:43-52 usa a mesma lista. ModalFiscal.jsx:37 só exige NCM; :51-53 grava ncm, cest e cfop só com trim; :138 placeholder "0000.00.00", :149 "Ex: 5.102" com maxLength 6. ImpostosAdmin.jsx:188 e :211 (conf = !!fiscal, selo "Configurado" só por existir linha). nfceItemFiscal.js:40-43 (texto() só faz trim), :71-72 e :101-104 (exige CFOP e CSOSN). nfceXml.js:224-225 grava NCM e CFOP sem limpar. emitir-nfce/index.ts:329-336 (422, status erro, detalhe "Cadastro fiscal pendente"). fiscal.js:117 e :122 (não ok vira erro), useFinalizarPagamento.js:191-192 (erro vai para a fila), useDrenoFilaOffline.js:162-165 (fica na fila). Sonda minha numa worktree: resposta 422 com cadastroFiscalPendente virou status erro, motivo null e a frase "A venda está registrada e a nota entrou na fila: o sistema tenta emitir sozinho assim que a conexão voltar". Fica como confirmar: a rejeição 225 por NCM com ponto e o padrão do XSD, porque os sites da Sefaz e do Portal da NF-e não abriram nesta sessão (fora da rede).

## C-2, Sem consulta de situação na SEFAZ: resposta perdida vira nota duplicada, nota autorizada marcada como rejeitada ou nota cancelada que o sistema mostra como válida

- Gravidade: alto. Tipo: bug. Impede emitir: não. Quem resolve: codigo. Esforço: medio.
- Arquivos: supabase/functions/_shared/nfceTransmissao.ts, supabase/functions/emitir-nfce/index.ts, supabase/functions/reenviar-nfce/index.ts, supabase/functions/cancelar-nfce/index.ts, src/features/fiscal/regras/decidirDesfechoReenvio.js, src/features/fiscal/regras/nfceEventoCancelamento.js, src/features/fiscal/regras/enderecosSefaz.js

**O que acontece.** O sistema nunca pergunta à SEFAZ qual é a situação de uma chave (serviço NfeConsultaProtocolo4). Quando a resposta se perde, ele adivinha. Na emissão, um timeout faz o mesmo número ser remontado em contingência com outra chave, mas a nota original pode ter sido autorizada. No reenvio, a resposta de duplicidade, que quer dizer 'já autorizada', vira 'rejeitada'. No cancelamento, timeout, evento duplicado ou 'nota já cancelada' mantêm a nota como autorizada no sistema.

**Para quem usa.** Há casos em que a nota está autorizada na SEFAZ e o sistema mostra 'Rejeitada', ou nem guarda a chave autorizada. A venda reemite e fica com duas notas válidas. Em outros, a nota foi cancelada na SEFAZ e continua 'Autorizada' na tela. O contador recebe um relatório que não bate com o portal da SEFAZ.

**Evidência.** O timeout é de 12 segundos (supabase/functions/_shared/nfceTransmissao.ts:38). Em emitir-nfce/index.ts:501-511, qualquer erro de transmissão, timeout incluído, remonta o MESMO número como tpEmis 9 (o dígito 35 da chave muda) e transmite de novo. decidirDesfechoReenvio.js:95-106 trata qualquer cStat fora de 100, 150, 108 e 109 como rejeição definitiva; a sonda com cStat 204 devolveu {status:'rejeitada'}. decidirDesfechoCancelamento (nfceEventoCancelamento.js:203-243) mantém 'autorizada' quando a transmissão falha e quando vem qualquer cStat fora de 135 e 155. Um grep por ConsultaProtocolo, NFeConsulta e 110112 em src/features/fiscal e supabase/functions não acha nada. Códigos a confirmar na tabela do MOC: 204 (duplicidade de NF-e), 539 (duplicidade com diferença na chave de acesso), 573 (duplicidade de evento) e 218 (nota já cancelada). Uma fonte secundária (notaas.com.br, contingência offline tpEmis 9) descreve exatamente a 539 depois de um timeout e recomenda consultar antes de reutilizar o número.

**Correção sugerida.** Implementar NfeConsultaProtocolo4 em _shared/nfceTransmissao.ts. É serviço gratuito da SEFAZ e usa o mesmo certificado; o endereço entra em enderecosSefaz.js. Usar a consulta em três pontos: (1) depois de timeout na emissão, antes de cair para contingência; (2) quando o reenvio receber 204 ou 539, gravando o protocolo achado; (3) quando o cancelamento receber timeout, 573 ou 218, gravando o evento achado. Regras de decisão puras e com teste, no mesmo padrão de decidirDesfecho*.

**Verificação.** Código conferido. grep por ConsultaProtocolo, NFeConsulta, NfeConsulta, consSitNFe e 110112 em src e supabase/functions: nada. emitir-nfce/index.ts:501-511: com tpEmis 1 e qualquer erro de transmissão (timeout de 12 s em nfceTransmissao.ts:38), remonta o mesmo número com tpEmis 9 e transmite de novo; sonda deveEntrarContingencia({erroTransmissao:'timeout'}) = true. Sonda decidirDesfechoReenvio: cStat 204 e 539 devolvem 'rejeitada'. Sonda decidirDesfechoCancelamento: timeout, 573 e 218 devolvem 'autorizada' (nfceEventoCancelamento.js:203-243). Ressalva: a parte 'a venda reemite e fica com duas notas válidas' não acontece sozinha, porque a nota rejeitada sai da fila (useDrenoFilaOffline.js:154) e não há botão de emitir de novo (ver C-11); o que se confirma é a nota autorizada na SEFAZ registrada com outra chave e depois marcada 'Rejeitada', e a nota cancelada na SEFAZ que segue 'Autorizada'. Os códigos 204, 539, 573 e 218 ficam como confirmar no MOC (portal oficial bloqueado nesta sessão).

## C-3, Certificado vencido, falha momentânea ao ler a configuração ou UF fora da tabela são tratados como 'emissão desligada': a venda sai sem nota, sem aviso e fora da fila

- Gravidade: alto. Tipo: bug. Impede emitir: não. Quem resolve: codigo. Esforço: medio.
- Arquivos: supabase/functions/emitir-nfce/index.ts, src/features/fiscal/dados/fiscal.js, src/app/useDrenoFilaOffline.js, src/features/pdv/hooks/usePdv.js, src/features/pdv/hooks/useFinalizarPagamento.js

**O que acontece.** A emitir-nfce responde 412 em casos muito diferentes: estabelecimento que não emite, falha ao ler a configuração, UF sem endereço da SEFAZ e certificado recusado (vencido, de outro CNPJ ou que não abre). O app trata todo 412 como 'desligada'. O aviso do cupom fecha, a nota sai da fila do aparelho e o app guarda por um minuto que a emissão está desligada.

**Para quem usa.** O dono liga a nota, o certificado está vencido e o restaurante vende o dia inteiro sem nenhuma nota, sem um aviso na tela. O mesmo pode acontecer por uma falha passageira do banco no momento da venda.

**Evidência.** emitir-nfce/index.ts:144-157 (cfgError, UF e ativo) e 241-244 (credenciais 'recusado') respondem 412. credenciaisFiscais.ts:48-51 recusa certificado vencido (certificadoA1.js:162). fiscal.js:113-116 transforma todo 412 em status 'desligada' e grava emissaoGuardada = { ligada: false }. usePdv.js:447-450 fecha o aviso, e useDrenoFilaOffline.js:155-157 tira a nota da fila. Produção (dado já levantado): certificado vencido em 2026-12-16 e ativo false. Se a emissão for ligada sem renovar o certificado, toda venda sai sem nota e o caixa não fica sabendo. O aviso de 'notas não emitidas' de Notas emitidas lê só a fila deste aparelho (filaApp.js:60, HistoricoNfce.jsx:57-60), e o caixa nem abre essa tela (constants/roles.js: caixa com relatorio false; rota em app/rotas/estabelecimento.jsx:90).

**Correção sugerida.** Reservar o 412 para 'este estabelecimento não emite' (ativo false) e devolver outro código com motivo para certificado recusado e falha de leitura, por exemplo 'certificado_vencido'. O caixa mostra esse caso como nota pendente e a mantém na fila. emissaoFiscalLigada passa a considerar a validade do certificado (situacaoDoCertificado já existe). Com a emissão ligada e o certificado vencido, mostrar um aviso fixo ao gerente, com o caminho para renovar.

**Verificação.** emitir-nfce/index.ts:144-146 (cfgError vira 412), 149-151 (UF fora da tabela, 412), 155-157 (ativo false, 412) e 242-244 (credencial 'recusado', 412). credenciaisFiscais.ts:48-51 recusa certificado que não abre ou não passa em conferirCertificadoDoEmitente, que recusa vencido (certificadoA1.js:162-163). fiscal.js:113-116 trata todo 412 como 'desligada' e grava emissaoGuardada = {ligada:false} por um minuto; depois emissaoFiscalLigada (fiscal.js:54-65) relê só 'ativo' e o ciclo se repete a cada minuto. usePdv.js:448-451 fecha o aviso na 'desligada', useDrenoFilaOffline.js:157 tira da fila. Contraste que reforça: sem certificado a função devolve 'sem_chave' (200) e o caixa vê aviso; com certificado vencido, que é mais grave, não vê nada. HistoricoNfce.jsx:57 conta só a fila local (filaApp.js:59-61); rota notas-fiscais exige 'relatorio' (estabelecimento.jsx:90) e caixa tem relatorio false (roles.js:31). Produção, lida agora: tenant_certificado_fiscal valido_ate 2026-12-16 15:31:44+00, tem_csc false; tenant_fiscal_config ativo false, ambiente 2, RS.

## C-6, Caixa sem internet: o cliente sai sem cupom fiscal e a nota é emitida depois, com a data do reenvio e não da venda

- Gravidade: alto. Tipo: conformidade. Impede emitir: não. Quem resolve: dono. Esforço: grande.
- Arquivos: src/features/pdv/hooks/useFinalizarPagamento.js, src/app/useDrenoFilaOffline.js, src/lib/offline/filaApp.js, supabase/functions/emitir-nfce/index.ts, docs/08_DECISOES/adr-013.md

**O que acontece.** A contingência que existe cobre só 'SEFAZ fora e internet funcionando', porque quem assina é a função de borda. Com o caixa sem internet, nada é emitido na hora. O pedido fica na fila do aparelho e, quando a rede volta, sai como emissão normal (tpEmis 1) com a data e hora daquele momento. A fila mora só no navegador daquele computador: limpar o navegador ou trocar de máquina perde o pedido sem deixar rastro no servidor.

**Para quem usa.** Queda de internet é comum em restaurante. Durante a queda, ninguém recebe cupom fiscal, e as notas emitidas depois ficam com data diferente da venda, até de outro dia. Se o computador for formatado, essas notas nunca são emitidas e ninguém sabe quais eram.

**Evidência.** Assinatura e QR existem só na função (emitir-nfce/index.ts:431-461). Sem rede, o fetch falha e fiscal.js:140-146 devolve 'erro'; useFinalizarPagamento.js:186-192 põe o pedido na fila. O dreno chama emitirDocumentoFiscal sem tpEmis, ou seja 1 (useDrenoFilaOffline.js:150-151), e a função usa dataEmissao = new Date() (index.ts:255). O ADR-013 registra o limite: 'o modo de contingência formal não está desenhado' (docs/08_DECISOES/adr-013.md:267-268). Fila só local: filaApp.js:60 e storageIdb.js. Norma: a contingência off-line serve para emitir na hora sem comunicação com a SEFAZ e transmitir depois (FAQ da Receita RS 'É possível emitir uma NFC-e em contingência?', atendimento.receita.rs.gov.br, via resumo de busca). Confirmar.

**Correção sugerida.** Isto pede decisão do dono, porque emitir em contingência sem internet exige assinar no próprio aparelho, e hoje o certificado só vive no Vault (regra de segurança do CLAUDE.md). Caminho gratuito possível: o Kora Printer ou a Ponte local guardar o A1 do estabelecimento cifrado e assinar só em contingência, o que muda a fronteira do segredo e precisa de revisão de segurança. Mínimo imediato, sem decisão: quando a venda sobe, gravar no servidor que ela está 'sem nota', para o gerente ver e o servidor reconciliar, em vez de depender só da fila do aparelho.

**Verificação.** Assinatura e QR só na função (prepararDocumento, emitir-nfce/index.ts:431-461). Sem rede, o fetch de fiscal.js:94 lança e o catch (140-146) devolve 'erro'; useFinalizarPagamento.js:191-192 enfileira; o dreno chama emitirDocumentoFiscal(op.venda, {usuario}) sem tpEmis (useDrenoFilaOffline.js:151), que vale 1 por padrão (fiscal.js:72), e a função usa dataEmissao = new Date() na hora do reenvio (index.ts:255). docs/08_DECISOES/adr-013.md:267-268: 'o modo de contingência formal não está desenhado'. Fila só local (filaApp.js, IndexedDB). A regra de que a NFC-e sem comunicação deve sair em contingência na hora fica como confirmar: o FAQ da Receita RS (atendimento.receita.rs.gov.br) está bloqueado nesta sessão e só apareceu em resumo de busca.

## C-7, Delivery nunca pede nota, e o XML fixa venda presencial

- Gravidade: alto. Tipo: lacuna. Impede emitir: não. Quem resolve: dono. Esforço: medio.
- Arquivos: src/features/delivery/dados/deliveryPedidos.js, src/features/fiscal/regras/nfceXml.js, src/features/fiscal/desktop/PainelFiscal.jsx

**O que acontece.** A venda do delivery nasce no banco quando o pedido passa para 'entregue' e não chama a emissão em nenhum momento. Com a nota ligada, todo pedido de delivery fica sem NFC-e e sem aviso. Além disso, o montador do XML grava sempre indPres 1 (presencial), e a entrega em domicílio usa outro indicador. Só leitura nesta sessão.

**Para quem usa.** O estabelecimento que vende por delivery com a nota ligada acha que está emitindo e não está. A diferença só aparece numa fiscalização ou na conferência do contador.

**Evidência.** Só useFinalizarPagamento.js:188 e useDrenoFilaOffline.js:151 chamam emitirDocumentoFiscal (grep em src). O delivery grava a venda por registrar_venda_delivery (src/features/delivery/dados/deliveryPedidos.js:427), comentada em fechamentoDelivery.js:23-24, sem nenhuma chamada fiscal. nfceXml.js:366 tem tag('indPres', 1). Indicador para entrega em domicílio: indPres 4. Confirmar no MOC quais valores a NFC-e aceita.

**Correção sugerida.** Quando o dono decidir, pedir a nota ao marcar o pedido como entregue (ou na confirmação do pagamento online), com indPres 4, usando a mesma emitir-nfce e a mesma idempotência por venda. Até lá, avisar no painel fiscal: 'vendas do delivery ainda não emitem nota'.

**Verificação.** grep 'emitirDocumentoFiscal(' em src: só useFinalizarPagamento.js:188 e useDrenoFilaOffline.js:151. Nenhuma referência a nfce ou emissão fiscal em src/features/delivery. Produção, catálogo: a função registrar_venda_delivery não contém 'nfce' nem 'fiscal' no corpo. nfceXml.js:366 fixa tag('indPres', 1). Leiaute oficial NF-e 4.00 (leiauteNFe_v4.00.xsd, PL_009), elemento indPres: '4-NFC-e entrega em domicílio', valor aceito na enumeração. Se a SEFAZ-RS exige indIntermed junto com indPres 4 fica como confirmar.

## E-3, Vários códigos de ICMS e de PIS/COFINS oferecidos na tela geram grupos que não existem no leiaute

- Gravidade: alto. Tipo: bug. Impede emitir: sim. Quem resolve: codigo. Esforço: medio.
- Arquivos: src/features/fiscal/regras/nfceXml.js, src/features/fiscal/regras/nfceItemFiscal.js, src/features/fiscal/desktop/impostos/apoio.jsx

**O que acontece.** O montador usa o código como nome do grupo. CSOSN 103, 300 e 400 viram ICMSSN103, ICMSSN300 e ICMSSN400, mas o leiaute usa ICMSSN102 para 102, 103, 300 e 400. CST 41 e 50 viram ICMS41 e ICMS50, mas o leiaute usa ICMS40 para 40, 41 e 50. CST 10, 20 e 70 saem só com orig e CST, sem modBC, pRedBC, vBC e o resto que o grupo exige. PIS e COFINS 49 e 99 (comuns no Simples) saem em PISNT e COFINSNT, que só aceitam 04 a 09; o certo é PISOutr e COFINSOutr com valores zerados. Todos esses códigos estão nas listas da tela de impostos.

**Para quem usa.** Qualquer venda com um produto cadastrado nesses códigos volta recusada, e o dono não tem como saber que o problema é o código que a própria tela ofereceu.

**Evidência.** nfceXml.js:146-150 (ICMSSN${csosn}), :169-171 (ICMS${cst} só com orig e CST), :189 e :203 (PISNT e COFINSNT para todo CST fora de 01 e 02). Esquema PL_010_V1.30 leiauteNFe_v4.00.xsd:3949-3974 ("ICMSSN102 ... CSOSN=102, 103, 300 ou 400"), :2748-2777 (ICMS40 com 40, 41 e 50), :4718-4735 (PISOutr com 49 a 99). Sonda: notas 02 (CSOSN 400), 03 (103), 03b (300), 05 (PIS 49), 05b (PIS 99), 06b (CST 20) e 06c (CST 41) inválidas no esquema com a mensagem de elemento inesperado ou faltando. Tela: src/features/fiscal/desktop/impostos/apoio.jsx:46-74.

**Correção sugerida.** Mapear o código para o grupo do leiaute (102, 103, 300 e 400 em ICMSSN102; 202 e 203 em ICMSSN202; 40, 41 e 50 em ICMS40; 51 em ICMS51), montar os grupos completos de CST 10, 20 e 70 ou tirá-los da lista até existirem, levar PIS e COFINS 49 a 99 para PISOutr e COFINSOutr, e validar cada combinação contra o XSD na suíte.

**Verificação.** Minha sonda com montarItemFiscal e montarXmlNfce reais, validada no XSD oficial: inválidas CSOSN 400, 103 e 300 (ICMSSN400/103/300 "not expected"), PIS e COFINS 49 e 99 ("not an element of the set 04 a 09", grupo PISNT/COFINSNT), CST 10, 20 e 70 ("Missing child element modBC"), CST 41 e 50 (ICMS41/ICMS50 "not expected"). Válidas: CSOSN 102, 500 e 900, CST 00, 40, 60 e 90, PIS 04. Doc oficial do XSD: ICMSSN102 "CSOSN=102, 103, 300 ou 400". Código: nfceXml.js:148-150 (ICMSSN${csosn}), :169-171 (ICMS${cst} só com orig e CST), :189 e :203 (PISNT/COFINSNT para todo CST fora de 01 e 02). Todos esses códigos estão nas listas da tela: apoio.jsx:45-77. PIS/COFINS 49 é comum no Simples, então o impacto é real.

## E-4, Para assinar e para o TLS, a função usa o último certificado do arquivo .pfx, que pode ser o da autoridade certificadora

- Gravidade: alto. Tipo: bug. Impede emitir: sim. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: supabase/functions/_shared/nfceTransmissao.ts, src/features/fiscal/regras/certificadoA1.js

**O que acontece.** A conferência do certificado (certificadoA1.js) escolhe, dentro do .pfx, o certificado que tem CNPJ. Já abrirCertificadoA1, que entrega o certificado para a assinatura e para o TLS mútuo, fica com o último certificado que aparecer no arquivo. Arquivo A1 exportado com a cadeia traz também os certificados das autoridades certificadoras; se o do estabelecimento não for o último, a nota sai assinada com a chave do estabelecimento e o certificado da AC no X509Certificate, e o TLS tenta se apresentar com certificado e chave que não combinam. Depende de como o arquivo real foi exportado (confirmar com o próximo certificado).

**Para quem usa.** Com um certificado nesse formato, a validação na tela diz que o certificado está certo e mesmo assim nenhuma nota sai: ou a assinatura é recusada, ou o envio falha e cai na contingência presa do E-2.

**Evidência.** supabase/functions/_shared/nfceTransmissao.ts:87-92 (if (bag.cert) certificate = bag.cert, o último vence) contra src/features/fiscal/regras/certificadoA1.js:105-111 (prefere o certificado com CNPJ). Sonda com node-forge: .pfx com a cadeia [titular, AC] e a mesma lógica de abrirCertificadoA1 escolhe "AC TESTE".

**Correção sugerida.** Em abrirCertificadoA1, escolher o certificado cuja chave pública corresponde à chave privada (ou reaproveitar a mesma escolha de certificadoA1.js), e mandar a cadeia inteira no TLS. Testar com um .pfx de cadeia nas duas ordens.

**Verificação.** nfceTransmissao.ts:87-92 fica com o último bag.cert; certificadoA1.js:105-111 prefere o que tem CNPJ. Minha sonda (/tmp/claude-0/s/115466249999/scratchpad/vemi/probe/pfx.mjs, node-forge 1.4.4): .pfx com a ordem [titular, AC], a lógica de abrirCertificadoA1 escolhe "AC TESTE" e a chave pública não casa com a chave privada, enquanto lerDadosDoCertificado (a conferência usada pela tela e por credenciaisFiscais.ts) aceita o CNPJ do titular; com a ordem [AC, titular] escolhe certo. O mesmo certificado errado vai para o X509Certificate da assinatura (criarCallbackRsaSha1, :143-147) e para o TLS (:53-58). Se acontece depende da ordem no arquivo real, a confirmar com o próximo certificado.

## E-6, Estouro de 12 segundos reaproveita o número com outra chave e pode deixar uma nota autorizada que o sistema não conhece

- Gravidade: alto. Tipo: bug. Impede emitir: não. Quem resolve: codigo. Esforço: medio.
- Arquivos: supabase/functions/emitir-nfce/index.ts, supabase/functions/_shared/nfceTransmissao.ts, src/features/fiscal/regras/nfceSoap.js, src/features/fiscal/regras/decidirDesfechoReenvio.js

**O que acontece.** Quando a Sefaz demora mais de 12 segundos, a função aborta e refaz a mesma nota como contingência: mesmo número, outra chave (o tpEmis muda o dígito 35 da chave). Se a primeira tinha sido autorizada, a segunda volta como duplicidade com diferença na chave (539, a confirmar no MOC), fica pendente, e no reenvio vira rejeitada, porque decidirDesfechoReenvio trata como rejeição tudo que não é 100, 150, 108 ou 109. O mesmo vale para a duplicidade 204 de uma nota reenviada com a mesma chave. Não existe consulta de protocolo no código. Resultado: na Sefaz há uma nota autorizada cujo XML o sistema não guardou (não dá para reimprimir nem cancelar), e a venda fica livre para pedir outra nota com outro número, criando duas notas autorizadas para a mesma venda.

**Para quem usa.** Num dia de Sefaz lenta, o estabelecimento pode ficar com notas autorizadas que não aparecem em lugar nenhum do sistema e com vendas com nota em dobro, o que aparece no cruzamento do fisco.

**Evidência.** nfceTransmissao.ts:38 (TIMEOUT_SEFAZ_MS = 12000) e :60-61 (abort); emitir-nfce/index.ts:495-511 (fallback com o mesmo numero e tpEmis 9); nfceIdempotencia.js (rejeitada não é reaproveitável); decidirDesfechoReenvio.js (só 108 e 109 mantêm pendente). grep por ConsultaProtocolo, consSitNFe e NFeStatusServico em src e supabase: nenhum resultado.

**Correção sugerida.** Depois de um estouro, consultar a chave (NFeConsultaProtocolo4) antes de refazer a nota; ao receber 204 ou 539, consultar e adotar o protocolo da nota que já existe. Avaliar com o contador o caminho da norma para nota online sem resposta (contingência com número novo e cancelamento por substituição, evento 110112, a confirmar).

**Verificação.** nfceTransmissao.ts:38 (12000 ms) e :60-61 (abort); index.ts:501-511 refaz o mesmo numero com tpEmis 9, o que muda o dígito 35 e a chave; grep por ConsultaProtocolo, consSitNFe, NFeStatusServico, RetAutorizacao e nRec em src e supabase: nenhum resultado, então uma nota online autorizada depois do abort nunca é descoberta pelo sistema. decidirDesfechoReenvio.js:84-106 trata como rejeitada todo cStat que não seja autorizado nem 108/109 (inclui 204 e 539); nfceIdempotencia.js só reaproveita autorizada ou pendente com xml assinado, então a venda fica livre para nova emissão com novo número. A parte de norma (código 539, evento 110112 de cancelamento por substituição) não abri em fonte oficial e segue a confirmar; o defeito de lógica fica de pé sem ela.

## E-7, Reforma tributária: a nota não leva IBS e CBS, e a tela de impostos promete o que o XML não faz

- Gravidade: alto. Tipo: lacuna. Impede emitir: sim. Quem resolve: contador. Esforço: grande.
- Arquivos: src/features/fiscal/regras/nfceXml.js, src/features/fiscal/regras/nfceItemFiscal.js, src/features/fiscal/desktop/impostos/ModalFiscal.jsx, src/features/fiscal/desktop/impostos/apoio.jsx, supabase/functions/emitir-nfce/index.ts

**O que acontece.** O XML não tem o grupo IBSCBS por item nem IBSCBSTot e vNFTot no total. A aba Reforma 2026 só guarda alíquotas de IBS, CBS e IS, que nunca entram na nota, e diz "Campos obrigatórios desde jan/2026 no layout NFC-e conforme Reforma Tributária. IBS substitui ICMS, CBS substitui PIS/COFINS", o que é impreciso: ICMS convive até 2032 e o grupo pede CST e cClassTrib por item, não só alíquota. O esquema PL_010_V1.30 já traz esses grupos como opcionais; a obrigação vem por regra de validação (1115). Segundo fontes de terceiros (confirmar na NT 2025.002 vigente, hoje na v1.60): optante do Simples (CRT 1, 2 e 4, caso do único estabelecimento, CRT 1) está dispensado em 2026 pelo art. 348, III, c, da LC 214/2025, com obrigatoriedade a partir de 04/01/2027; para o regime normal a rejeição 1115 foi adiada pela v1.51 sem data nova; os campos próprios do Simples estariam na NT 2026.005.

**Para quem usa.** Se a data de janeiro de 2027 se confirmar para o Simples, a partir de daqui a duas semanas nenhuma nota do estabelecimento seria autorizada sem o grupo; e quem preenche a aba Reforma hoje acha que está em dia quando a nota não leva nada.

**Evidência.** grep por IBS, CBS e cClassTrib em src/features/fiscal/regras e supabase/functions: nada no XML. ModalFiscal.jsx:28-35 e :251-271 (aba Reforma); apoio.jsx:13. Esquema PL_010_V1.30 leiauteNFe_v4.00.xsd:5212 (IBSCBS, minOccurs 0), :5653 (IBSCBSTot) e :5658 (vNFTot). Fontes: https://www.contabeis.com.br/artigos/76943/nf-e-novas-regras-e-cronogramas-para-ibs-e-cbs-em-2026-2027/ , https://documentacao.senior.com.br/exigenciaslegais/noticias/federal/2026/2026-08-03-nf-e-e-nfc-e-nota-tecnica-no-2025-002-v-1-51-reforma-tributaria-flexibilizacao-do-destaque-dos-campos-e-ibs-e-cbs , https://documentacao.senior.com.br/exigenciaslegais/noticias/federal/2025/2025-06-10-nota-tecnica-2025-002-v-1-10-reforma-tributaria-adequacao-nfe-nfce , https://www.esimplesauditoria.com/nt-2025-002-v1-60

**Correção sugerida.** Confirmar com o contador e na NT vigente a data e os campos para o Simples; acrescentar ao cadastro do produto CST e cClassTrib de IBS e CBS; montar IBSCBS por item e IBSCBSTot e vNFTot no total; corrigir o texto da aba para o que de fato acontece.

**Verificação.** grep por IBSCBS e cClassTrib em src e supabase: nenhum resultado; as alíquotas de IBS, CBS e IS só aparecem em apoio.jsx, ModalFiscal.jsx e itensFiscal.js, nunca no montador. ModalFiscal.jsx:28-35 (ALIQUOTAS) e o aviso da aba Reforma (cerca da linha 255): "Campos obrigatórios desde jan/2026 no layout NFC-e ... IBS substitui ICMS, CBS substitui PIS/COFINS", enquanto a nota não leva nada disso: a tela promete o que o XML não faz, defeito que vale por si. XSD oficial (minha cópia): IBSCBS com minOccurs 0 e já com campos novos do Simples (tpRegimeIBSCBS, cAtivSN), o que confirma que os grupos existem no leiaute. A data de obrigatoriedade para o Simples (04/01/2027) e o adiamento da 1115 não conferi em fonte oficial; continuam a confirmar com o contador.

## E-8, O CEST é cadastrado mas nunca vai para a nota

- Gravidade: alto. Tipo: bug. Impede emitir: sim. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: src/features/fiscal/regras/nfceXml.js, src/features/fiscal/desktop/impostos/ModalFiscal.jsx

**O que acontece.** montarItemFiscal devolve o CEST do produto, mas montarDet não escreve a tag CEST. Produto com substituição tributária, como refrigerante, cerveja e água (CSOSN 500, CFOP 5405), precisa informar o CEST, e a Sefaz recusa sem ele (rejeição 806, código a confirmar no MOC). Praticamente todo restaurante vende bebida nessas condições.

**Para quem usa.** A venda de qualquer bebida com substituição tributária volta recusada, mesmo com o CEST preenchido certinho na tela.

**Evidência.** nfceItemFiscal.js:88-89 (resultado.cest); nfceXml.js:220-238 (prod sem CEST; no leiaute a ordem é NCM, NVE, CEST, indEscala, CNPJFab, cBenef, EXTIPI, CFOP). Sonda 04_simples_500_cest.xml com cest 0300700 no cadastro: grep -c CEST no XML gerado = 0.

**Correção sugerida.** Incluir tagOpc("CEST") entre NCM e CFOP, só com dígitos, e cobrar o CEST na tela quando o CSOSN ou o CST for de substituição tributária.

**Verificação.** nfceItemFiscal.js:88-89 devolve cest; nfceXml.js:220-238 monta prod sem CEST. Minha sonda 04_csosn500_cest com cest 0300700 e CFOP 5405: o XML gerado tem zero ocorrências de CEST (e passa no esquema, porque o CEST é opcional no XSD). Doc oficial do XSD: CEST "identifica a mercadoria sujeita aos regimes de substituição tributária". O dado que a tela coleta é jogado fora, defeito por si; o código de rejeição 806 não abri em fonte oficial e segue a confirmar.

## F-7, A nota em contingência sai sem data e motivo da contingência e com o QR Code versão 2

- Gravidade: alto. Tipo: bug. Impede emitir: sim. Quem resolve: codigo. Esforço: medio.
- Arquivos: src/features/fiscal/regras/nfceXml.js, src/features/fiscal/regras/nfceQrCode.js, supabase/functions/emitir-nfce/index.ts, supabase/functions/reenviar-nfce/index.ts

**O que acontece.** Quando a Sefaz não responde, a emitir-nfce refaz a nota com tpEmis 9 e tenta transmitir de novo. O reenvio retransmite depois o mesmo XML assinado. Só que o ide não leva dhCont nem xJust, porque o montador não aceita esses campos. Rejeição esperada: 557, 'A Justificativa de entrada em contingência deve ser informada' (confirmar). Além disso, a NT 2025.001 criou o QR Code versão 3 e, segundo fontes de mercado, ele passou a ser obrigatório nas notas em contingência. A Receita Estadual do RS publicou uma página sobre as regras de validação da NT 2025.001 em 01/09/2025, que não abriu aqui (confirmar). O código usa a versão 2 nos dois caminhos.

**Para quem usa.** Em queda da Sefaz ou da internet, o cliente leva um cupom de uma nota que vai ser recusada quando for transmitida. A venda fica sem documento fiscal válido, e o dono só descobre depois.

**Evidência.** Sonda: XML com tpEmis 9 sai sem dhCont e sem xJust ('dhCont/xJust com tpEmis 9: false'). nfceXml.js:349-369 (ide sem esses campos); emitir-nfce/index.ts:501-510 (troca para 9 na mesma venda); nfceQrCode.js:84 e :183 (const versao = "2"). Fontes: https://atendimento.receita.rs.gov.br/01-09-2025-regras-de-validacao-da-nt-2025-001 (oficial, não abriu), https://www.avalara.com/br/pt/blog/2025/09/nt-qrcode-versao3-nfe-nfce.html (mercado).

**Correção sugerida.** Passar dhCont (a hora de entrada, a mesma de contingencia_desde) e xJust (frase fixa de 15 a 256 caracteres) no ide quando tpEmis for 9. Confirmar na NT 2025.001 qual versão de QR vale no RS para contingência e implementar a versão 3 se for o caso. Criar teste da nota de contingência completa.

**Verificação.** Sonda: XML com tpEmis 9 sai sem dhCont e xJust (ide em nfceXml.js:347-369; emitir-nfce/index.ts:500-510 troca para 9 na mesma venda). O XSD oficial tem dhCont e xJust (15 a 256 caracteres) com a anotação 'Informar apenas para tpEmis diferente de 1'; a regra 557 não abriu. Achei algo mais forte, conferido no schema: o QR de contingência de nfceQrCode.js:183-188 (chave, 2, tpAmb, hex do dhEmi inteiro, vNF, vICMS, digVal em 40 hex, ID do CSC com zeros, hash) não casa com nenhum padrão de qrCode do XSD oficial; o V2 offline pede dia de 01 a 31, vNF, digVal em 56 hex e ID do CSC sem zero à esquerda, e o V3 offline tem outro formato. Toda nota de contingência reprova no schema, com ou sem 557. ACHADO NOVO, fora da lista e provavelmente crítico: o QR online (nfceQrCode.js:84-86) completa o ID do CSC com zeros ('000001', fixado em nfceQrCode.test.js:33), e o padrão V2 online do XSD é '(0|[1-9]{1}([0-9]{1,5})?)', sem zero à esquerda; o tutorial (tutoriaisFiscais.js:49) diz que o ID vem como 000001. Validei: com ID 1 o QR não casa com padrão nenhum; com 123456 casa com o V2 online. Se o ID do CSC tiver menos de 6 dígitos significativos, toda nota normal também reprova. A exigência do QR versão 3 em contingência no RS (NT 2025.001) não abriu e segue confirmar.

## S-1, O caixa não consegue emitir nota: a função lê o cadastro fiscal com a sessão dele, e o banco só deixa gerente e admin lerem itens_fiscal

- Gravidade: alto. Tipo: bug. Impede emitir: sim. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: supabase/functions/emitir-nfce/index.ts, supabase/functions/_shared/guardaEntrada.ts, supabase/migrations/20240108_fix_jwt_role_claim.sql

**O que acontece.** A emitir-nfce aceita caixa, gerente e admin, mas busca NCM, CFOP e ICMS de cada produto na tabela itens_fiscal usando o cliente com o token de quem chamou. A única policy permissiva de itens_fiscal libera só gerente e admin. Para o caixa a leitura volta vazia sem erro, e todo produto aparece como 'sem cadastro fiscal'.

**Para quem usa.** Com a nota ligada, toda venda fechada por um usuário caixa volta dizendo que todos os produtos estão sem cadastro fiscal, mesmo cadastrados. A nota não sai, a fila de pendentes cresce e o dono é mandado cadastrar o que já cadastrou. Só as vendas fechadas pelo admin emitem.

**Evidência.** Produção, pg_policies de itens_fiscal: só 'itens_fiscal_all_gerente_admin' (PERMISSIVE, ALL, gastro_role IN ('gerente','admin')) e a RESTRICTIVE de tenant. guardaEntrada.ts:46 PAPEIS_FISCAL_EMISSAO = admin, gerente, caixa. emitir-nfce/index.ts:99-103 cria o cliente com o Authorization do chamador; :268-272 passa esse cliente a enriquecerItensFiscais; :902-908 faz .from('itens_fiscal').select(...).in('item_id', ids); :918-921 joga todo item sem linha em faltando; :329-337 responde 422 'Cadastro fiscal pendente'. No navegador o 422 vira 'erro' e a nota fica na fila para sempre (useDrenoFilaOffline.js:162-165). Produção: cada um dos dois estabelecimentos tem 2 usuários caixa e nenhum gerente. Nenhum cenário de banco testa leitura de itens_fiscal pelo caixa (só o 99, de gravação).

**Correção sugerida.** Criar policy permissiva FOR SELECT em itens_fiscal para caixa (a RESTRICTIVE continua isolando por estabelecimento), ou fazer a emitir-nfce ler itens_fiscal com o cliente do servidor filtrando por config.tenant_id. Cenário de banco: caixa do estabelecimento A lê itens_fiscal de A e não lê os de B.

**Verificação.** Produção, pg_policies de itens_fiscal: só 'itens_fiscal_all_gerente_admin' (PERMISSIVE ALL, gastro_role IN ('gerente','admin')) e a RESTRICTIVE de tenant. Para SELECT o caixa não passa em nenhuma permissiva, então lê zero linhas sem erro. O papel vem de custom_access_token_hook (produção), que grava gastro_role = users.role, então o caixa chega com 'caixa'. emitir-nfce/index.ts:99-103 cria o cliente com o Authorization do chamador, :268-272 passa esse cliente a enriquecerItensFiscais, :902-908 lê itens_fiscal com ele, :918-921 joga o item sem linha em faltando, :329-337 responde 422. fiscal.js transforma o 422 em 'erro', useFinalizarPagamento enfileira e useDrenoFilaOffline (ramo final de reemitirNfceOffline) mantém na fila. Nenhuma migration do repositório cria policy de SELECT para caixa (só 20240107 e 20240108 citam a policy). Produção, public.users: 70a98f27 com 3 admin, 1 caixa ativo e 1 inativo; d96e3643 com 1 admin e 2 caixas ativos; nenhum gerente. Pequena correção: o 70a98f27 tem 1 caixa ativo, não 2.

## S-2, Certificado vencido ou recusado faz o caixa vender sem nota, sem aviso, e a fila joga fora as notas que esperavam

- Gravidade: alto. Tipo: bug. Impede emitir: sim. Quem resolve: codigo. Esforço: medio.
- Arquivos: supabase/functions/emitir-nfce/index.ts, supabase/functions/_shared/credenciaisFiscais.ts, src/features/fiscal/dados/fiscal.js, src/app/useDrenoFilaOffline.js, src/features/pdv/hooks/useFinalizarPagamento.js, src/features/pdv/hooks/usePdv.js

**O que acontece.** Quando o certificado do cofre vence, não abre ou é de outro CNPJ, a emitir-nfce responde 412, o mesmo código de 'estabelecimento não emite'. O navegador trata todo 412 como emissão desligada: fecha o aviso do cupom, não põe na fila e ainda tira da fila as notas que estavam esperando internet.

**Para quem usa.** No dia em que o certificado vence com a nota ligada em Produção, todas as vendas passam a sair sem documento fiscal, sem nenhum aviso para o caixa e sem pendência para emitir depois. As vendas feitas sem internet que esperavam na fila também perdem a nota. O dono descobre na fiscalização.

**Evidência.** emitir-nfce/index.ts:241-244 devolve 412 quando carregarCredenciaisDoEmitente recusa (vencido em certificadoA1.js:161-163; arquivo que não abre ou CNPJ diferente em credenciaisFiscais.ts:256-259). fiscal.js:107-117: '412 = o estabelecimento não emite ... a venda sai sem nota, não é erro nem pendência', e guarda ligada=false por um minuto. useFinalizarPagamento.js:190 e usePdv.js:447-450 fecham o aviso; useDrenoFilaOffline.js:157 tira a nota da fila. Produção: tenant_certificado_fiscal.valido_ate = 2026-12-16 15:31 UTC, já vencido.

**Correção sugerida.** A emitir-nfce devolver um motivo próprio para certificado recusado (por exemplo motivo 'certificado', com a frase da trava), separado de 'sem configuração' e 'emissão desligada'. O navegador trata esse motivo como erro visível: aviso fixo no caixa ('O certificado digital venceu, a nota desta venda não saiu. Avise o dono.'), nota mantida na fila e no contador de pendentes. Teste de fiscal.js para 412 com motivo certificado.

**Verificação.** credenciaisFiscais.ts:47-50 (não 256-259, o arquivo tem 54 linhas) devolve motivo 'recusado' quando o arquivo não abre ou quando conferirCertificadoDoEmitente recusa (certificadoA1.js:150-163: CNPJ diferente, ainda não válido, vencido). emitir-nfce/index.ts:241-244 devolve 412 com essa mensagem, só depois de passar por config.ativo = true (:155-157). fiscal.js:113-116 trata todo 412 como 'desligada' e guarda ligada=false por um minuto (então as vendas do minuto seguinte nem chamam a função). useFinalizarPagamento.js:190 repassa 'desligada' sem enfileirar; usePdv.js:447-450 fecha o aviso do cupom; useDrenoFilaOffline.js reemitirNfceOffline devolve sucesso para 'desligada' e tira a nota da fila. reenviar-nfce/index.ts:122-125 faz o mesmo 412. Produção: tenant_certificado_fiscal.valido_ate = 2026-12-16 15:31:44 UTC, já vencido. Atenuante: a regra do dono de 2026-12-03 (fiscal.js:45-48) pede silêncio para 'sem certificado ou emissão desligada', mas foi escrita para quem não emite; certificado vencido com a emissão ligada cai no mesmo silêncio por acidente. O único aviso é o cartão do Painel (PrecisaAtencao.jsx:29-32).

## S-3, Em produção nenhum estabelecimento consegue emitir: add-on no estabelecimento errado, certificado vencido, sem CSC e emissão desligada

- Gravidade: alto. Tipo: operacao. Impede emitir: sim. Quem resolve: dono. Esforço: pequeno.
- Arquivos: src/features/pdv/hooks/useFinalizarPagamento.js, src/features/fiscal/desktop/PainelFiscal.jsx, src/features/fiscal/desktop/CertificadoDigital.jsx

**O que acontece.** A configuração fiscal e o add-on de nota estão em estabelecimentos diferentes, e o que tem a configuração ainda falta tudo para emitir.

**Para quem usa.** Nem a nota de teste (homologação) sai hoje. No estabelecimento com o add-on, a emissão nem é tentada porque não há configuração. No que tem configuração, o caixa nem chama a emissão por falta do add-on, e se chamasse a função recusaria pelo certificado vencido e pela falta do CSC.

**Evidência.** Consulta de produção cruzando os dois tenants (só leitura, sem segredo): tenant 70a98f27 (plano avancado) tem tenant_addons 'nfe' ativo, sem tenant_fiscal_config e sem certificado. Tenant d96e3643 (plano avancado) tem tenant_fiscal_config (uf RS, ambiente 2, ativo false, csc_id nulo, proximo_numero 1, contingência desligada) e tenant_certificado_fiscal com valido_ate 2026-12-16 15:31 UTC, tem_csc false, atualizado em 2026-12-03, mas não tem o add-on. itens_fiscal tem 0 linhas nos dois. O PDV só chama a emissão quando addonHabilitado('nfe') (useFinalizarPagamento.js:173).

**Correção sugerida.** Dono: decidir qual estabelecimento emite e ligar o add-on nele pelo Console (desligar do outro se não for usar); renovar o certificado A1 do CNPJ (custo da certificadora, aproximadamente R$ 150 a R$ 300 por ano conforme a certificadora, confirmar preço; não há alternativa gratuita, a NFC-e exige certificado ICP-Brasil); gerar o CSC de homologação no portal da Sefaz-RS (gratuito) e informar senha e ID; cadastrar NCM e CFOP dos produtos; ligar a emissão em Homologação e fazer a primeira nota de teste. Só depois de S-1 e S-2 corrigidos o caixa consegue emitir.

**Verificação.** Consulta de produção feita agora (só metadados, sem segredo): tenant 70a98f27, plano avancado, tenant_addons nfe ativo=true, sem tenant_fiscal_config e sem tenant_certificado_fiscal. Tenant d96e3643, plano avancado, sem nenhum add-on, com tenant_fiscal_config uf RS, ambiente 2, ativo false, csc_id nulo, proximo_numero 1, serie 1, contingencia_ativa false, e certificado com valido_ate 2026-12-16T15:31:44Z, tem_csc false, csc_secret_id nulo, atualizado_em 2026-12-03. itens_fiscal: 0 linhas no total. nfce_emitidas 0 e nfce_inutilizacoes 0. addonHabilitado (tenant.js:248-251) só olha tenant_addons, e o PDV só chama a emissão com addonHabilitado('nfe') (useFinalizarPagamento.js:173). Ressalva: o preço do certificado A1 citado não foi conferido (fica 'confirmar'), e S-2 não é pré-requisito para a primeira nota sair; só S-1 é, para vendas fechadas por caixa.

## T-2, Em produção, quem configurou a nota não tem o add-on, e quem tem o add-on não configurou

- Gravidade: alto. Tipo: operacao. Impede emitir: sim. Quem resolve: dono. Esforço: pequeno.
- Arquivos: src/features/pdv/hooks/useCheckout.js, src/features/fiscal/desktop/PainelFiscal.jsx, src/features/fiscal/regras/preenchimentoFiscal.js

**O que acontece.** O caixa só pede o CPF e só chama a emissão quando o add-on nfe está ligado. A Configuração fiscal não olha o add-on em lugar nenhum. Resultado no estado atual: (a) o estabelecimento que tem a configuração fiscal pode completar tudo e ver "Nota fiscal ligada. As vendas saem com NFC-e.", mas o caixa dele nunca emite, porque o add-on está desligado. (b) O estabelecimento com o add-on ativo e sem configuração vê a janela "CPF na nota fiscal" em TODA venda, com o botão "Emitir sem CPF", e nenhuma nota sai, sem aviso nenhum (regra do dono de 2026-12-03). A pergunta de CPF aparece mesmo quando a emissão está desligada.

**Para quem usa.** Um dono acredita que está emitindo e não está. O outro responde a uma pergunta inútil sobre CPF a cada venda e ainda lê "Emitir" num botão que não emite nada.

**Evidência.** Produção, só leitura: select a.addon_codigo, a.ativo, (a.tenant_id = c.tenant_id) from tenant_addons a left join tenant_fiscal_config c on c.tenant_id = a.tenant_id where a.addon_codigo in ('nfe','tef') devolveu uma linha: nfe, ativo true, sem configuração fiscal correspondente. tenant_fiscal_config tem 1 linha (RS), de outro estabelecimento. useCheckout.js:378-385 (abre a janela do CPF só pelo add-on). useFinalizarPagamento.js:173-176 (add-on e depois emissaoFiscalLigada). PainelFiscalPage.jsx e PainelFiscal.jsx sem nenhuma consulta ao add-on. preenchimentoFiscal.js:161-162 ("As vendas saem com NFC-e").

**Correção sugerida.** Dono: decidir e ligar o add-on nfe no estabelecimento que está configurando a nota, e conferir o add-on do outro. Código: na Configuração fiscal, mostrar o add-on como passo ("Nota fiscal não está no seu plano, fale com a Kora") e só dizer "ligada" quando add-on e emissão estiverem ligados. No caixa, abrir a janela do CPF só quando emissaoFiscalLigada() for verdadeiro.

**Verificação.** Produção, só leitura, refeito: tenant_addons com addon_codigo nfe tem uma linha ativo true e sem tenant_fiscal_config correspondente (mesma_config null). A única tenant_fiscal_config (RS, ambiente 2, ativo false) é de um estabelecimento sem add-on nfe ativo (exists em tenant_addons deu false). Código: useCheckout.js:381-384 abre a janela do CPF só pelo add-on, sem olhar a emissão; useFinalizarPagamento.js:173-176 exige add-on e depois emissaoFiscalLigada(); fiscal.js:58-60 lê só ativo da config, e sem linha vira desligada, sem aviso. PainelFiscal.jsx não tem nenhuma referência a add-on (grep vazio), e a rota /app/fiscal (rotas/estabelecimento.jsx:93) só pede a permissão configuracoes. Já as pendências olham o add-on (usePendenciasDeConfiguracao.js:19), o que confirma a incoerência. preenchimentoFiscal.js:161-162 diz "As vendas saem com NFC-e" só por ativo.

## T-3, O motivo da rejeição da Sefaz nunca chega à tela, e não existe tradução nem o que fazer

- Gravidade: alto. Tipo: bug. Impede emitir: não. Quem resolve: codigo. Esforço: medio.
- Arquivos: src/features/fiscal/dados/fiscal.js, src/features/fiscal/regras/nfceMensagem.js, src/features/fiscal/dados/fiscal.test.js, src/features/fiscal/dados/nfceEmitidasRepo.js, src/features/fiscal/desktop/HistoricoNfce.jsx, src/features/fiscal/regras/reenvioNfce.js

**O que acontece.** Na rejeição, a função de emissão devolve cStat e xMotivo, sem o campo detalhe. O app monta o resultado só com detalhe ?? error e descarta cStat e xMotivo. A frase da janela procura o motivo em detalhe, então o caixa vê só "A SEFAZ não aceitou esta nota.". O teste do app esconde o problema, porque simula a resposta com detalhe, um formato que a função não usa. Também não existe tabela que traduza os códigos mais comuns (IE do emitente, NCM inexistente, CSC ou QR inválido, duplicidade, total que não fecha, data fora do prazo) para português do dia a dia com o próximo passo. Notas emitidas não lê x_motivo, e o reenvio informa só "N notas recusadas pela SEFAZ".

**Para quem usa.** O dono sem contador ao lado não tem como saber por que a nota foi recusada, nem o que corrigir. Nem o texto técnico da Sefaz aparece para ele repassar ao contador.

**Evidência.** emitir-nfce/index.ts:541-557 (resposta com status, cStat e xMotivo, sem detalhe) e :374-390 (idem, na nota reaproveitada). fiscal.js:118-138 (resultado sem cStat e xMotivo, detalhe: json?.detalhe ?? json?.error). nfceMensagem.js:35-44 (motivo vem de detalhe). fiscal.test.js:60-64 simula {status:'rejeitada', detalhe:'cStat 217'}. nfceEmitidasRepo.js:25-26 (COLUNAS_LISTA sem x_motivo). reenvioNfce.js:41. Sonda com a resposta no formato real ({status:'rejeitada', cStat:'373', xMotivo:'Rejeicao: ...'}) deu detalhe null e motivo null.

**Correção sugerida.** Levar cStat e xMotivo no resultado de emitirDocumentoFiscal. Criar regras/nfceRejeicoes.js (função pura com teste) que traduza os códigos mais comuns em título, o que fazer e onde, e cair no xMotivo limpo quando o código não estiver na tabela. Mostrar o motivo traduzido na janela, na linha da nota rejeitada em Notas emitidas e no resumo do reenvio. Corrigir o teste para usar o formato real da resposta.

**Verificação.** emitir-nfce/index.ts:541-557 responde a rejeição com status, cStat e xMotivo, sem detalhe; :374-390 igual na nota reaproveitada. fiscal.js:118-138 monta o resultado sem cStat e xMotivo, com detalhe: json?.detalhe ?? json?.error. nfceMensagem.js:35-44 tira o motivo de detalhe. fiscal.test.js:60-64 simula {status:'rejeitada', detalhe:'cStat 217'}, formato que a função não usa. nfceEmitidasRepo.js:25-26 (COLUNAS_LISTA sem x_motivo). reenvioNfce.js:37-41 só conta "notas recusadas pela SEFAZ". grep de xMotivo no app: só CancelarNfce e InutilizarNumeracao usam. Sonda minha com {status:'rejeitada', cStat:'373', xMotivo:'Rejeicao: ...'}: status rejeitada, detalhe null, motivo null, título "A SEFAZ não aceitou esta nota.".

## T-4, Venda com nota rejeitada ou não emitida não tem onde emitir de novo, mas as mensagens mandam para lá

- Gravidade: alto. Tipo: lacuna. Impede emitir: não. Quem resolve: codigo. Esforço: medio.
- Arquivos: src/features/fiscal/desktop/HistoricoNfce.jsx, src/features/fiscal/regras/nfceMensagem.js, src/features/fiscal/dados/nfceEmitidasRepo.js

**O que acontece.** As frases do desfecho dizem "emita a nota de novo em Gestão › Notas emitidas". Essa ação não existe. Em Notas emitidas cada linha só tem Reimprimir e Cancelar. A nota rejeitada mostra "não há cupom válido para reimprimir" e "não há nota válida para cancelar", e a venda que nunca gerou nota nem aparece na lista. A fila local só reemite o que deu erro de rede. Rejeitada no caixa não entra na fila, e emitirDocumentoFiscal só é chamada na finalização e na fila. Toda venda rejeitada fica sem nota para sempre.

**Para quem usa.** O caixa segue a instrução da tela, não acha o botão, e a obrigação fiscal daquela venda fica em aberto sem ninguém saber.

**Evidência.** nfceMensagem.js:38, 71, 80 (mandam emitir de novo em Notas emitidas). HistoricoNfce.jsx:259-262 (ações só Reimprimir e Cancelar). nfceReimpressao.js:220-221. CancelarNfce.jsx:186-187. grep de emitirDocumentoFiscal em src: só useFinalizarPagamento.js e useDrenoFilaOffline.js. useFinalizarPagamento.js:191-192 (só status erro vai para a fila).

**Correção sugerida.** Adicionar "Emitir de novo" na linha da nota rejeitada e uma lista "Vendas sem nota" (vendas do período sem linha autorizada em nfce_emitidas), com o motivo traduzido (T-3) e o botão. A emissão já é idempotente por venda. Enquanto o botão não existir, trocar o texto das mensagens para não prometer um caminho que não existe.

**Verificação.** nfceMensagem.js:38, :71 e :80 mandam emitir de novo em "Gestão › Notas emitidas". HistoricoNfce.jsx:259-262 só tem BotaoReimprimirNfce e CancelarNfce por linha. nfceReimpressao.js:81-82 (e não 220-221, como citado) diz "não há cupom válido para reimprimir"; CancelarNfce.jsx:186-187 diz "não há nota válida para cancelar". grep de emitirDocumentoFiscal em src: só useFinalizarPagamento.js:188 e useDrenoFilaOffline.js:151; grep de emitir-nfce fora disso só em comentários. useFinalizarPagamento.js:191-192 enfileira só status erro; useDrenoFilaOffline.js:154 tira rejeitada da fila. reenviar-nfce/index.ts:131-136 só lê status pendente. Nenhum botão de emitir de novo existe em src.

## T-5, O cupom fiscal mostra o total sem a taxa de serviço e sem o acréscimo (C18 da varredura, ainda aberto)

- Gravidade: alto. Tipo: bug. Impede emitir: não. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: src/features/fiscal/regras/nfceDanfe.js, src/features/fiscal/desktop/CupomNfce.jsx, src/features/fiscal/regras/nfceDanfe.test.js

**O que acontece.** A taxa de serviço e o acréscimo entram na nota como vOutro por item, e o vNF do XML soma esse valor. O cupom calcula "Total a pagar" como produtos menos desconto e ignora vOutro. Numa conta de R$ 100 com 10% de serviço, o papel diz "Total a pagar R$ 100,00" e logo abaixo "PIX R$ 110,00". O cupom não fecha e fica diferente da nota autorizada.

**Para quem usa.** Num restaurante, 10% de serviço é rotina. O cliente recebe um documento fiscal em que o total é menor que o valor pago e diferente do que a consulta da Sefaz mostra.

**Evidência.** nfceDanfe.js:127-148 (soma só vProd e vDesc, valorTotal = valorProdutos - valorDesconto). nfceVenda.js:105-107 (taxa e acréscimo em vOutro). docs/09_BACKLOG/varredura_2026-12-17.md, C18, fora da lista de corrigidos. Sonda com venda de R$ 100 mais taxa de R$ 10: "Total a pagarR$ 100,00" e "PIXR$ 110,00".

**Correção sugerida.** Somar vOutro dos itens em montarDanfeNfce, mostrar a linha "Taxa de serviço e acréscimos" e calcular o total como produtos menos desconto mais outros, com teste que bate o total do cupom com o vNF.

**Verificação.** nfceDanfe.js:127-148 soma só vProd e vDesc e faz valorTotal = valorProdutos - valorDesconto; o arquivo não lê vOutro. nfceVenda.js:105-114 rateia taxa e acréscimo em vOutro. CupomNfce.jsx:129-132 mostra "Total a pagar" com esse valor. varredura_2026-12-17.md:190 (C18) não está na tabela de corrigidos (linhas 7-20, "Demais, Abertos"). Sonda minha: venda de R$ 100 com valorTaxa 10 e PIX 110 deu itens com vOutro 10, totais.valorTotal "100,00" e pagamento PIX "110,00".

## T-9, Com o certificado vencido, a nota some calada no caixa, e o quadro da Configuração marca o certificado como Feito

- Gravidade: alto. Tipo: ux. Impede emitir: não. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: src/features/fiscal/dados/fiscal.js, src/features/pdv/hooks/usePdv.js, src/features/fiscal/regras/preenchimentoFiscal.js, src/features/fiscal/regras/nfceMensagem.js

**O que acontece.** Quando o certificado está vencido, é de outro CNPJ ou não abre, a função responde 412 com uma frase boa ("Este certificado venceu em ... Renove com a certificadora"). O app trata todo 412 como "desligada": a janela fecha, a nota não entra na fila, nada é dito ao caixa e a venda sai sem nota. Isso se repete em toda venda. Na Configuração fiscal, o quadro "Situação da nota fiscal" marca "Certificado digital, Feito" só porque existe ficha, mesmo vencida, e pode mostrar "Tudo pronto para emitir". O selo Vencido só aparece no quadro do certificado, mais abaixo. O certificado de produção venceu em 2026-12-16.

**Para quem usa.** O caixa vende o dia inteiro achando que as notas saem. O dono só descobre se abrir o painel inicial.

**Evidência.** credenciaisFiscais.ts:48-51 (vencido, outro CNPJ ou ilegível viram recusado). emitir-nfce/index.ts:242-244 (412). fiscal.js:113-116 (412 vira desligada e guarda "desligada" por um minuto). usePdv.js:448-451 (desligada fecha a janela). preenchimentoFiscal.js:134 (feito: !!ficha). Sonda: 412 com a frase do vencimento devolveu status desligada. Produção: tenant_certificado_fiscal vencido em 2026-12-16 (dado do enunciado). Atenuante: PrecisaAtencao.jsx:31 avisa no painel inicial.

**Correção sugerida.** Separar no app o 412 "emissão desligada" do 412 "certificado recusado" (a função já manda o motivo). No segundo caso, mostrar na janela "A nota não saiu: o certificado digital venceu em DD/MM. Avise o responsável" e manter a venda em "Vendas sem nota" (T-4). No quadro da Configuração, certificado vencido conta como Falta, com o texto "Vencido em DD/MM, envie o novo".

**Verificação.** credenciaisFiscais.ts:48-51 (arquivo que não abre ou CNPJ e validade recusados viram recusado); certificadoA1.js:162 ("Este certificado venceu em ... Renove com a certificadora e envie o novo."). emitir-nfce/index.ts:241-244 responde 412 com essa frase. fiscal.js:113-116 trata todo 412 como desligada e guarda desligada por 60 segundos (fiscal.js:51). usePdv.js:448-451 fecha a janela em desligada; useFinalizarPagamento.js:190 não enfileira. preenchimentoFiscal.js:129 e :134 (certificado conta como feito e sem falta só por existir ficha), então PainelFiscal.jsx:251-253 pode dizer "Tudo pronto para emitir". Sonda minha: 412 com a frase do vencimento devolveu status desligada. Produção, só leitura: tenant_certificado_fiscal valido_ate 2026-12-16 15:31 UTC, tem_csc false, do mesmo estabelecimento da config. Hoje sem efeito real porque essa config está com ativo false e sem add-on.

## T-10, No celular, a nota é emitida sem nenhuma tela: sem CPF, sem cupom para entregar e sem aviso de rejeição

- Gravidade: alto. Tipo: lacuna. Impede emitir: não. Quem resolve: codigo. Esforço: medio.
- Arquivos: src/features/pdv/hooks/usePdvCelular.js, src/pages/mobile/modulos/pdv/PdvModulo.jsx

**O que acontece.** O PDV rápido do celular chama finalizarPagamento sem onNfce e com dest null. A nota é emitida em segundo plano, o consumidor não pode pedir CPF na nota, o operador não vê se a nota foi autorizada, rejeitada ou ficou na fila (no IndexedDB do celular), e não existe como entregar o cupom fiscal: o botão do celular imprime o comprovante não fiscal. O cupom só pode ser reimpresso depois, no computador, em Notas emitidas.

**Para quem usa.** A venda feita no celular sai sem o cupom fiscal na mão do cliente, e uma rejeição passa sem ninguém ver.

**Evidência.** usePdvCelular.js:260-272 (sem onNfce, dest: null, comentário "sai anônima, de forma explícita"). useFinalizarPagamento.js:181 e 193 (onNfce opcional). usePdvCelular.js:285-293 (imprime montarComprovantePagamento, não o cupom fiscal).

**Correção sugerida.** No celular, repetir o fluxo do caixa numa versão compacta: pergunta opcional de CPF, situação da nota na tela de concluído (emitindo, autorizada, rejeitada com motivo) e Imprimir cupom fiscal pelo Kora Printer (T-7). O mesmo hook de estado serve para o computador e para o celular (ADR-015).

**Verificação.** usePdvCelular.js:260-272 chama finalizarPagamento com dest null e com o quarto argumento só { semComanda: true }, sem onNfce. useFinalizarPagamento.js:62 (onNfce opcional na assinatura), :181 e :193 (onNfce?.). usePdvCelular.js:285-294 imprime montarComprovantePagamento, não o cupom fiscal. grep de nfce, nota fiscal e cpf em src/pages/mobile/modulos/pdv: nada. A nota sai em segundo plano sem nenhum retorno na tela do celular.

## C-4, Venda cancelada com nota em contingência vira nota autorizada sem venda, e o pedido de nota de venda cancelada fica preso na fila do aparelho para sempre

- Gravidade: medio. Tipo: bug. Impede emitir: não. Quem resolve: codigo. Esforço: medio.
- Arquivos: src/features/fiscal/dados/fiscal.js, src/context/CaixaProvider.jsx, src/features/caixa/regras/avisosDoCancelamento.js, supabase/functions/reenviar-nfce/index.ts, src/app/useDrenoFilaOffline.js

**O que acontece.** Ao cancelar uma venda, o sistema só confere se existe nota 'autorizada'. Se a nota está 'pendente' em contingência, não sai aviso. O reenvio transmite a nota sem olhar a venda, ela é autorizada e os 30 minutos para cancelar passam sem ninguém saber. No outro caminho, o pedido de nota guardado no aparelho não sai da fila quando a venda é cancelada: a função recusa com 409, o app entende como 'erro' e repete a cada minuto.

**Para quem usa.** O estabelecimento passa a ter nota autorizada para uma venda que não aconteceu e paga imposto sobre ela. Na tela de Notas emitidas, '1 nota ainda não foi emitida' aparece para sempre por causa de uma venda que já foi cancelada.

**Evidência.** vendaTemNotaAutorizada (src/features/fiscal/dados/fiscal.js:328-336) filtra status 'autorizada'. É chamada em CaixaProvider.jsx:385 e alimenta avisosDoCancelamento.js:150-154. reenviar-nfce/index.ts:133-143 lê só id, chave, xml, xml_tipo e tentativas, e transmite sem consultar vendas. O pedido entra na fila em useFinalizarPagamento.js:186-192. Na emissão, conferirNotaComVenda recusa venda cancelada (nfceConferencia.js:23-25), que vira HTTP 409 (emitir-nfce/index.ts:186-189). Como res.ok é falso, o status fica 'erro' (fiscal.js:117), e reemitirNfceOffline devolve manterNaFila (useDrenoFilaOffline.js:162-165), sem limite de tentativas. Nenhum trecho do cancelamento de venda mexe na op 'emitir_nfce' (grep emitir_nfce em src).

**Correção sugerida.** (1) O aviso de cancelamento de venda considera também a nota pendente: 'a nota desta venda está esperando a SEFAZ; quando for autorizada, cancele'. Melhor ainda: a reenviar-nfce lê vendas.cancelada e, se a venda foi cancelada, transmite e marca a nota para cancelamento imediato, com o prazo visível ao gerente. (2) O 409 venda_cancelada tira a op da fila com registro. (3) Cancelar a venda remove a op emitir_nfce dela da fila local.

**Verificação.** vendaTemNotaAutorizada (fiscal.js:328-338) filtra só status 'autorizada'; CaixaProvider.jsx:385 a chama e avisosDoCancelamento.js:150-154 só avisa nesse caso. reenviar-nfce/index.ts:133-143 lê id, chave, xml, xml_tipo e tentativas e transmite sem olhar vendas. Fila: conferirNotaComVenda recusa venda cancelada (nfceConferencia.js:23-25), vira 409 (emitir-nfce/index.ts:186-189), fiscal.js:117 transforma em 'erro', useDrenoFilaOffline.js:165 devolve manterNaFila e fila.js:181 só faz 'continue', sem limite. grep emitir_nfce em src: nenhum trecho do cancelamento de venda mexe na op. Rebaixo para médio: a nota autorizada sem venda exige contingência junto com cancelamento, e hoje a nota de contingência nem é autorizada (C-1); o lado da fila é um aviso permanente sem gastar número, porque o 409 vem antes da reserva.

## C-5, Números pulados sem controle: o sistema cria buracos na numeração, não lista quais são e não lembra o prazo para inutilizar

- Gravidade: medio. Tipo: lacuna. Impede emitir: não. Quem resolve: codigo. Esforço: medio.
- Arquivos: supabase/functions/emitir-nfce/index.ts, src/features/fiscal/regras/nfceIdempotencia.js, src/app/useDrenoFilaOffline.js, src/features/fiscal/desktop/InutilizarNumeracao.jsx, src/features/fiscal/desktop/HistoricoNfce.jsx, src/features/fiscal/desktop/CancelarNfce.jsx

**O que acontece.** Três caminhos deixam número sem nota. (1) Uma falha depois de reservar o número volta como 502, entra na fila do aparelho e, a cada minuto, reserva outro número. Foi o caso da cortesia, corrigido só para a cortesia. (2) Quando a chave não pode ser montada, o número some sem nenhuma linha. (3) Na nota rejeitada pela SEFAZ, o número não é reaproveitado e a venda reemite com um número novo. Nenhuma tela mostra esses buracos, a faixa a inutilizar é digitada de cabeça e o número fantasma fica 'Pendente' para sempre, inclusive depois de inutilizado.

**Para quem usa.** O dono só descobre os buracos se comparar os números à mão. Passado o dia 10, cada buraco pode ser cobrado como venda sem nota. Os 'Pendentes' que nunca vão sair confundem quem olha a lista.

**Evidência.** emitir-nfce/index.ts:560-593 grava o fantasma 'pendente' sem XML e responde 502. fiscal.js:117 e useFinalizarPagamento.js:191-192 colocam o pedido na fila. A idempotência ignora fantasmas (nfceIdempotencia.js:31-35), então cada passada do dreno reserva outro número. A correção da cortesia (index.ts:172-179) só cobre pagamento zerado. Sem chave, o número fica só num console.error (index.ts:769-771), como o verificador do C4 da varredura de 2026-12-17 já tinha visto. InutilizarNumeracao.jsx pede início e fim digitados, sem sugestão, e nenhuma tela lê nfce_inutilizacoes (grep em src). O CHECK de status em produção aceita só autorizada, rejeitada, pendente e cancelada; não existe 'inutilizada'. CancelarNfce.jsx:184-185 diz 'aguarde a autorização' até para um fantasma. Norma: a inutilização vai até o décimo dia do mês seguinte (cláusula décima sexta do Ajuste SINIEF 19/16, segundo a Consulta AT 28/2022 em normasbrasil.com.br). Pelo Ajuste SINIEF 26/19 (confaz.fazenda.gov.br/legislacao/ajustes/2019/AJ026_19, via resumo de busca), a quebra de sequência sem inutilização constatada a partir do dia 11 é tratada como nota emitida em contingência e não transmitida. Confirmar as duas.

**Correção sugerida.** Criar uma regra pura 'buracosDaNumeracao' (por série e ambiente: números de 1 até proximo_numero menos 1, tirando autorizadas, canceladas, pendentes com XML e faixas já inutilizadas) e um quadro 'Números para inutilizar' em Notas emitidas, com o prazo ('até 10/01') e um botão que preenche a faixa. Depois de inutilizar, marcar os fantasmas (status ou coluna novos, com migration). No dreno, parar de pedir nota da mesma venda depois de alguns 502 seguidos e avisar o gerente, em vez de reservar um número por minuto.

**Verificação.** emitir-nfce/index.ts:562-593 grava o fantasma 'pendente' sem XML e responde 502; fiscal.js:117 vira 'erro' e useFinalizarPagamento.js:191-192 põe na fila; notaReaproveitavel (nfceIdempotencia.js:31-35) ignora pendente sem xml_tipo 'assinado', então cada passada do dreno (60 s, useDrenoFilaOffline.js:36) reserva outro número se a falha se repetir. Sem chave, só console.error (index.ts:769-771). grep nfce_inutilizacoes em src: só em types/database.ts, nenhuma tela lê. InutilizarNumeracao.jsx pede início e fim digitados, e a função inutilizar-nfce só compara com proximo_numero. Produção: CHECK nfce_emitidas_status_valido aceita só autorizada, rejeitada, pendente e cancelada. CancelarNfce.jsx:184-185 mostra 'aguarde a autorização' para qualquer pendente. Rebaixo para médio: a lista já mostra o número de cada rejeitada e de cada fantasma com chave (HistoricoNfce.jsx:283-288), a ferramenta de inutilizar existe, e a falha determinística pós-reserva que alimentaria o laço hoje não tem gatilho conhecido (cortesia corrigida, csc_id validado em validarConfigFiscal.js:86). O prazo do dia 10 e a regra do Ajuste SINIEF 26/19 ficam como confirmar: a busca só achou resumos (normasbrasil, netcpa) e o portal do Confaz não foi aberto.

## C-8, Reenvio sem prazo, sem alarme e com mensagem errada quando o certificado venceu

- Gravidade: medio. Tipo: operacao. Impede emitir: não. Quem resolve: codigo. Esforço: medio.
- Arquivos: src/features/fiscal/hooks/useReenvioAutomaticoNfce.js, src/features/fiscal/desktop/ReenviarPendentesNfce.jsx, src/features/fiscal/regras/reenvioNfce.js, supabase/functions/reenviar-nfce/index.ts

**O que acontece.** A retransmissão só acontece com um computador de caixa, gerente ou admin aberto e logado. A tela mostra quantas notas estão esperando, mas não há quanto tempo nem até quando é preciso transmitir. As tentativas crescem sem limite e nada escala. Uma rejeição no reenvio automático não avisa ninguém. Com o certificado vencido, o botão diz 'tente de novo em alguns minutos' e o aviso continua dizendo que o sistema tenta sozinho, o que nunca vai dar certo.

**Para quem usa.** Uma queda na sexta à noite com o caixa fechado depois pode estourar o prazo sem nenhum aviso. Com o certificado vencido, o gerente aperta 'Reenviar agora' e não descobre o motivo.

**Evidência.** O cron de produção só tem arquivar-operator-logs e vigia-do-banco. reenviar-nfce/index.ts:11-15 e o checklist (docs/NFCE_CHECKLIST_GO_LIVE.md:64) confirmam que não há reenvio no servidor. useReenvioAutomaticoNfce.js:17-46 exige papel, rede e login, e engole a falha (linhas 33-35). ReenviarPendentesNfce.jsx:44-56 mostra só a contagem. Certificado recusado leva a 412 (reenviar-nfce/index.ts:124-126) e a mensagem 'Não foi possível reenviar agora. Tente de novo em alguns minutos.' (reenvioNfce.js:24-26). Lote de 20 (index.ts:44) com até 12 s por nota (nfceTransmissao.ts:38) pode passar do tempo máximo da função de borda (confirmar o limite na documentação do Supabase). Prazo: transmitir até o primeiro dia útil seguinte à emissão (FAQ da Receita RS, via resumo de busca); a Sefaz-PE fala em 24 horas. Confirmar.

**Correção sugerida.** Mostrar a pendente mais antiga e o prazo, por exemplo 'transmitir até segunda, 23h59'. Aviso fixo ao gerente, ou cartão do Jarvas, quando faltar pouco para o prazo e a cada rejeição no reenvio. Mensagem própria para certificado vencido, com o caminho para renovar. Limitar o lote pelo tempo, não pela contagem. Agendamento no servidor (pg_cron mais pg_net, gratuitos) fica como decisão, porque pede credencial de serviço e mudança no gate de papel.

**Verificação.** Produção: cron.job tem só arquivar-operator-logs e vigia-do-banco. reenviar-nfce/index.ts:11-15 e docs/NFCE_CHECKLIST_GO_LIVE.md:64 dizem que não há reenvio no servidor. useReenvioAutomaticoNfce.js:17-46 exige papel, rede e login e engole a falha (33-35). ReenviarPendentesNfce.jsx:44-56 mostra só a contagem e diz 'O sistema tenta de novo sozinho a cada 10 minutos'. Certificado recusado vira 412 (reenviar-nfce/index.ts:124-126), reenviarNotasPendentes devolve ok false (fiscal.js:258) e mensagemDoReenvio mostra 'Tente de novo em alguns minutos' (reenvioNfce.js:24-26). LIMITE_LOTE 20 (index.ts:44) e timeout 12 s. O limite de tempo da função de borda e o prazo de transmissão (primeiro dia útil, segundo resumo de busca citando a Receita RS e o Anexo IV do MOC) ficam como confirmar; as fontes oficiais estão bloqueadas nesta sessão.

## C-9, Prazo de cancelamento contado da emissão, e não da autorização, e nenhum caminho para quem perdeu o prazo

- Gravidade: medio. Tipo: conformidade. Impede emitir: não. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: src/features/fiscal/regras/nfceEventoCancelamento.js, supabase/functions/cancelar-nfce/index.ts, src/features/fiscal/desktop/CancelarNfce.jsx, src/features/caixa/regras/avisosDoCancelamento.js

**O que acontece.** O prazo de 30 minutos é medido a partir do dh_emi. Na nota de contingência autorizada horas depois, o sistema bloqueia um cancelamento que a SEFAZ ainda aceitaria. O aviso de venda cancelada fala em 'depois da emissão', a tela não mostra até que horas dá para cancelar e, fora do prazo, só diz 'Fora do prazo', sem dizer o que fazer.

**Para quem usa.** Uma nota de contingência que precisa ser cancelada fica válida porque o sistema recusou dentro do prazo real. O gerente que perde o prazo fica sem saber o próximo passo.

**Evidência.** cancelar-nfce/index.ts:131-134 e CancelarNfce.jsx:94 usam dentroDoPrazoCancelamento({ dhEmi: nota.dh_emi }). A constante de 30 minutos está marcada CONFIRMAR (nfceEventoCancelamento.js:25-28). O reenvio grava transmitida_em com o recebimento real (reenviar-nfce/index.ts:229), e a regra não lê esse campo. Sonda: nota emitida às 12h00, autorizada às 15h00, pedido às 15h10 devolve false. avisosDoCancelamento.js:6 diz 'até 30 minutos depois da emissão'. Não há evento 110112 (grep). Norma: 'até 30 minutos, após a concessão da autorização de uso' (FAQ da Receita RS 'Uma NFC-e pode ser cancelada?', atendimento.receita.rs.gov.br, via resumo de busca). O cancelamento por substituição tem prazo de 168 horas segundo fonte secundária (blog.tecnospeed.com.br). Confirmar.

**Correção sugerida.** Contar o prazo de transmitida_em (o momento da autorização) e mostrar 'pode cancelar até 15h40'. Corrigir o texto do aviso. Fora do prazo, a tela diz 'passou o prazo, fale com o contador' e mostra o caminho que ele indicar. Avaliar o 110112 junto com o C-2.

**Verificação.** cancelar-nfce/index.ts:132 e CancelarNfce.jsx:94 usam dentroDoPrazoCancelamento({ dhEmi: nota.dh_emi }); a regra (nfceEventoCancelamento.js:156-166) só olha dhEmi, com a constante de 30 minutos marcada CONFIRMAR (linhas 25-28). A reenviar-nfce grava transmitida_em com o recebimento real (index.ts:229), e ninguém usa esse campo no prazo. Sonda: dhEmi 12h00 de Brasília, pedido às 15h10, devolve false. avisosDoCancelamento.js:6 diz 'até 30 minutos depois da emissão'. Fora do prazo a tela só diz 'Fora do prazo de cancelamento da NFC-e.' (CancelarNfce.jsx:188-189). grep 110112: nada. A contagem a partir da autorização e o prazo do cancelamento por substituição ficam como confirmar (fontes oficiais bloqueadas). Fica médio: hoje só pesa na nota de contingência, que depende de C-1.

## C-10, Inutilizar pode queimar o número de uma nota de contingência que ainda não foi transmitida

- Gravidade: medio. Tipo: bug. Impede emitir: não. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: supabase/functions/inutilizar-nfce/index.ts, src/features/fiscal/desktop/HistoricoNfce.jsx, src/features/fiscal/dados/nfceEmitidasRepo.js

**O que acontece.** A inutilização só recusa número igual ou acima do próximo a emitir. Não confere a faixa contra as notas do sistema. Na lista, o número fantasma e a nota de contingência real aparecem iguais, os dois como 'Pendente'. Quem inutiliza 'os pendentes' pode queimar o número de um cupom que o cliente já levou.

**Para quem usa.** O cupom que o cliente levou nunca é autorizado, e a operação fica sem documento sem volta.

**Evidência.** inutilizar-nfce/index.ts:131-135 só compara com proximo_numero. HistoricoNfce.jsx:276-283 dá o mesmo selo 'Pendente' para os dois casos, e COLUNAS_LISTA (nfceEmitidasRepo.js:25-26) não traz xml_tipo nem motivo. Depois de uma inutilização homologada, a transmissão daquela nota é recusada por número inutilizado (rejeição 206, confirmar).

**Correção sugerida.** No servidor, recusar a faixa que contenha nota autorizada, cancelada ou pendente com XML assinado, dizendo qual número. Na lista, separar 'Esperando a SEFAZ' de 'Número sem nota'.

**Verificação.** inutilizar-nfce/index.ts:133-135 só recusa nNFFin >= proximo_numero; nenhuma leitura de nfce_emitidas na função (grep). InutilizarNumeracao.jsx também não confere a faixa. badgeStatus dá 'Pendente' a todo pendente (HistoricoNfce.jsx:276-283) e COLUNAS_LISTA (nfceEmitidasRepo.js:25-26) não traz xml_tipo nem motivo, então fantasma e contingência real aparecem iguais. A nota autorizada ou cancelada a própria SEFAZ protege na inutilização; a pendente de contingência ainda não transmitida a SEFAZ não conhece, e é aí que o número se perde. O código da recusa depois de inutilizada (206) fica como confirmar.

## C-11, Nota rejeitada sem caminho: a mensagem manda emitir de novo numa tela que não tem esse botão e não mostra o motivo

- Gravidade: medio. Tipo: ux. Impede emitir: não. Quem resolve: codigo. Esforço: medio.
- Arquivos: src/features/fiscal/desktop/HistoricoNfce.jsx, src/features/fiscal/dados/nfceEmitidasRepo.js, src/features/fiscal/regras/nfceMensagem.js

**O que acontece.** A mensagem de nota rejeitada pede para 'emitir a nota de novo em Gestão, Notas emitidas', mas essa tela só tem Reimprimir e Cancelar. A linha não mostra o motivo da SEFAZ, a comanda nem a venda, e a busca é só pela chave. Como a rejeição tira o pedido da fila, ninguém volta a tentar.

**Para quem usa.** O operador segue a instrução, não acha o botão e a venda fica sem nota. O gerente vê 'Rejeitada' sem saber por quê.

**Evidência.** nfceMensagem.js:35-44 traz o texto 'Confira os dados fiscais e emita a nota de novo em Gestão › Notas emitidas'. HistoricoNfce.jsx:259-262 só monta BotaoReimprimirNfce e CancelarNfce, e um grep por 'emitir de novo' e 'reemitir' em src não acha botão. COLUNAS_LISTA (nfceEmitidasRepo.js:25-26) não inclui x_motivo nem c_stat, e a busca é por chave (HistoricoNfce.jsx:132-142). A rejeição sai da fila em useDrenoFilaOffline.js:154.

**Correção sugerida.** Mostrar o motivo da SEFAZ na linha e um botão 'Emitir de novo', que chama a emissão da venda (a idempotência protege). Mostrar comanda, valor e hora da venda. Incluir o filtro 'Precisa de atenção' (rejeitadas, pendentes antigas, números para inutilizar).

**Verificação.** nfceMensagem.js:35-44 manda 'emita a nota de novo em Gestão › Notas emitidas' (e a 71 manda 'Tente emitir a nota de novo' no erro sem fila). HistoricoNfce.jsx:259-262 só tem BotaoReimprimirNfce e CancelarNfce; grep por 'emitir de novo', 'reemitir' e 'emitir novamente' em telas: nenhum botão. COLUNAS_LISTA não traz c_stat nem x_motivo; a busca é ilike na chave (nfceEmitidasRepo.js:65-66) com placeholder 'Buscar pela chave de acesso'. A rejeitada sai da fila em useDrenoFilaOffline.js:154.

## E-9, A transmissão nunca rodou contra a Sefaz, e dois pontos de infraestrutura só a homologação prova

- Gravidade: medio. Tipo: lacuna. Impede emitir: não. Quem resolve: dono. Esforço: pequeno.
- Arquivos: supabase/functions/_shared/nfceTransmissao.ts

**O que acontece.** Nenhuma nota foi emitida nem em homologação, então o caminho SOAP com TLS mútuo nunca foi exercitado. Dois pontos podem derrubar todo envio sem erro de lógica: (1) o TLS usa Deno.createHttpClient com cert e key, e é preciso confirmar que o runtime das Edge Functions do Supabase oferece essa API com essas opções; (2) não é passada nenhuma cadeia de confiança (caCerts) para o certificado do servidor da Sefaz-RS; se ele não fechar no repositório padrão, todo envio falha. Nos dois casos a falha vira erro de transmissão e cai na contingência presa do E-2. Também falta fechar o HttpClient depois do uso.

**Para quem usa.** Se um desses pontos falhar, o dono só descobre no dia do teste, e o sintoma (tudo vira contingência) esconde a causa.

**Evidência.** nfceTransmissao.ts:57-58 (Deno.createHttpClient({ cert, key }) sem caCerts e sem close). Produção: nfce_emitidas com 0 linhas; emitir-nfce versão 10 publicada em 2026-12-13T14:21 (GET /v1/projects/.../functions). Não testei o handshake com a Sefaz porque a instrução proíbe chamar a Sefaz.

**Correção sugerida.** Assim que houver certificado válido, fazer a homologação com uma nota de teste e registrar o resultado; antes disso, uma sonda que só abre o TLS com o serviço de status (NFeStatusServico4) separaria problema de rede de problema da nota.

**Verificação.** nfceTransmissao.ts:57-58 cria Deno.createHttpClient({ cert, key }) sem caCerts e sem close. Produção (só leitura): nfce_emitidas 0 linhas, nfce_inutilizacoes 0; GET /functions mostra emitir-nfce v10 de 2026-12-13T14:21:14. Não achei documentação da Supabase confirmando createHttpClient com cert e key no runtime hospedado (só a API do Deno). É lacuna real, mas risco a provar, não defeito demonstrado, por isso médio; e qualquer falha aqui vira erroTransmissao e cai no E-2.

## E-10, Resposta da Sefaz fora do normal vira rejeição de negócio e gasta número

- Gravidade: medio. Tipo: bug. Impede emitir: não. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: supabase/functions/_shared/nfceTransmissao.ts, src/features/fiscal/regras/nfceSoap.js, src/features/fiscal/regras/nfceContingenciaDecisao.js

**O que acontece.** postSoapSefaz devolve o corpo sem olhar o status HTTP. Uma página de erro 503, um SOAP Fault ou um 403 do TLS não têm cStat; a interpretação devolve autorizada falso com cStat nulo, e decidirDesfechoEmissao classifica como rejeitada (não entra em contingência, porque deveEntrarContingencia só olha erro de transmissão e 108 ou 109). O mesmo acontece com cStat 103 (lote recebido para processamento assíncrono): não há consulta do recibo (NFeRetAutorizacao4), então a nota vira rejeitada mesmo que depois seja autorizada.

**Para quem usa.** Numa instabilidade da Sefaz a venda aparece com nota recusada em vez de seguir em contingência, e cada uma deixa um número para inutilizar.

**Evidência.** nfceTransmissao.ts:63-71 (return await resp.text() sem resp.ok); nfceSoap.js interpretarRetornoSefaz (sem protNFe usa o cStat do lote); nfceContingenciaDecisao.js deveEntrarContingencia e decidirDesfechoEmissao; grep por RetAutorizacao e nRec: nenhum resultado.

**Correção sugerida.** Tratar status HTTP diferente de 200 e resposta sem cStat como erro de transmissão; tratar 103 consultando o recibo; guardar o cStat 103 como pendente até a consulta.

**Verificação.** nfceTransmissao.ts:63-71 devolve resp.text() sem olhar resp.ok. nfceSoap.js:108-116: sem protNFe e sem cStat no corpo, devolve autorizada false e cStat null. deveEntrarContingencia (nfceContingenciaDecisao.js:53-57) só entra com erroTransmissao ou 108/109, e decidirDesfechoEmissao (:84-95) com tpEmis 1 devolve rejeitada. Então uma página de erro HTTP vira nota rejeitada com número gasto. grep por RetAutorizacao e nRec: nada; o caso do 103 depende de a Sefaz-RS responder assíncrono com indSinc 1, menos provável.

## E-11, NCM e CFOP digitados como a tela sugere, com pontos, quebram a nota

- Gravidade: medio. Tipo: bug. Impede emitir: sim. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: src/features/fiscal/desktop/impostos/ModalFiscal.jsx, src/features/fiscal/regras/nfceItemFiscal.js, src/features/fiscal/regras/nfceXml.js

**O que acontece.** O campo NCM mostra o exemplo "0000.00.00" e o CFOP "Ex: 5.102". Nada tira os pontos: a tela grava como digitado, o banco não tem restrição e o montador só faz trim. O esquema exige NCM com 8 dígitos e CFOP com 4. Também não há conferência de que o NCM existe.

**Para quem usa.** O dono segue o exemplo da própria tela e toda venda daquele produto volta recusada.

**Evidência.** ModalFiscal.jsx:136-152 (placeholders) e :51-53 (grava trim); supabase/schema.sql:892-897 (ncm e cfop text sem CHECK); nfceItemFiscal.js:69-72 (só trim); nfceXml.js:224-225. Sonda 07_ncm_cfop_mascara.xml: "The value '2106.90.90' is not accepted by the pattern '[0-9]{2}|[0-9]{8}'" e "'5.102' is not accepted by the pattern '[1,2,3,5,6,7]{1}[0-9]{3}'". Produção: itens_fiscal com 0 linhas, então ninguém caiu nisso ainda.

**Correção sugerida.** Guardar e montar só dígitos (no salvar e no montador), validar 8 dígitos no NCM e 4 no CFOP começando por 5 para venda dentro do estado, e trocar os exemplos da tela.

**Verificação.** ModalFiscal.jsx:136-152: placeholder "0000.00.00" no NCM (maxLength 10) e "Ex: 5.102" no CFOP; :51-53 grava só com trim. nfceItemFiscal.js:69-72 só trim. Minha sonda 07: "'2106.90.90' is not accepted by the pattern '[0-9]{2}|[0-9]{8}'" e "'5.102' is not accepted by the pattern '[1,2,3,5,6,7]{1}[0-9]{3}'". Produção: itens_fiscal sem nenhum CHECK (só PK, FK e UNIQUE em pg_constraint) e com 0 linhas. Correção de referência: as colunas estão em supabase/schema.sql:932-934, não em 892-897.

## E-12, O URL de consulta por chave (urlChave) recebe o endereço do QR Code

- Gravidade: medio. Tipo: conformidade. Impede emitir: sim. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: supabase/functions/emitir-nfce/index.ts, src/features/fiscal/regras/enderecosSefaz.js, src/features/fiscal/regras/nfceDanfe.js

**O que acontece.** A função grava em urlChave o mesmo endereço do QR (https://www.sefaz.rs.gov.br/NFCE/NFCE-COM.aspx). O leiaute pede ali o endereço de consulta por chave de acesso da UF, o mesmo impresso no cupom; para o RS a lista pública traz www.sefaz.rs.gov.br/nfce/consulta (confirmar). A Sefaz confere esse endereço com a tabela da UF e recusa quando diverge (código a confirmar no MOC).

**Para quem usa.** Se a Sefaz-RS conferir, toda nota é recusada; se não conferir, o cupom aponta o consumidor para o endereço errado de consulta.

**Evidência.** emitir-nfce/index.ts:452-454 (urlChave = config.url_qrcode); enderecosSefaz.js:15 e :23-29 (só há url_qrcode, sem endereço de consulta por chave). Esquema PL_010_V1.30, documentação de urlChave: "Informar a URL da Consulta por chave de acesso da NFC-e. A mesma URL que deve estar informada no DANFE NFC-e".

**Correção sugerida.** Acrescentar url_consulta_chave à tabela enderecosSefaz.js com o endereço oficial do RS conferido em homologação, usar em urlChave e no cupom.

**Verificação.** index.ts:452-454 grava em urlChave o config.url_qrcode; enderecosSefaz.js:15 e :17-30 só têm url_qrcode (NFCE-COM.aspx), sem endereço de consulta por chave. Doc oficial do XSD para urlChave: "Informar a URL da 'Consulta por chave de acesso da NFC-e'. A mesma URL que deve estar informada no DANFE NFC-e", campo distinto do qrCode. O endereço exato do RS para consulta por chave e a rejeição por divergência não conferi em fonte oficial (portais bloqueados); confirmar na homologação.

## E-14, O estabelecimento em produção está sem Inscrição Estadual, e a tela aceita ISENTO, que vira IE vazia

- Gravidade: medio. Tipo: bug. Impede emitir: sim. Quem resolve: dono. Esforço: pequeno.
- Arquivos: src/features/fiscal/regras/validarConfigFiscal.js, supabase/functions/emitir-nfce/index.ts

**O que acontece.** Em produção a configuração fiscal tem IE nula (e idCSC nulo). A validação da tela aceita "ISENTO", mas o montador tira tudo que não é dígito e grava IE vazia, que o esquema recusa; e quem emite NFC-e precisa ser contribuinte com IE. A função não confere a IE antes de reservar o número.

**Para quem usa.** Mesmo com certificado e CSC, a primeira nota do estabelecimento seria recusada.

**Evidência.** Consulta de produção (somente leitura): select ie is null, csc_id is null from tenant_fiscal_config devolveu ie_nulo true, csc_nulo true. validarConfigFiscal.js:46-49 (aceita ISENTO); nfceXml.js:391 (soDigitos(emit.ie)). Sonda 10_sem_ie.xml: "The value '' is not accepted by the pattern '[0-9]{2,14}|ISENTO'".

**Correção sugerida.** O dono informa a IE na Configuração fiscal; no código, recusar ISENTO para o emitente de NFC-e e fazer a função recusar, antes de reservar número, configuração sem IE.

**Verificação.** Produção (só leitura): tenant_fiscal_config com ie nulo e csc_id nulo, crt 1, ativo false. validarConfigFiscal.js:45-48 aceita "ISENTO"; nfceXml.js:391 aplica soDigitos e transforma em vazio. Minha sonda 10b_ie_isento: "The value '' is not accepted by the pattern '[0-9]{2,14}|ISENTO'" (o próprio esquema aceitaria ISENTO, o código é que apaga). A função não confere IE antes de reservar o número. Atenuante: a tela exige IE para salvar (validarConfigFiscal usado em PainelFiscal.jsx:141), então ligar a emissão pela tela já pede a IE; o caminho quebrado é o ISENTO.

## E-15, Na virada do mês, a chave de acesso sai com o mês seguinte ao da emissão

- Gravidade: medio. Tipo: bug. Impede emitir: não. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: src/features/fiscal/regras/nfce.js, src/features/fiscal/regras/nfceXml.js

**O que acontece.** A chave calcula ano e mês com getFullYear e getMonth no fuso do servidor (UTC nas Edge Functions), enquanto o dhEmi é escrito em -03:00. Das 21h à meia-noite do último dia do mês, a chave leva o mês seguinte e o dhEmi o mês corrente; o leiaute define esse trecho da chave como ano e mês da emissão (rejeição a confirmar no MOC). O deslocamento fixo de -03:00 serve ao RS, mas não a UFs com outro fuso, que um dia entrarem na tabela.

**Para quem usa.** As vendas das últimas três horas de cada mês podem voltar recusadas, justamente em noite de movimento como o réveillon.

**Evidência.** src/features/fiscal/regras/nfce.js:118-119; nfceXml.js:83-97 (formatarDataHora com -180). Sonda com TZ=UTC e emissão em 2027-01-01T01:30Z: "AAMM da chave: 2701 dhEmi: 2026-12-31T22:30:00-03:00".

**Correção sugerida.** Calcular AAMM a partir do mesmo instante deslocado pelo fuso usado no dhEmi, e guardar o fuso por UF.

**Verificação.** nfce.js:118-119 usa getFullYear e getMonth no fuso do processo; nfceXml.js:83-97 escreve dhEmi deslocado para -03:00. Minha sonda com emissão em 2027-01-01T01:30Z: com TZ=UTC sai "AAMM 2701, dhEmi 2026-12-31T22:30:00-03:00"; com TZ=America/Sao_Paulo sai 2612. Doc oficial do XSD: a chave de acesso é composta por "Código da UF + AAMM da emissão + CNPJ...", então chave e dhEmi divergem nas últimas três horas do mês quando o servidor roda em UTC. O código de rejeição não conferi.

## E-16, Regime "Simples, excesso de sublimite" usa CSOSN, e MEI não existe

- Gravidade: medio. Tipo: bug. Impede emitir: não. Quem resolve: contador. Esforço: pequeno.
- Arquivos: src/features/fiscal/regras/nfceXml.js, src/features/fiscal/regras/nfceItemFiscal.js, src/features/fiscal/desktop/PainelFiscal.jsx, src/features/fiscal/desktop/impostos/apoio.jsx

**O que acontece.** O Painel fiscal oferece CRT 2 e o montador usa CSOSN para CRT 1 e 2, mas emitente com CRT diferente de 1 informa ICMS por CST (rejeição 591, informado CSOSN para emissor que não é do Simples, a confirmar no MOC). O CRT 4 (MEI) não é aceito. Além disso, cada produto tem um campo "Regime tributário" próprio que começa em Simples e não segue o regime do estabelecimento, o que confunde quem cadastra.

**Para quem usa.** Um cliente do Simples que estourou o sublimite teria todas as notas recusadas; um MEI não consegue nem configurar.

**Evidência.** PainelFiscal.jsx:78-80 (opções 1, 2 e 3); nfceXml.js:134 (crt === 1 || crt === 2 usa ICMSSN) e :318-319 (só aceita 1, 2 e 3); apoio.jsx:13 e :39-43 (regime por produto, padrão simples).

**Correção sugerida.** Confirmar com o contador; usar CST para CRT 2 e 3, aceitar CRT 4 com CSOSN, e tirar o regime por produto (ou preenchê-lo a partir do estabelecimento).

**Verificação.** PainelFiscal.jsx:76-81 oferece CRT 2; nfceXml.js:134 usa ICMSSN para CRT 1 e 2 e :318 só aceita 1, 2 e 3; nfceItemFiscal.js:65 e validarConfigFiscal.js também recusam o 4. XSD oficial: CRT enumera 1 a 4 (4 = MEI); a doc do ICMSSN500 diz "CRT=1" e a do ICMSSN900 "CRT=1 ... CRT=4 - MEI", o que apoia que o grupo CSOSN não é do CRT 2 e que o MEI usa CSOSN. O código de rejeição 591 não abri. apoio.jsx:13 e :39-43 confirmam o regime por produto com padrão simples.

## E-17, A soma dos pagamentos não é conferida contra o valor da nota antes de reservar o número

- Gravidade: medio. Tipo: bug. Impede emitir: não. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: supabase/functions/emitir-nfce/index.ts, src/features/fiscal/regras/nfceConferencia.js

**O que acontece.** A função confere os itens com o total da venda aceitando até um centavo por item de diferença, mas os pagamentos seguem o total da venda e o vNF sai da soma dos itens. Quando sobra um centavo, a nota vai para a Sefaz com soma de vPag menos vTroco diferente do vNF e volta recusada (865 se menor, 869 com troco, a confirmar no MOC), gastando um número. A varredura já achou uma causa concreta (C44, preço por média).

**Para quem usa.** Uma diferença de um centavo, invisível no caixa, vira nota recusada e número para inutilizar.

**Evidência.** nfceConferencia.js:27-30 (folga de 1 centavo por item); emitir-nfce/index.ts:186-189 (só confere itens contra venda); nfceXml.js:420-433 (pag montado como veio). docs/09_BACKLOG/varredura_2026-12-17.md C44.

**Correção sugerida.** Na função, depois de montar os itens, conferir soma de vPag menos vTroco igual ao vNF; diferença dentro da folga vira ajuste de centavo no maior item (o pagamento é a verdade), fora dela a função recusa antes de numerar.

**Verificação.** nfceConferencia.js:22-25 (folga de 1 centavo por item entre itens e venda); index.ts:186-189 só confere itens contra a venda; nfceVenda.js monta os pagamentos a partir do que foi pago e nfceXml.js:272 tira o vNF da soma dos itens; nada confere soma de vPag menos vTroco contra vNF antes de reservar número. Ressalva: a causa citada, C44, já foi corrigida na rodada 204 (varredura_2026-12-17.md:19), mas o próprio comentário da conferência admite diferença de centavo em item a peso, então o caso continua possível. Os códigos 865 e 869 não abri em fonte oficial; o projeto já trata a 869 como real (commit c5ae71ad).

## E-19, Venda feita sem internet recebe a nota horas depois, com a hora do envio

- Gravidade: medio. Tipo: conformidade. Impede emitir: não. Quem resolve: contador. Esforço: medio.
- Arquivos: src/app/useDrenoFilaOffline.js, src/features/pdv/hooks/useFinalizarPagamento.js, docs/08_DECISOES/adr-013.md

**O que acontece.** Quando o caixa está sem internet, a nota vai para a fila local e é pedida de novo quando a conexão volta, como emissão normal, com dhEmi da hora do envio. O consumidor saiu sem cupom fiscal e a nota não registra a hora da venda. Como o certificado só existe no servidor, o caixa não consegue emitir contingência offline de verdade (que é feita na hora da venda, com o cupom entregue). É um limite assumido no ADR-013, mas a consequência fiscal não está decidida com o contador.

**Para quem usa.** Em queda de internet, o estabelecimento vende sem entregar documento fiscal, o que pode ser autuado numa fiscalização.

**Evidência.** src/app/useDrenoFilaOffline.js:150-152 (reemitirNfceOffline); useFinalizarPagamento.js:182-190 (erro vai para a fila); emitir-nfce/index.ts:255 (dataEmissao = new Date() na hora do pedido); docs/08_DECISOES/adr-013.md:223 ("Fiscal e TEF não funcionam offline por natureza").

**Correção sugerida.** Levar ao contador e decidir: aviso claro no caixa de que a venda está sem nota, prazo para regularizar, e se vale manter a emissão tardia ou orientar a emissão manual.

**Verificação.** useFinalizarPagamento.js:182-190 põe a nota com erro na fila local (enfileirarNota); useDrenoFilaOffline.js:150-152 chama emitirDocumentoFiscal de novo quando a conexão volta; index.ts:255 usa new Date() da hora do pedido como dhEmi. adr-013.md:223 registra "Fiscal e TEF não funcionam offline por natureza", sem decisão sobre a consequência fiscal. Comportamento conferido; a decisão é do contador, como o achado diz.

## F-5, O endereço de consulta por chave (urlChave) recebe o endereço do QR Code, e o cupom manda consultar num site fixo, não no da UF

- Gravidade: medio. Tipo: bug. Impede emitir: sim. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: supabase/functions/emitir-nfce/index.ts, src/features/fiscal/regras/enderecosSefaz.js, src/features/fiscal/regras/nfceDanfe.js

**O que acontece.** O grupo infNFeSupl leva urlChave igual a config.url_qrcode, que para o RS é https://www.sefaz.rs.gov.br/NFCE/NFCE-COM.aspx. A urlChave deveria ser o endereço de consulta por chave de acesso da UF, diferente do QR. Uma fonte de mercado dá www.sefaz.rs.gov.br/nfce/consulta para o RS nos dois ambientes (confirmar na lista oficial do Portal da NFC-e). Rejeição esperada: 878, 'Endereço do site da UF da Consulta por chave de acesso diverge do previsto' (confirmar). O cupom ainda diz 'Consulte pela Chave de Acesso em www.nfce.fazenda.gov.br ou no aplicativo da SEFAZ do seu estado', texto fixo, enquanto o manual do DANFE NFC-e pede o endereço de consulta da UF emitente (confirmar).

**Para quem usa.** Se a regra estiver ativa no RS, nenhuma nota é autorizada. E o consumidor que tentar conferir a nota pelo endereço impresso não chega à consulta do RS.

**Evidência.** emitir-nfce/index.ts:452-454 ('<urlChave>${escaparXmlTexto(config.url_qrcode)}</urlChave>'); enderecosSefaz.js:15 (RS_QRCODE usado nos dois ambientes); nfceDanfe.js:236-237 (texto fixo). Fonte de terceiro para o endereço do RS: resultado de busca citando blog.tecnospeed.com.br, https://blog.tecnospeed.com.br/?p=6558 (não oficial, confirmar).

**Correção sugerida.** Acrescentar url_consulta_chave por UF e ambiente na tabela enderecosSefaz.js, a partir da lista oficial. Usar esse endereço na urlChave e no texto do cupom. Criar teste.

**Verificação.** Código confere: emitir-nfce/index.ts:452-454 grava urlChave com config.url_qrcode; produção tem url_qrcode https://www.sefaz.rs.gov.br/NFCE/NFCE-COM.aspx; nfceDanfe.js:236-237 imprime texto fixo com www.nfce.fazenda.gov.br. O XSD oficial, no elemento urlChave, diz: 'Informar a URL da Consulta por chave de acesso da NFC-e. A mesma URL que deve estar informada no DANFE NFC-e para consulta por chave de acesso.' Cupom e XML divergem entre si, o que já contraria o leiaute. Qual é a URL de consulta por chave do RS não fechou: lista de mercado de 2019 (Tecnospeed) dá www.sefaz.rs.gov.br/nfce/consulta, e um tópico do fórum ACBr relata que o RS passou a usar NFCE-COM.aspx também para a consulta. Se a URL atual for a de /nfce/consulta, a rejeição 878 atinge toda nota e a gravidade sobe para crítica; isso segue confirmar.

## F-6, O CEST é cadastrado e lido, mas nunca vai para o XML

- Gravidade: medio. Tipo: bug. Impede emitir: sim. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: src/features/fiscal/regras/nfceXml.js, src/features/fiscal/regras/nfceItemFiscal.js

**O que acontece.** A emissão lê a coluna cest e o montador do item a devolve, mas o montador do XML não escreve a tag CEST. Bebida com substituição tributária (CSOSN 500 no Simples, CST 60 no regime normal), que é comum em restaurante, sai sem CEST. Rejeição esperada: 806, 'Operação com ICMS-ST sem informação do CEST' (confirmar no MOC).

**Para quem usa.** Toda venda que tiver refrigerante, cerveja ou água com ST volta recusada, mesmo com o cadastro feito certo.

**Evidência.** Sonda: refrigerante com CSOSN 500 e CEST 0300700 gera XML sem a tag (resultado 'CEST no XML: false'). emitir-nfce/index.ts:905 (lê cest); nfceItemFiscal.js:88-89 (devolve cest); nfceXml.js:220-238 (prod vai de NCM direto para CFOP, sem CEST).

**Correção sugerida.** Escrever CEST logo depois de NCM, na ordem do leiaute (confirmar a ordem no MOC). Validar 7 dígitos. Exigir CEST quando o CSOSN for 201, 202, 203, 500 ou 900, ou o CST for 10, 30, 60, 70 ou 90. Criar teste.

**Verificação.** Sonda refeita: com CSOSN 500 e CEST 0300700, nfceItemFiscal devolve cest, mas o <prod> vai de NCM direto para CFOP (nfceXml.js:220-238); emitir-nfce/index.ts:905 lê a coluna. O dado digitado some: bug confirmado. O XSD oficial põe CEST opcional depois de NCM e NVE, com padrão de 7 dígitos, e a tela sugere '00.000.00' (ModalFiscal.jsx, campo CEST, maxLength 9), que também precisaria virar só dígitos. A recusa 806 é duvidosa no caso típico: resultados de busca sobre a NT 2015.003 (regra N23-10, não aberta) dizem que ela exige CEST quando há destaque de vICMSST e não se aplica com ICMS-ST retido anteriormente, que é o CSOSN 500 e o CST 60 de quem revende bebida. A obrigação legal de informar o CEST vem do convênio do CEST, não aberto. Rebaixo de alto para médio: perda de dado e risco fiscal, não recusa certa.

## F-11, Reforma tributária: a tela coleta IBS, CBS e IS e diz que são obrigatórios, mas o XML não leva nada disso

- Gravidade: medio. Tipo: lacuna. Impede emitir: não. Quem resolve: codigo. Esforço: grande.
- Arquivos: src/features/fiscal/desktop/impostos/ModalFiscal.jsx, src/features/fiscal/regras/nfceXml.js, src/features/fiscal/regras/nfceItemFiscal.js, supabase/functions/emitir-nfce/index.ts

**O que acontece.** A aba 'Reforma 2026' afirma 'Campos obrigatórios desde jan/2026 no layout NFC-e conforme Reforma Tributária. IBS substitui ICMS, CBS substitui PIS/COFINS.' e grava alíquotas de IBS, CBS e IS. A emissão nem lê essas colunas, e o XML não tem o grupo IBSCBS nem cClassTrib. A NT 2025.002 (RTC) está na versão 1.60 segundo fontes de mercado, e elas divergem sobre a data de rejeição para o regime normal: uma cita 03/08/2026, outras dizem que a regra UB12-10 segue adiada. Também falta confirmar se o Simples (CRT 1) precisa informar em 2026. O texto da tela também está errado: em 2026 o IBS e a CBS convivem com ICMS, PIS e COFINS em alíquota de teste, não os substituem (confirmar). E cada produto precisa de CST e cClassTrib, não só de alíquota.

**Para quem usa.** Um estabelecimento do lucro presumido ou real pode ter toda nota recusada. O dono do Simples lê que o campo é obrigatório e preenche uma coisa que não vai a lugar nenhum.

**Evidência.** ModalFiscal.jsx:250-262 (texto e campos); emitir-nfce/index.ts:905 (o select não traz aliquota_ibs, aliquota_cbs nem aliquota_is); sonda 'IBSCBS: false'. Fontes de mercado (confirmar no Portal da NF-e): https://sovos.com/pt-br/blog/tributos/nf-e-nfc-e-sem-ibs-cbs-rejeitadas/, https://inventti.com.br/reforma-tributaria-nt-2025-002-v1-60-cria-novos-campos-na-nf-e-e-nfc-e-e-define-cronograma-em-tres-etapas/.

**Correção sugerida.** Contador: confirmar a obrigação em 2026 e 2027 por regime. Código: montar o grupo IBSCBS (CST, cClassTrib, base, alíquotas de 2026) conforme a NT vigente, com cClassTrib por produto, e corrigir o texto da aba para dizer o que de fato vai na nota. Enquanto isso, recusar ligar a nota para CRT 3 com uma mensagem clara.

**Verificação.** Confere: ModalFiscal.jsx:255 diz 'Campos obrigatórios desde jan/2026 no layout NFC-e conforme Reforma Tributária. IBS substitui ICMS, CBS substitui PIS/COFINS.' e grava aliquota_ibs, aliquota_cbs e aliquota_is (:31-33 e :65); o select da emissão (emitir-nfce/index.ts:904-906) não lê essas colunas e a sonda não tem IBSCBS nem cClassTrib. O XSD oficial que abri já tem o grupo IBSCBS (opcional no schema) e tpRegimeIBSCBS no emitente. A tela promete algo que o sistema não faz: defeito certo. A data de recusa por regime não abriu; um resultado de busca da NT 2025.002 v1.61 (dezembro de 2026, portal SVRS) indica que em 2026 o preenchimento não é exigido por regra de validação e que CRT 1 sem tpRegimeIBSCBS fica dispensado. Para o estabelecimento de hoje (CRT 1) não parece bloquear; para CRT 3 segue confirmar. Rebaixo para médio.

## F-12, O TLS mútuo a partir do Supabase Edge nunca foi provado contra a Sefaz-RS, e é o único risco de custo escondido

- Gravidade: medio. Tipo: operacao. Impede emitir: não. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: supabase/functions/_shared/nfceTransmissao.ts

**O que acontece.** A transmissão usa Deno.createHttpClient com o certificado e a chave, com um cast para contornar o tipo. Nenhuma transmissão aconteceu até hoje. Três pontos precisam ser confirmados: se o runtime do Supabase expõe essa API (ela é marcada como instável no Deno); se a cadeia do servidor da Sefaz-RS é aceita pelo repositório de raízes padrão; e se o limite de CPU da função aguenta abrir o .pfx duas vezes por nota (quatro, quando cai na contingência). Se algum falhar, toda emissão cai em contingência, que hoje também falha (F-7), e a saída seria um servidor intermediário, com custo.

**Para quem usa.** Pode transformar a emissão gratuita numa decisão de custo no meio do go-live.

**Evidência.** nfceTransmissao.ts:55-58 (createHttpClient com cert e key), :51-52 e :143-144 (o .pfx é aberto no TLS e de novo na assinatura); nfce_emitidas em produção com 0 linhas.

**Correção sugerida.** Primeiro passo da homologação: uma consulta de status do serviço (NfeStatusServico4) feita pela função com o certificado novo, antes de qualquer venda. Se falhar, levar ao dono o custo aproximado e as alternativas gratuitas antes de construir qualquer coisa. Abrir o .pfx uma vez só por pedido.

**Verificação.** Confere: nfceTransmissao.ts:53-58 usa Deno.createHttpClient com cast, e nfce_emitidas tem 0 linhas em produção, então o TLS mútuo nunca rodou contra a Sefaz-RS. O .pfx é aberto mais vezes do que o achado diz: credenciaisFiscais.ts:48 (lerDadosDoCertificado), nfceTransmissao.ts:53 (TLS) e :143 (assinatura), três por nota e cinco quando cai na contingência (index.ts:500-510 refaz assinatura e transmissão), tudo em node-forge puro, o que pesa no limite de CPU. Uma issue fechada do edge-runtime do Supabase (208, 2023, 'Allow fetch unstable APIs in Deno to query a TLS certificate-protected server') sugere que a API foi liberada, mas não consegui ler o conteúdo. Risco real e barato de testar com a consulta de status antes da primeira venda.

## F-16, Prazos legais sem vigia: transmissão da contingência, cancelamento e códigos de Sefaz parada ainda marcados para confirmar

- Gravidade: medio. Tipo: operacao. Impede emitir: não. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: src/features/fiscal/regras/nfceEventoCancelamento.js, src/features/fiscal/regras/nfceContingenciaDecisao.js, src/features/fiscal/desktop/HistoricoNfce.jsx, src/features/fiscal/hooks/useReenvioAutomaticoNfce.js

**O que acontece.** A nota em contingência tem prazo para chegar à Sefaz. Resultado de busca restrito a sites do RS cita o Manual de Contingência Offline: até o primeiro dia útil seguinte (confirmar; há fontes que falam em 24 horas). O reenvio só roda num computador de caixa, gerente ou admin aberto, a cada 10 minutos, e não avisa quando o prazo está perto. O limite de cancelamento de 30 minutos e os cStat 108 e 109 continuam marcados para confirmar no próprio código. Não encontrei aviso de prazo para inutilizar números reservados que não viraram nota.

**Para quem usa.** Uma queda na sexta à noite, com o caixa fechado até segunda, pode estourar o prazo sem ninguém saber.

**Evidência.** nfceEventoCancelamento.js:28 ('LIMITE_CANCELAMENTO_MINUTOS_PADRAO = 30; // ⟵ CONFIRMAR'); nfceContingenciaDecisao.js:26-29; docs/NFCE_CHECKLIST_GO_LIVE.md, bloco 2 (reenvio só no navegador aberto). Fonte do prazo: https://atendimento.receita.rs.gov.br/duvidas-gerais-nfc-e (resultado de busca, não abriu; confirmar).

**Correção sugerida.** Confirmar os três valores na legislação do RS e registrar a fonte no código. Mostrar na tela de Notas emitidas quanto tempo falta para cada pendente e criar um alerta do Jarvas quando faltar pouco.

**Verificação.** Confere: nfceEventoCancelamento.js:28 ('LIMITE_CANCELAMENTO_MINUTOS_PADRAO = 30', marcado CONFIRMAR), nfceContingenciaDecisao.js:26-29 (108 e 109 a confirmar), reenvio a cada 10 minutos só no navegador de caixa, gerente ou admin (reenvioNfce.js:9; useReenvioAutomaticoNfce.js:18-19 e :40), e o checklist diz que não há reenvio no servidor (NFCE_CHECKLIST_GO_LIVE.md, bloco 2). HistoricoNfce.jsx e ReenviarPendentesNfce.jsx não mostram prazo. O prazo de transmissão da contingência ficou sem fonte aberta e os resultados de busca divergem (MOC fala em primeiro dia útil seguinte; resultado sobre a NT 2012.004 diz que a restrição foi eliminada), o que reforça a necessidade de confirmar.

## F-17, O roteiro de homologação testa pouco e não pegaria os defeitos acima

- Gravidade: medio. Tipo: doc. Impede emitir: não. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: docs/NFCE_CHECKLIST_GO_LIVE.md

**O que acontece.** O bloco 5 do checklist pede 'uma venda de teste', mais reenvio, cancelamento, inutilização e contingência. Os defeitos F-3 a F-10 só aparecem com casos específicos. Bateria proposta, cada caso esperando cStat 100 e conferido na consulta da Sefaz-RS:
1. dinheiro sem troco;
2. dinheiro com troco;
3. cartão de crédito;
4. cartão de débito;
5. Pix;
6. pagamento misto;
7. venda com desconto;
8. venda com taxa de serviço de 10%;
9. venda com CPF;
10. bebida com ST e CEST;
11. produto com CST de PIS 49 ou 99;
12. cortesia (não deve gerar nota);
13. cancelamento dentro do prazo;
14. cancelamento fora do prazo (a tela deve recusar);
15. inutilização de uma faixa;
16. contingência offline com transmissão depois;
17. reimpressão;
18. dois pedidos simultâneos da mesma venda (uma nota só).
Também falta um passo zero: a consulta de status do serviço (F-12).

**Para quem usa.** O dono vê a primeira nota autorizada, liga a produção e descobre as recusas com cliente no balcão.

**Evidência.** docs/NFCE_CHECKLIST_GO_LIVE.md, bloco 5 ('Fazer uma venda de teste e acompanhar cada serviço'); revisao_2026-12/RELATORIO.md:210-213 (lista do que precisa estar pronto antes de ligar a nota, sem a bateria).

**Correção sugerida.** Reescrever o bloco 5 com a bateria acima, em ordem, com o resultado esperado de cada caso, e colocar cada caso como teste automatizado do montador validado contra o XSD.

**Verificação.** Confere: o bloco 5 de docs/NFCE_CHECKLIST_GO_LIVE.md (:127-147) pede 'uma venda de teste' e cobre reenvio, cancelamento, inutilização e contingência, sem cartão, Pix, troco, desconto, taxa, CPF, ST ou PIS 49; revisao_2026-12/RELATORIO.md:210-213 só lista rodadas a fechar antes de ligar. A bateria proposta deve ganhar dois casos achados nesta verificação: ID do CSC com zeros à esquerda (o QR online reprova no schema) e a nota de contingência completa (o QR offline reprova no schema). Um teste automatizado que valide o XML e o QR contra o XSD oficial (gratuito) pegaria F-3, F-7 e o QR antes da Sefaz.

## S-5, Qualquer pessoa do estabelecimento, inclusive o garçom, lê pela API o XML das notas com CPF e nome do consumidor

- Gravidade: medio. Tipo: seguranca. Impede emitir: não. Quem resolve: codigo. Esforço: medio.
- Arquivos: supabase/migrations/20260733_nfce_emitidas.sql, supabase/functions/reenviar-nfce/index.ts, src/features/fiscal/regras/nfceXml.js

**O que acontece.** A leitura de nfce_emitidas não filtra por cargo, e o XML guardado leva o CPF e o nome do cliente que pediu CPF na nota.

**Para quem usa.** Dado pessoal do cliente fica aberto a cargos que não precisam dele, com risco de LGPD num produto vendido para vários estabelecimentos. Hoje sem efeito real: 0 notas em produção.

**Evidência.** Produção, pg_policies: nfce_emitidas_select = (tenant_id = tenant_atual_id()) OR is_super_admin(), sem papel; information_schema.column_privileges: authenticated tem SELECT na coluna xml. O XML leva dest com CPF e xNome (nfceXml.js:397-404), vindos de destDoCliente (nfceVenda.js:159-171). O app não lê a coluna xml (nfceEmitidasRepo.js:17-26 lista colunas sem xml); só a reenviar-nfce lê, com a sessão do usuário (reenviar-nfce/index.ts:133-143). A tela de notas pede a permissão relatorio, mas o banco não. A revisão de 2026-12 tratou a mesma exposição de CPF na tabela clientes (X-09).

**Correção sugerida.** Restringir a policy de SELECT a caixa, gerente e admin; tirar de authenticated o SELECT das colunas xml e xml_evento e passar a reenviar-nfce a ler o XML com o cliente do servidor, filtrado pelo tenant da configuração lida com a sessão. Cenário de banco: garçom não lê nfce_emitidas; caixa lê a lista sem o XML.

**Verificação.** Produção, pg_policies: nfce_emitidas_select = (tenant_id = tenant_atual_id()) OR is_super_admin(), sem papel; has_column_privilege('authenticated','public.nfce_emitidas','xml','SELECT') = true. nfceXml.js:395-404 monta dest com CPF ou CNPJ e xNome; nfceVenda.js:159-171 (destDoCliente) leva documento e nome do cliente. emitir-nfce grava o XML na linha (index.ts:683 e :700-701). nfceEmitidasRepo.js:17-26 lista colunas sem xml; reenviar-nfce/index.ts:133-143 lê xml com a sessão do usuário. Rota notas-fiscais pede 'relatorio' (estabelecimento.jsx:90), o banco não pede papel. X-09 da revisão de 2026-12 (RELATORIO.md:123) tratou a mesma exposição na tabela clientes como médio. Hoje sem efeito: 0 notas em produção.

## S-6, O caixa grava direto em nfce_emitidas: marca nota como cancelada sem a Sefaz (C49, ainda aberto) e cria nota 'autorizada' ou pendente falsa

- Gravidade: medio. Tipo: seguranca. Impede emitir: não. Quem resolve: codigo. Esforço: medio.
- Arquivos: supabase/migrations/20270105_trancar_banco.sql, supabase/functions/emitir-nfce/index.ts, supabase/functions/cancelar-nfce/index.ts, supabase/functions/reenviar-nfce/index.ts

**O que acontece.** As policies de INSERT e UPDATE de nfce_emitidas liberam caixa, gerente e admin em todas as colunas, porque as funções gravam com a sessão do usuário. Pela API o caixa muda status, protocolo, chave e XML sem passar pelas funções.

**Para quem usa.** Um funcionário mal-intencionado esconde nota, faz venda parecer ter nota sem ter, ou provoca bloqueio temporário do CNPJ na Sefaz. O relatório fiscal do dono deixa de bater com a Sefaz.

**Evidência.** Produção: nfce_emitidas_insert e nfce_emitidas_update com gastro_role IN ('caixa','gerente','admin'), UPDATE por coluna em todas as colunas para authenticated, e nenhum gatilho em nfce_emitidas (pg_trigger só tem itens_fiscal_mesmo_estabelecimento). C49 da varredura de 2026-12-17 segue aberto. Além do cancelamento: uma linha 'autorizada' inserida faz a emitir-nfce devolvê-la como já emitida (emitir-nfce/index.ts:358-392) e vendaTemNotaAutorizada responder com ela (fiscal.js:329-337); uma linha 'pendente' com xml_tipo 'assinado' faz a reenviar-nfce mandar à Sefaz o texto que o caixa escreveu, com o certificado do estabelecimento no TLS (reenviar-nfce/index.ts:133-143 e :196-200). A Sefaz bloqueia temporariamente por consumo indevido quem repete envio rejeitado (rejeição 656; confirmar no Manual de Orientação do Contribuinte).

**Correção sugerida.** Tirar a gravação de nfce_emitidas da sessão do usuário: as funções gravam com o cliente do servidor, usando o tenant_id da configuração lida com a sessão, e authenticated fica só com SELECT. Alternativa menor: gatilho que recuse a authenticated INSERT e UPDATE de status, protocolo, chave, xml, xml_tipo e xml_evento.

**Verificação.** Produção: nfce_emitidas_insert e nfce_emitidas_update com gastro_role IN ('caixa','gerente','admin'); has_column_privilege de authenticated: UPDATE em status e xml true, INSERT em protocolo true; pg_trigger: o único gatilho das tabelas fiscais é itens_fiscal_mesmo_estabelecimento, nenhum em nfce_emitidas. C49 (varredura_2026-12-17.md:471) segue aberto, sem migration posterior. emitir-nfce/index.ts:342-392 devolve como 'já emitida' a linha 'autorizada' ou 'pendente' que existir para a venda; fiscal.js:328-337 (vendaTemNotaAutorizada) responde com qualquer linha 'autorizada'. reenviar-nfce/index.ts:133-143 lê da tabela as linhas pendente com xml_tipo 'assinado' e :196-200 manda linha.xml à Sefaz com o certificado do estabelecimento no TLS. A parte da rejeição 656 por consumo indevido não foi conferida em fonte oficial (fica 'confirmar'); o XML forjado sairia sem assinatura válida e seria recusado, então o efeito é a recusa repetida, não nota falsa autorizada.

## S-8, Aviso de certificado vencendo só existe no Painel; a lista de pendências trata certificado vencido como enviado, e a Kora não enxerga

- Gravidade: medio. Tipo: lacuna. Impede emitir: não. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: src/features/configuracoes/regras/pendencias.js, src/features/dashboard/desktop/PrecisaAtencao.jsx, src/features/fiscal/regras/certificadoA1.js, supabase/migrations/20261222_certificado_fiscal_por_estabelecimento.sql

**O que acontece.** Há aviso, mas num lugar só. O cartão do Painel avisa 30 dias antes; fora dele, nada: nem pendências, nem Jarvas, nem caixa, nem Console da plataforma.

**Para quem usa.** O dono que não abre o Painel não fica sabendo que a nota vai parar; a Kora, que vende o add-on, não tem como avisar o cliente antes.

**Evidência.** PrecisaAtencao.jsx:29-32 mostra o cartão a partir de 30 dias, só no Painel (rota dashboard com permissão relatorio e módulo de relatórios, estabelecimento.jsx:73). pendencias.js:35 passa tem_certificado: true para qualquer ficha, sem olhar valido_ate. Busca por 'certificado' em src/features/jarvas: nenhum resultado. A policy certificado_fiscal_select exige gerente ou admin do próprio tenant, então o Console não lê a validade de nenhum estabelecimento. O certificado de produção venceu em 2026-12-16 sem nenhum registro de aviso enviado.

**Correção sugerida.** Pendências passam a contar certificado vencido ou vencendo em 30 dias, com destino na Configuração fiscal; evento do Jarvas 'certificado vence em N dias' (regra pura, sem custo de IA); no Console, leitura só da validade por estabelecimento por função SECURITY DEFINER restrita à plataforma (IS NOT TRUE), sem segredo.

**Verificação.** PrecisaAtencao.jsx:29-32 avisa com 30 dias e quando vencido, só no Painel (DashboardView.jsx:126; rota dashboard com 'relatorio' e módulo de relatórios, estabelecimento.jsx:73). pendencias.js:34 passa { tem_certificado: true, tem_csc } para qualquer ficha, sem olhar valido_ate. grep 'certificado' em src/features/jarvas: nenhum resultado. Produção: certificado_fiscal_select exige gerente ou admin e tenant_id = tenant_atual_id(), sem OR is_super_admin na permissiva, então o Console não lê a validade. Correção de detalhe: além do Painel, a própria tela Configuração fiscal mostra o selo do certificado (CertificadoDigital.jsx:94 com situacaoDoCertificado), mas só para quem entra nela.

## T-6, O cupom impresso não traz número e série da nota, data e hora, data da autorização, o endereço de consulta do RS nem os tributos aproximados

- Gravidade: medio. Tipo: conformidade. Impede emitir: não. Quem resolve: codigo. Esforço: medio.
- Arquivos: src/features/fiscal/desktop/CupomNfce.jsx, src/features/fiscal/regras/nfceDanfe.js, src/features/fiscal/desktop/ModalCupomNfce.jsx, src/features/fiscal/dados/nfceEmitidasRepo.js, supabase/functions/emitir-nfce/index.ts

**O que acontece.** O CupomNfce não mostra o número e a série da NFC-e, nem a data e a hora de emissão: montarDanfeNfce calcula dataEmissao, mas o JSX não usa, e número e série nem chegam, porque a resposta da função não os traz e a reimpressão não lê essas colunas. O protocolo sai sem a data e a hora da autorização. O texto de consulta é fixo, "Consulte pela Chave de Acesso em www.nfce.fazenda.gov.br", quando cada estado tem o seu endereço de consulta (urlChave). O cupom também não traz o valor aproximado dos tributos da Lei 12.741/2012. Pelo Manual de Especificações Técnicas do DANFE NFC-e e QR Code (Portal da NF-e, versões 5.x e 6.0), esses campos estão nas divisões de identificação da nota, de consulta pela chave e de mensagens. Não consegui abrir o manual oficial: os sites da Sefaz e do Portal da NF-e estão fora da rede desta sessão. Por isso a lista exata de campos fica como confirmar.

**Para quem usa.** O consumidor não consegue achar a nota pelo número nem consultar no site certo. Numa fiscalização, o cupom fora do leiaute é infração do estabelecimento.

**Evidência.** CupomNfce.jsx:74-193 (nenhuma linha usa dataEmissao, número ou série). nfceDanfe.js:230-231 (dataEmissao e dataAutorizacao calculados e nunca exibidos) e :235-237 (URL fixa). ModalCupomNfce.jsx:54-65 (não passa dataAutorizacao nem número). emitir-nfce/index.ts:541-557 (resposta sem numero e serie). nfceEmitidasRepo.js:16-18 (COLUNAS_REIMPRESSAO sem numero e serie). grep de 12.741 e vTotTrib em src e supabase/functions: nada. A sonda confirmou que o texto não tem número nem data e que a consulta aponta para www.nfce.fazenda.gov.br. O endereço do RS no sistema é outro (enderecosSefaz.js:15). Lei 12.741/2012 (fonte legal conhecida). Leiaute do DANFE: confirmar no manual oficial.

**Correção sugerida.** Tirar número e série da própria chave (posições 23-25 e 26-34) ou trazê-los na resposta e na reimpressão. Mostrar "NFC-e nº X Série Y, data e hora" e "Protocolo, data e hora da autorização". Usar o endereço de consulta da UF vindo da configuração do estabelecimento, no mesmo campo que vai em urlChave. Incluir a linha de tributos aproximados quando o cálculo existir. Antes, conferir a lista de campos no manual vigente com o contador.

**Verificação.** Fatos do código, conferidos: CupomNfce.jsx:60-194 não usa dataEmissao, dataAutorizacao, número nem série; nfceDanfe.js:230-231 calcula as datas e nada as exibe; :235-237 texto fixo com www.nfce.fazenda.gov.br, enquanto enderecosSefaz.js:15 tem o endereço do RS; ModalCupomNfce.jsx:54-65 não passa dataAutorizacao nem número; emitir-nfce/index.ts:541-557 responde sem numero e serie; nfceEmitidasRepo.js:17-18 (COLUNAS_REIMPRESSAO sem numero e serie). grep de 12.741, 12741, vTotTrib e IBPT em src e supabase/functions: nada. Sonda minha do cupom: o texto não tem número, série nem data, e termina em "Consulte pela Chave de Acesso em www.nfce.fazenda.gov.br". O que NÃO consegui conferir: a lista de campos do Manual do DANFE NFC-e (Portal da NF-e e sites de Sefaz fora da rede desta sessão, www.nfe.fazenda.gov.br e www.sefaz.rr.gov.br não resolvem). A obrigação de layout fica como confirmar, por isso baixei para medio; volta a alto se o manual confirmar.

## T-7, O cupom fiscal sai pela janela de impressão do navegador, fora do Kora Printer, e convive com outro botão de imprimir

- Gravidade: medio. Tipo: ux. Impede emitir: não. Quem resolve: codigo. Esforço: grande.
- Arquivos: src/features/fiscal/desktop/ModalCupomNfce.jsx, src/features/impressao/regras/motorDocumento.js, src/features/impressao/regras/drivers/index.js, src/features/pdv/desktop/checkout/VendaConcluida.jsx

**O que acontece.** Tudo que o caixa imprime (comprovante, comandas, vias) passa pelo Kora Printer, com a impressora da área, a largura de 58 ou 80 mm, as vias e o corte escolhidos lá. Só o cupom fiscal usa window.print(). A cada venda o operador toca Imprimir, a janela do navegador abre, e ele precisa escolher a impressora e confirmar. A largura e o corte do Kora Printer são ignorados, e não existe impressão automática. Atrás da janela, a tela de venda concluída tem "Imprimir comprovante", que sai pelo Kora Printer e não é o documento fiscal. Fechada a janela da nota, esse é o único botão visível. Para reimprimir o cupom fiscal, só indo em Notas emitidas.

**Para quem usa.** No ritmo do balcão, são dois toques e uma janela do navegador a cada venda. O caixa entrega o papel errado (comprovante em vez de cupom fiscal) ou imprime na impressora errada.

**Evidência.** ModalCupomNfce.jsx:76 (const imprimir = () => window.print()). ModalCupomNfce.css:202-216 (truque de visibilidade na impressão). useCheckout.js:414-421 (comprovante por imprimirDocumento com o perfil da impressora). VendaConcluida.jsx:42 ("Imprimir comprovante"). printer/README.md ("Tudo é escolhido na janela do Kora Printer... e não mais no navegador"). grep de nfce e QR em src/features/impressao/regras: nenhum bloco de cupom fiscal.

**Correção sugerida.** Criar no motor de impressão o documento "cupom fiscal" (texto do DANFE mais QR em ESC/POS ou raster), mandar pelo mesmo imprimirDocumento e imprimir sozinho quando a nota for autorizada, com Reimprimir na janela. Quando a venda tem nota, a tela de venda concluída deve trocar "Imprimir comprovante" por "Imprimir cupom fiscal".

**Verificação.** ModalCupomNfce.jsx:76 (const imprimir = () => window.print()). useCheckout.js:414-421 imprime o comprovante por imprimirDocumento com configImpressao.perfilImpressora. VendaConcluida.jsx:42 ("Imprimir comprovante"). usePdvCelular.js:285-294 também só o comprovante. grep de nfce, danfe e QR em src/features/impressao/regras: nenhum documento de cupom fiscal. Ressalva: a frase "tudo que o caixa imprime passa pelo Kora Printer" exagera, porque o driver padrão gratuito do perfil ainda é browser-raster (impressao.js:28-31); o fato confirmado é que o cupom fiscal ignora o perfil e o motor de impressão. Baixei para medio: imprime, mas com atrito e risco de papel errado, sem perda de dado.

## T-8, A emissão pode ser ligada sem certificado e sem CSC, e o caixa imprime um cupom com chave que não existe

- Gravidade: medio. Tipo: ux. Impede emitir: não. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: src/features/fiscal/regras/validarConfigFiscal.js, src/features/fiscal/desktop/PainelFiscal.jsx, src/features/fiscal/desktop/ModalCupomNfce.jsx, src/features/fiscal/regras/nfceDanfe.js

**O que acontece.** A chave "Emissão fiscal ativa" pode ser ligada com o certificado faltando, com a senha ou o ID do CSC faltando e com a IE faltando: a validação só exige os endereços da Sefaz. Ligada assim, cada venda volta como sem_chave e a janela mostra a "prévia" do cupom, com chave de acesso montada em cima de um número que não foi reservado, a tarja "DOCUMENTO PENDENTE DE AUTORIZAÇÃO" e o botão Imprimir ativo. Em Produção não aparece "SEM VALOR FISCAL", porque essa tarja só existe em homologação. A frase "A emissão fiscal ainda não está configurada" nunca aparece, porque com cupom montado a janela não mostra o desfecho.

**Para quem usa.** O consumidor leva um papel com cara de nota fiscal e uma chave inexistente. O dono não fica sabendo que falta configuração.

**Evidência.** validarConfigFiscal.js:90-97 (com a emissão ligada, só os endereços são obrigatórios). PainelFiscal.jsx:350-361 (a chave nunca fica desabilitada). emitir-nfce/index.ts:281-322 (sem_chave devolve chave da prévia, emit e tpAmb). ModalCupomNfce.jsx:45-46 (sem_chave conta como "tem cupom") e :140 (desfecho só sem cupom). nfceDanfe.js:175-185 (SEM VALOR FISCAL só em homologação). Sonda com sem_chave e tpAmb 1: Imprimir presente, sem "SEM VALOR FISCAL", sem "não está configurada", com "PENDENTE DE AUTORIZAÇÃO" e com a chave impressa.

**Correção sugerida.** Desabilitar a chave "Emissão fiscal ativa" enquanto oQueFaltaParaEmitir não estiver vazio ou o certificado estiver vencido, mostrando o motivo ao lado. Na janela, tratar sem_chave como desfecho sem cupom: mostrar a frase de configuração incompleta com o que falta, sem botão Imprimir. Se a prévia continuar existindo, que seja só na Configuração fiscal e com "SEM VALOR FISCAL" sempre.

**Verificação.** validarConfigFiscal.js:89-98 só exige os endereços da Sefaz quando ativo; nada exige certificado nem CSC. PainelFiscal.jsx:350-358 (checkbox nunca desabilitado). emitir-nfce/index.ts:281-322 (sem segredos devolve sem_chave com chave da prévia montada com proximo_numero sem reservar, emit e tpAmb). ModalCupomNfce.jsx:45-46 (sem_chave conta como tem cupom) e :140 (desfecho só sem danfe). nfceDanfe.js:175-185. Sonda minha com sem_chave e tpAmb 1: botão Imprimir presente, sem "SEM VALOR FISCAL", sem "não está configurada", com "DOCUMENTO PENDENTE DE AUTORIZAÇÃO" e com a chave impressa. Correção ao achado: a IE NÃO pode faltar, validarConfigFiscal.js:45-48 exige IE sempre (aceita ISENTO), e CNPJ, razão social e endereço também. Baixei para medio: depende de o dono ligar sem certificado contra o aviso da tela, e o papel sai com a tarja de pendente.

## T-11, Falhas que não são de rede aparecem como "assim que a conexão voltar" e insistem na fila para sempre

- Gravidade: medio. Tipo: bug. Impede emitir: não. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: src/features/fiscal/dados/fiscal.js, src/features/fiscal/regras/nfceMensagem.js, src/app/useDrenoFilaOffline.js, src/features/fiscal/desktop/HistoricoNfce.jsx

**O que acontece.** Toda resposta não ok da função vira status "erro", vai para a fila e gera a frase de conexão. Isso cobre a recusa por papel (403, "Seu acesso não permite emitir nota fiscal"), a emissão em andamento (409) e a falha depois de reservar o número (502). No 502, a função avisa que o número foi reservado e precisa ser acompanhado ou inutilizado, mas a frase não chega a ninguém. A fila reemite com outro número, e o número perdido fica esperando uma inutilização que ninguém foi avisado para fazer. O aviso em Notas emitidas repete "tenta emitir sozinho assim que a conexão voltar".

**Para quem usa.** O dono procura problema de internet que não existe. Fica um buraco na numeração sem ninguém saber que precisa inutilizar.

**Evidência.** fiscal.js:117 e :122 (não ok vira erro). emitir-nfce/index.ts:124-131 (403), :203 e :210 (409), :578-594 (502 com o texto do número reservado). nfceMensagem.js:66-75 (frase de conexão). HistoricoNfce.jsx:166-173. useDrenoFilaOffline.js:162-165.

**Correção sugerida.** Mapear no app cada recusa conhecida para um desfecho próprio: sem permissão (frase da função, sem fila), em andamento (aguardar), número reservado com falha ("a nota ficou pendente", aparece em Notas emitidas com a ação de inutilizar). Deixar a frase de conexão só para falha de rede e 5xx sem corpo.

**Verificação.** fiscal.js:117 e :122 (não ok vira erro, inclusive o 502 cujo corpo diz status pendente). emitir-nfce/index.ts:124-131 (403), :203 e :210 (409 em andamento), :187-189 (409 também quando a nota não bate com a venda), :578-594 (502 com o texto do número reservado). nfceIdempotencia.js:9-16 e :31-35: a linha pendente sem XML assinado é ignorada, então a fila reemite com número novo. nfceMensagem.js:66-75. HistoricoNfce.jsx:166-173. useDrenoFilaOffline.js:162-165. Sonda minha: 403 e 502 viraram status erro, e o 502 com naFila gerou a frase "assim que a conexão voltar". Atenuante: a linha fantasma aparece em Notas emitidas como Pendente, mas sem nada dizendo que precisa inutilizar.

## T-12, A tela de impostos dos produtos é só jargão, item a item, sem modelo pronto, e afirma regras duvidosas

- Gravidade: medio. Tipo: ux. Impede emitir: não. Quem resolve: contador. Esforço: grande.
- Arquivos: src/features/fiscal/desktop/ImpostosAdmin.jsx, src/features/fiscal/desktop/impostos/ModalFiscal.jsx, src/features/fiscal/desktop/impostos/apoio.jsx, src/features/admin/desktop/apoio.jsx

**O que acontece.** Para um dono de lanchonete sem contador, a tela pede NCM, CEST, CFOP, origem, CSOSN, CST ICMS, alíquota e redução de base, CST PIS, CST COFINS, CST IPI e alíquotas de IBS, CBS e IS, sem explicar nenhum, produto por produto. Não existe modelo do tipo "Simples Nacional, lanchonete: comida preparada / bebida / revenda", nem aplicar a uma categoria inteira, embora o menu descreva a tela como "Alíquotas por categoria". O cabeçalho usa "·" como separador e o título "Configuração Fiscal dos Itens" não bate com o menu "Impostos". Duas frases da tela precisam ser conferidas: "IPI, obrigatório para bebidas e produtos industrializados" (para quem revende ou prepara comida, o IPI em geral não se aplica) e "Campos obrigatórios desde jan/2026 no layout NFC-e conforme Reforma Tributária" (confirmar na NT de IBS e CBS e com o contador, principalmente para o Simples).

**Para quem usa.** Sem contador, o dono não preenche a tela. Com contador, são dezenas de formulários repetidos. É o maior obstáculo prático para a primeira nota.

**Evidência.** ModalFiscal.jsx:137-149, 180-197, 212-243 e 255-267. apoio.jsx:45 ("Impostos, Alíquotas por categoria"). ImpostosAdmin.jsx:102-105 (título e subtítulo). Produção: itens_fiscal com 0 linhas, ou seja, ninguém conseguiu preencher até agora.

**Correção sugerida.** Oferecer modelos prontos por regime e tipo de produto, revisados pelo contador (NCM sugerido por tipo, CFOP 5102 ou 5405, CSOSN 102 ou 500), aplicáveis por categoria com conferência item a item, e esconder os campos avançados atrás de "Mais opções". Validar as duas frases com o contador antes de mantê-las na tela.

**Verificação.** ModalFiscal.jsx:137-149 (NCM, CEST, CFOP), :180-197 (CSOSN ou CST, alíquota, redução), :212-246 (CST PIS, COFINS, IPI e a frase "IPI, obrigatório para bebidas e produtos industrializados"), :255-269 (IBS, CBS, IS e "Campos obrigatórios desde jan/2026"). Tudo item a item, sem modelo nem aplicar por categoria. admin/desktop/apoio.jsx:45 ("Impostos, Alíquotas por categoria"). ImpostosAdmin.jsx:103-105 (título "Configuração Fiscal dos Itens" e separador "·"). Produção: itens_fiscal com 0 linhas. Evidência extra: nfceItemFiscal.js:87-90 só leva ncm, cfop, cest, icms, pis e cofins; IPI, IBS, CBS e IS da tela nem chegam à nota. As duas frases de norma ficam como confirmar com o contador (fontes oficiais fora da rede).

## T-13, Testar a nota e passar para Produção não têm caminho guiado

- Gravidade: medio. Tipo: ux. Impede emitir: não. Quem resolve: codigo. Esforço: medio.
- Arquivos: src/features/fiscal/desktop/PainelFiscal.jsx, src/features/fiscal/regras/preenchimentoFiscal.js, src/features/fiscal/regras/nfceXml.js

**O que acontece.** O quadro manda ligar a emissão "quando uma nota de teste tiver dado certo", mas não existe botão de nota de teste. O único jeito de testar é ligar a emissão em homologação e vender de verdade, e aí cada venda do dia sai com nota sem valor fiscal. O tutorial do CSC diz que o CSC de produção é outro, mas a confirmação de "Mudar para Produção?" não lembra de trocar o ID e a senha do CSC nem diz o que acontece com a numeração usada no teste, porque proximo_numero é o mesmo nos dois ambientes. Hipótese a confirmar no MOC: em homologação, a descrição do primeiro item da NFC-e precisa ser "NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL" (rejeição 373), e o montador do XML não faz isso. Assim, a primeira nota de teste seria rejeitada, e pelo T-3 o motivo nem apareceria.

**Para quem usa.** O dono não tem como saber se está pronto sem arriscar o movimento do dia. Ao ir para Produção, pode emitir com o CSC de teste e ver todas as notas recusadas.

**Evidência.** preenchimentoFiscal.js:162 e pendencias.js:49 (falam em nota de teste). Nenhum "nota de teste" ou "emitirTeste" em src. tutoriaisFiscais.js:37-40 (CSC de homologação diferente do de produção). PainelFiscal.jsx:462-477 (o diálogo de Produção não fala de CSC nem de numeração). nfceXml.js:223 (xProd sem tratamento por ambiente). Produção: proximo_numero 1, um contador só por configuração.

**Correção sugerida.** Botão "Emitir nota de teste" na Configuração fiscal (homologação, um item fixo, sem venda), mostrando o resultado traduzido. No diálogo de Produção, checklist com o CSC de produção informado e o aviso sobre a numeração. Conferir no MOC a regra do primeiro item em homologação e, se valer, aplicar só com tpAmb 2.

**Verificação.** preenchimentoFiscal.js:162 e pendencias.js:49 falam em nota de teste; grep de "nota de teste", emitirTeste e notaTeste em src: só textos, nenhuma função. tutoriaisFiscais.js:36 e :40 (CSC de produção é outro). PainelFiscal.jsx:462-477 (diálogo de Produção sem CSC nem numeração). schema.sql:182 (um proximo_numero por configuração); produção: proximo_numero 1. nfceXml.js:223 grava xProd como veio, e grep de HOMOLOGACAO e 373 em src/features/fiscal e supabase/functions: nada. A regra da descrição do primeiro item em homologação (rejeição 373) NÃO foi conferida na fonte oficial (sites fora da rede), fica como confirmar no MOC, como o próprio achado diz.

## T-14, A segunda via em Notas emitidas não é igual à nota: perde o CPF do consumidor e o troco

- Gravidade: medio. Tipo: bug. Impede emitir: não. Quem resolve: codigo. Esforço: medio.
- Arquivos: src/features/fiscal/desktop/BotaoReimprimirNfce.jsx, src/features/fiscal/regras/nfceReimpressao.js, src/features/fiscal/dados/nfceEmitidasRepo.js

**O que acontece.** A reimpressão da lista remonta o cupom a partir da venda lida do banco. Essa leitura não traz o documento do consumidor nem o troco: venda_pagamentos só tem método e valor. A segunda via sai "CONSUMIDOR NÃO IDENTIFICADO" mesmo quando a nota autorizada tem CPF, e sem a linha de troco. O comentário do código diz que o cupom reimpresso é idêntico ao original.

**Para quem usa.** O cliente que pediu a segunda via para reembolso ou declaração recebe um papel sem o CPF dele, diferente da nota na Sefaz.

**Evidência.** BotaoReimprimirNfce.jsx:100-112 (busca a venda sob demanda). vendasRepo.js:27 e :36 (colunas sem documento e sem troco). nfceDanfe.js:161-168 (sem dest, anônimo). nfceReimpressao.js:9-11 (promete cupom idêntico). HistoricoNfce.jsx:241 (venda = { id }).

**Correção sugerida.** Remontar a segunda via a partir do XML autorizado guardado em nfce_emitidas (dest, pagamentos, vTroco, totais). Assim o papel sai igual à nota por construção, e os campos de T-6 também vêm de lá.

**Verificação.** Produção, só leitura: venda_pagamentos tem só id, venda_id, metodo, valor, tenant_id; vendas não tem documento do consumidor nem troco. vendasRepo.js:27 e :36 leem só essas colunas. BotaoReimprimirNfce.jsx:100-112 busca a venda sob demanda; HistoricoNfce.jsx:241 passa venda = { id }. ModalCupomNfce.jsx:56 usa venda?.dest, que não existe na venda lida, e nfceDanfe.js:161-168 cai em CONSUMIDOR NÃO IDENTIFICADO. Sem troco, montarVendaFiscal (nfceVenda.js:127) devolve vPag igual à parte da conta, diferente do vPag da nota original. nfceReimpressao.js:9-10 promete cupom idêntico.

## T-15, O cancelamento pela tela não mostra o prazo restante nem o que fazer depois dele, e aparece para quem não pode cancelar

- Gravidade: medio. Tipo: ux. Impede emitir: não. Quem resolve: codigo. Esforço: medio.
- Arquivos: src/features/fiscal/desktop/CancelarNfce.jsx, src/features/fiscal/dados/fiscal.js, src/features/fiscal/desktop/HistoricoNfce.jsx, src/features/caixa/regras/avisosDoCancelamento.js

**O que acontece.** O botão Cancelar NFC-e não diz quanto tempo resta dos 30 minutos. Passado o prazo, a tela diz só "Fora do prazo de cancelamento da NFC-e.", sem o próximo passo (falar com o contador, cancelamento por substituição ou nota de devolução, conforme a regra do RS, a confirmar). A tela de Notas emitidas abre para quem tem a permissão relatorio, mas a função só aceita gerência. O caixa escreve a justificativa e só depois lê a recusa. A rejeição do evento aparece com o xMotivo cru da Sefaz, e a falha de gravação depois de a Sefaz aceitar mostra o erro do banco (C52 da varredura, aberto). O cancelamento da venda no caixa manda cancelar a nota em outra tela, onde a busca é só pela chave de acesso de 44 dígitos.

**Para quem usa.** O prazo é curto e o operador perde tempo procurando a nota, digitando a justificativa sem poder cancelar, ou lendo um código da Sefaz que não entende.

**Evidência.** CancelarNfce.jsx:94-104 e :188-190 (sem tempo restante nem próximo passo), :197-206 (xMotivo e detalhe crus). nfceEventoCancelamento.js:25-28 (prazo de 30 minutos marcado para confirmar no RS). cancelar-nfce/index.ts:78-85 (PAPEIS_GERENCIA). apoio.jsx:48 (Notas Emitidas com perm relatorio). avisosDoCancelamento.js:6 e :151. HistoricoNfce.jsx:137-138 (busca só pela chave). varredura_2026-12-17.md, C52.

**Correção sugerida.** Mostrar "Pode cancelar até HH:MM (faltam N min)". Fora do prazo, explicar o caminho com o contador. Esconder o botão de quem não é gerência, com a frase "Peça ao gerente". Traduzir o xMotivo do evento (mesma tabela de T-3) e corrigir C52. Oferecer o cancelamento da nota dentro do próprio cancelamento da venda, ou pelo menos um link que já abra a nota certa. Buscar também por número e valor.

**Verificação.** CancelarNfce.jsx:94-104 (sem tempo restante), :188-190 ("Fora do prazo de cancelamento da NFC-e." sem próximo passo), :197-206 (xMotivo ou detalhe crus). nfceEventoCancelamento.js:25-28 (30 minutos marcado para confirmar no RS). cancelar-nfce/index.ts:78-85 (PAPEIS_GERENCIA, guardaEntrada.ts:34 admin e gerente). Rota notas-fiscais com permissão relatorio (rotas/estabelecimento.jsx:90). C52 segue aberto: cancelar-nfce/index.ts:118 e :208 e inutilizar-nfce/index.ts:226-227 ainda mandam a mensagem do banco no detalhe. avisosDoCancelamento.js:6 e :151. Ressalvas: pelo padrão de papéis (constants/roles.js:29-31) o caixa não tem relatorio, então a justificativa escrita e recusada só acontece quando o estabelecimento libera relatorio a um caixa; e a busca aceita trecho da chave (nfceEmitidasRepo.js:65-66, ilike), não só os 44 dígitos, mas continua só por chave.

## T-16, A inutilização confirma "Faixa ?–? inutilizada" e deixa o dono adivinhar quais números pularam

- Gravidade: medio. Tipo: bug. Impede emitir: não. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: src/features/fiscal/desktop/InutilizarNumeracao.jsx, src/features/fiscal/dados/nfceEmitidasRepo.js

**O que acontece.** Depois do sucesso, o componente limpa os campos de número inicial e final antes de desenhar a mensagem que usa esses mesmos campos. O dono lê "Faixa ?–? inutilizada na SEFAZ" e não sabe o que foi inutilizado. Também não há indicação de quais números ficaram sem nota, nem a lista das inutilizações já feitas: a tabela nfce_inutilizacoes existe e nenhuma tela a mostra. Os textos usam o símbolo "≥" ("Número inteiro ≥ 1", "deve ser ≥ a inicial"), que não é o português do dia a dia.

**Para quem usa.** A ação é definitiva e a confirmação não diz o que foi feito. Para usar a inutilização, o dono precisa descobrir sozinho os buracos na sequência.

**Evidência.** InutilizarNumeracao.jsx:48-62 (no sucesso, setNNFIni("") e setNNFFin("")) e :72 (mensagem com nNFIni || "?" e nNFFin || "?"). :221, :224 e :225 ("≥"). Nenhum componente lê nfce_inutilizacoes.

**Correção sugerida.** Guardar a faixa enviada para a mensagem de sucesso. Mostrar "Números sem nota nesta série" com base em nfce_emitidas (incluindo os pendentes por falha depois da reserva), com o atalho "Inutilizar esta faixa", e o histórico das inutilizações. Trocar "≥" por "a partir de 1" e "igual ou maior que o inicial".

**Verificação.** InutilizarNumeracao.jsx:59-64 limpa nNFIni e nNFFin no sucesso, e :72 monta a frase com nNFIni || "?" e nNFFin || "?". Sonda minha (faixa 45 a 48, mock com status inutilizada): o texto renderizado foi "Faixa ?–? inutilizada na SEFAZ.". O teste existente (InutilizarNumeracao.test.jsx:70) só procura /inutilizada na SEFAZ/ e não pega o defeito. :221, :224 e :225 usam "≥". grep de nfce_inutilizacoes em src fora de teste: nenhum componente lê a tabela.

## T-17, Venda de delivery nunca emite NFC-e

- Gravidade: medio. Tipo: lacuna. Impede emitir: não. Quem resolve: dono. Esforço: medio.
- Arquivos: src/features/delivery/hooks/useAvancarPedidoDelivery.js

**O que acontece.** O pedido de delivery vira venda na entrega, mas nenhum caminho do delivery chama a emissão. Com a nota ligada, a venda de delivery sai sem nota, sem aviso e sem aparecer em lugar nenhum como pendência. O delivery está fora desta sessão para mudanças, por isso fica só o registro e a decisão.

**Para quem usa.** O estabelecimento que vende muito por entrega fica com parte do faturamento sem documento fiscal sem perceber.

**Evidência.** grep de emitirDocumentoFiscal e finalizarPagamento em src/features/delivery: nada (o único arquivo listado cita a palavra em comentário). useAvancarPedidoDelivery.js:11-31 (a venda nasce na entrega e baixa o estoque, sem emissão).

**Correção sugerida.** Dono decide, com o contador, se o delivery emite NFC-e na entrega (e quem imprime). Se sim, uma rodada própria do delivery chama a mesma emissão e põe a nota na tela do pedido.

**Verificação.** grep de emitirDocumentoFiscal, finalizarPagamento, nfce e emitir-nfce em src/features/delivery: nenhum resultado. useAvancarPedidoDelivery.js:1-40 importa avancarPedido, logger e estoque, nada fiscal; a venda nasce na entrega e só baixa estoque. A função emitir-nfce só é chamada pelo app (fiscal.js:30 e :94), então nenhuma venda de delivery pede nota.

## C-12, Reimpressão: cupom de contingência pendente não tem segunda via, e a nota de contingência autorizada reimprime como 'aguardando autorização'

- Gravidade: baixo. Tipo: ux. Impede emitir: não. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: src/features/fiscal/regras/nfceReimpressao.js, src/features/fiscal/regras/nfceDanfe.js, src/features/fiscal/desktop/BotaoReimprimirNfce.jsx

**O que acontece.** Só a nota autorizada pode ser reimpressa. Na contingência, o cupom é o único documento do cliente; se o papel enroscar, não há segunda via. A nota de contingência já autorizada reimprime com o aviso de 'aguardando autorização', mesmo tendo protocolo.

**Para quem usa.** O cliente que perdeu o cupom em dia de contingência fica sem documento, e a segunda via de uma nota válida diz que ela ainda não foi autorizada.

**Evidência.** podeReimprimir exige status 'autorizada' (nfceReimpressao.js:27-31). nfceDanfe.js:178-183 acrescenta 'EMITIDA EM CONTINGÊNCIA OFFLINE, AGUARDANDO AUTORIZAÇÃO DA SEFAZ' sempre que tpEmis é 9, sem olhar o protocolo.

**Correção sugerida.** Permitir reimprimir a pendente que tem XML assinado (o mesmo cupom de contingência). Na nota autorizada em contingência, trocar o aviso por 'Emitida em contingência' e o protocolo (confirmar a legenda no manual do DANFE NFC-e).

**Verificação.** podeReimprimir exige status 'autorizada' (nfceReimpressao.js:27-31); sonda com pendente, chave de 44 dígitos e xml_tipo 'assinado' devolve false. nfceDanfe.js:178-182 põe o aviso de contingência sempre que tpEmis é 9; sonda com protocolo preenchido e tpEmis 9 devolve avisos ['EMITIDA EM CONTINGÊNCIA OFFLINE, AGUARDANDO AUTORIZAÇÃO DA SEFAZ']. A legenda correta da nota de contingência já autorizada no manual do DANFE NFC-e fica como confirmar.

## C-13, Cortesia: a tela afirma ao operador uma regra fiscal que ainda está com o contador

- Gravidade: baixo. Tipo: conformidade. Impede emitir: não. Quem resolve: contador. Esforço: pequeno.
- Arquivos: src/features/fiscal/regras/nfceConferencia.js, src/features/fiscal/regras/nfceMensagem.js

**O que acontece.** A venda sem valor a pagar não pede nota, e a tela diz ao operador que 'Venda sem valor a pagar não gera nota fiscal'. O próprio código registra que isso ainda é decisão do dono com o contador, e a pendência continua aberta. A saída da mercadoria fica sem documento nenhum.

**Para quem usa.** O operador aprende uma regra que pode estar errada, e as cortesias ficam sem documento até a resposta do contador.

**Evidência.** nfceConferencia.js:35-41 (comentário: 'Se a cortesia precisa de outro documento fiscal é decisão do dono com o contador') e nfceMensagem.js:57-64 mostram a frase como regra. O recuo no servidor está em emitir-nfce/index.ts:172-179 e no app em fiscal.js:85-87.

**Correção sugerida.** Perguntar ao contador se a cortesia precisa de documento e de qual tipo (por exemplo, NF-e de brinde, ou NFC-e sem pagamento; confirmar). Até a resposta, trocar o texto por algo que não afirme a regra, como 'Esta venda não teve valor a pagar, a nota não foi emitida'.

**Verificação.** nfceConferencia.js:35-41 registra no comentário que 'Se a cortesia precisa de outro documento fiscal é decisão do dono com o contador', e a constante MENSAGEM_SEM_VALOR_A_PAGAR afirma 'Venda sem valor a pagar não gera nota fiscal.'; nfceMensagem.js:57-64 mostra essa frase como título ao operador. Recuo no servidor em emitir-nfce/index.ts:177-179 e no app em fiscal.js:85-87. A pendência com o contador continua aberta, segundo o levantamento informado.

## C-14, O teste de contingência do checklist de go-live não funciona como está escrito

- Gravidade: baixo. Tipo: doc. Impede emitir: não. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: docs/NFCE_CHECKLIST_GO_LIVE.md

**O que acontece.** O checklist manda simular a SEFAZ fora apontando url_autorizacao para um endereço morto. Desde a S-11, a função ignora a URL gravada na configuração e usa a tabela pública por UF, então a simulação não acontece. O roteiro também não cobre nota de contingência rejeitada, cancelamento de nota de contingência nem resposta perdida.

**Para quem usa.** O go-live pode ser dado como conferido sem a contingência ter sido testada uma única vez, e é nela que estão os achados C-1, C-2 e C-4.

**Evidência.** docs/NFCE_CHECKLIST_GO_LIVE.md:139-143 contra emitir-nfce/index.ts:147-154 (config.url_autorizacao é sobrescrita por enderecosDaSefaz). As linhas 133-136 do checklist só testam o caminho feliz de cancelamento e inutilização.

**Correção sugerida.** Trocar o passo por um modo de teste que só vale em homologação (por exemplo, uma variável de ambiente que força o timeout) e incluir no roteiro: nota de contingência autorizada depois (C-1), timeout com resposta perdida (C-2), venda cancelada com nota pendente (C-4) e inutilização de buraco (C-5).

**Verificação.** docs/NFCE_CHECKLIST_GO_LIVE.md:139-143 manda apontar url_autorizacao para um endereço morto; emitir-nfce/index.ts:147-154 sobrescreve config.url_autorizacao com enderecosDaSefaz (tabela pública por UF, enderecosSefaz.js:20 e 26), então a simulação não acontece. As linhas 130-136 só testam o caminho feliz. O mesmo passo diz que 'o reenviar-nfce (ou nova venda autorizada) ... desliga a contingência sozinho', mas a reenviar-nfce não chama set_contingencia_fiscal (grep), e com C-1 a venda nova em contingência nunca é autorizada; o roteiro teria pegado o travamento descrito em C-1 se pudesse ser rodado.

## E-20, A nota é montada com os itens que o caixa manda, conferidos só pelo total

- Gravidade: baixo. Tipo: seguranca. Impede emitir: não. Quem resolve: codigo. Esforço: medio.
- Arquivos: supabase/functions/emitir-nfce/index.ts

**O que acontece.** Descrição, quantidade, código do produto e preço de cada item vêm do corpo da requisição; a função só confere se o total bate com a venda gravada. Um caixa pode trocar um produto tributado por outro com tributação menor mantendo o total, e a nota sai com a classificação fiscal do produto trocado. O isolamento entre estabelecimentos está garantido pela RLS; o risco é de integridade dentro do próprio estabelecimento.

**Para quem usa.** A nota pode não refletir o que foi vendido, e o dono responde por ela.

**Evidência.** emitir-nfce/index.ts:160-189 (venda do corpo, conferirNotaComVenda só com total) e :890-937 (itens_fiscal procurado pelo cProd que veio do caixa).

**Correção sugerida.** Montar os itens a partir de venda_itens gravados (com a mesma regra de rateio), usando o corpo só para o CPF.

**Verificação.** index.ts:160-189 usa venda.itens do corpo e conferirNotaComVenda só compara o total com vendas.total; enriquecerItensFiscais (index.ts:890-937) busca itens_fiscal pelo cProd vindo do caixa. Nada remonta os itens de venda_itens. A RLS do cliente com o JWT do caixa mantém o isolamento entre estabelecimentos; o risco é de integridade dentro do próprio estabelecimento.

## E-23, Publicação da emitir-nfce pendente, mas o troco já está em produção

- Gravidade: baixo. Tipo: operacao. Impede emitir: não. Quem resolve: dono. Esforço: pequeno.
- Arquivos: supabase/functions/emitir-nfce/index.ts, supabase/functions/_shared/guardaEntrada.ts

**O que acontece.** A função no ar é a versão 10, de 2026-12-13T14:21. Depois dela mudaram dois commits que entram no pacote da função: c5ae71ad (recusa da cortesia antes de reservar número) e e129964d (aviso ao Sentry em guardaEntrada.ts). A correção do troco do mesmo c5ae71ad está em nfceVenda.js, que roda no caixa e já foi para produção com a main. Como E-1, E-2 e E-3 também exigem publicar a função, vale publicar uma vez só, com tudo corrigido, em vez de agora e de novo depois.

**Para quem usa.** Nenhum hoje, com a emissão desligada; um caixa com página antiga poderia pedir nota de cortesia e gastar número.

**Evidência.** GET /v1/projects/jgdvylwiuqgjtavffguc/functions: emitir-nfce versão 10, updated_at 2026-12-13T14:21:14. git log desde essa hora nos arquivos importados pela função: c5ae71ad (2026-12-17) e e129964d (2026-12-13T14:22). git branch -r --contains c5ae71ad inclui origin/main.

**Correção sugerida.** Publicar a emitir-nfce junto com as correções de E-1 a E-3 e testar em homologação no mesmo dia.

**Verificação.** GET /v1/projects/jgdvylwiuqgjtavffguc/functions: emitir-nfce versão 10, atualizada em 2026-12-13T14:21:14; cancelar-nfce v9, reenviar-nfce v10, inutilizar-nfce v9, certificado-fiscal v10, todas do mesmo minuto. git log desde essa hora: c5ae71ad (2026-12-17) muda emitir-nfce/index.ts, nfceConferencia.js e nfceVenda.js; e129964d (2026-12-13T14:22) muda _shared/guardaEntrada.ts, importado pela função. 7ddc5756 só mexe em validacaoProvisionamento.ts, que a função não importa. origin/main contém c5ae71ad, então a correção do troco em nfceVenda.js já está no caixa em produção. Hoje sem efeito, porque ativo está false.

## F-13, O regime 2 (Simples com excesso de sublimite) sai com CSOSN, e o MEI (CRT 4) não existe no sistema

- Gravidade: baixo. Tipo: bug. Impede emitir: não. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: src/features/fiscal/regras/nfceXml.js, src/features/fiscal/regras/nfceItemFiscal.js, src/features/fiscal/regras/validarConfigFiscal.js

**O que acontece.** O montador usa CSOSN para CRT 1 e 2. Regra esperada: rejeição 591, 'Informado CSOSN para emissor que não é do Simples Nacional (CRT diferente de 1)', que depois da criação do CRT 4 passou a considerar 1 e 4 (confirmar). Com isso, o CRT 2 deveria usar CST. A configuração só aceita CRT 1, 2 ou 3, então um MEI não consegue se configurar.

**Para quem usa.** O cliente do Simples que passou do sublimite tem todas as notas recusadas, e o MEI não consegue usar a nota.

**Evidência.** Sonda com CRT 2: '<ICMS><ICMSSN102><orig>0</orig><CSOSN>102</CSOSN></ICMSSN102></ICMS>'. nfceXml.js:133-150; nfceItemFiscal.js:99-111; validarConfigFiscal.js:52.

**Correção sugerida.** Contador confirma. Código: CRT 2 usa o grupo de CST; incluir CRT 4 com CSOSN; até lá, barrar CRT 2 com uma frase clara.

**Verificação.** O XSD oficial lista CRT 4 ('Simples Nacional, Microempreendedor individual, MEI') e o sistema recusa: nfceXml.js:318, validarConfigFiscal.js:52 e nfceItemFiscal.js:65 só aceitam 1, 2 ou 3; a sonda com CRT 4 lança 'emit.crt (regime tributário 1/2/3) é obrigatório.'. A sonda com CRT 2 gera ICMSSN102 (nfceXml.js:134). Que o CRT 2 deva usar CST (rejeição 591, regra N12a-10, 'CRT diferente de 1 ou 4') vem só de resultado de busca citando a NT 2024.001; não abri, segue confirmar. Confirmo a parte do MEI, de impacto baixo; se a 591 se confirmar, a parte do CRT 2 é média.

## F-14, Padrões silenciosos viram declaração fiscal errada: PIS e COFINS como isentos e vale refeição como vale alimentação

- Gravidade: baixo. Tipo: conformidade. Impede emitir: não. Quem resolve: contador. Esforço: pequeno.
- Arquivos: src/features/fiscal/regras/nfceItemFiscal.js, src/features/fiscal/regras/nfceXml.js, src/features/fiscal/regras/nfceVenda.js

**O que acontece.** Produto sem CST de PIS ou COFINS sai com CST 07 ('operação isenta') sem ninguém ter escolhido isso, e a tela não exige o campo. 'vale' e 'voucher' viram tPag 10 (vale alimentação), enquanto restaurante recebe sobretudo vale refeição (tPag 11).

**Para quem usa.** A nota passa, mas declara isenção que não existe e a forma de pagamento errada. Na fiscalização, a responsabilidade é do estabelecimento.

**Evidência.** nfceItemFiscal.js:139 (cst ?? "07"); nfceXml.js:180 e :194 (mesmo padrão); nfceVenda.js:37-38 (voucher e vale viram 10).

**Correção sugerida.** Contador define o padrão por regime. Código: exigir o CST de PIS e COFINS no cadastro (com sugestão visível, não escondida) e permitir escolher vale refeição ou vale alimentação no cadastro da forma de pagamento.

**Verificação.** PIS e COFINS sem CST viram 07 em silêncio: nfceItemFiscal.js:139, nfceXml.js:180 e :194; a tela começa com cst_pis e cst_cofins vazios (apoio.jsx:10-11) e o salvar só exige NCM (ModalFiscal.jsx:37); a sonda devolve {cst: '07'}. A parte do vale não acontece como descrita: o PDV só tem dinheiro, crédito, débito e pix (src/constants/metodosPagamento.js:6-11) e meio personalizado ganha id 'custom_<nome>_<hora>' (MeiosPagamentoTab.jsx:46), que nunca é 'vale' nem 'voucher'; um 'Vale refeição' personalizado sai como tPag 99, não 10. Se o 07 é errado depende do regime e do contador.

## F-15, O cupom não mostra o valor aproximado dos tributos (Lei 12.741/2012)

- Gravidade: baixo. Tipo: conformidade. Impede emitir: não. Quem resolve: codigo. Esforço: medio.
- Arquivos: src/features/fiscal/regras/nfceXml.js, src/features/fiscal/regras/nfceDanfe.js, src/features/fiscal/desktop/CupomNfce.jsx

**O que acontece.** A Lei 12.741/2012 e o Decreto 8.264/2014 mandam informar no documento fiscal o valor aproximado dos tributos. O XML não tem vTotTrib e o cupom não tem a linha. Isso não é rejeição da Sefaz: a cobrança é de defesa do consumidor (confirmar). A fonte usual é a tabela do IBPT ('De Olho no Imposto'), gratuita com cadastro (confirmar se continua gratuita para quem desenvolve o software).

**Para quem usa.** O estabelecimento fica exposto a autuação do Procon, mesmo com a nota autorizada.

**Evidência.** Sonda 'vTotTrib: false'; busca por 'tribut' em nfceDanfe.js e CupomNfce.jsx não acha a linha.

**Correção sugerida.** vTotTrib por item e no total, linha 'Tributos totais incidentes (Lei Federal 12.741/2012)' no cupom, e a tabela do IBPT importada por NCM e UF, com versão e fonte.

**Verificação.** Confere: a sonda não tem vTotTrib e não há 12.741, IBPT nem linha de tributos em src/features/fiscal, supabase/functions ou printer. No XSD oficial vTotTrib é opcional, então não é recusa da Sefaz. O art. 1º, parágrafo 2º, da Lei 12.741/2012 (resultado de busca citando o texto no Planalto, não aberto) permite cumprir a lei com painel afixado no estabelecimento ou outro meio, então a linha no cupom não é a única forma. Rebaixo para baixo.

## F-18, Homologação e produção dividem a mesma numeração

- Gravidade: baixo. Tipo: bug. Impede emitir: não. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: src/features/fiscal/regras/enderecosSefaz.js, src/features/fiscal/desktop/PainelFiscal.jsx, supabase/migrations/20260732_proximo_numero_nfce.sql

**O que acontece.** O contador proximo_numero é um só por estabelecimento, e trocar o ambiente só troca os endereços. As notas de teste gastam os números 1 a N, e a produção começa em N mais 1. Na série de produção, os números 1 a N ficam sem uso, e quebra de sequência pede inutilização (Ajuste SINIEF 07/05, confirmar com o contador).

**Para quem usa.** O contador encontra um buraco no começo da série e pede para inutilizar números que nunca existiram em produção.

**Evidência.** 20260732_proximo_numero_nfce.sql:40-60 (um contador por estabelecimento); enderecosSefaz.js:52-63 (a troca de ambiente mexe só nos endereços); produção hoje com proximo_numero 1 e ambiente 2.

**Correção sugerida.** Usar uma série própria para homologação, combinada com o contador, ou voltar o contador para 1 na virada para produção, com confirmação na tela.

**Verificação.** Confere: um contador só por estabelecimento (supabase/migrations/20260732_proximo_numero_nfce.sql:40-60, UPDATE em tenant_fiscal_config.proximo_numero), enderecosAoTrocarAmbiente só mexe nos endereços (enderecosSefaz.js:54-63) e o bloco 6 do checklist manda trocar ambiente, CSC e ligar, sem falar de número ou série. Produção hoje: ambiente 2, série 1, proximo_numero 1. A tela já tem o campo Série (PainelFiscal.jsx:338), então usar série própria na homologação dispensa código, só precisa entrar no checklist. Se o buraco no começo da série de produção exige inutilização é do contador (confirmar).

## S-4, O add-on pago de nota fiscal só é cobrado no navegador: as funções emitem e guardam certificado para quem não contratou

- Gravidade: baixo. Tipo: seguranca. Impede emitir: não. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: supabase/functions/emitir-nfce/index.ts, supabase/functions/reenviar-nfce/index.ts, supabase/functions/certificado-fiscal/index.ts, src/app/rotas/estabelecimento.jsx, src/features/fiscal/desktop/PainelFiscal.jsx

**O que acontece.** Nenhuma das cinco funções fiscais confere se o estabelecimento tem o add-on 'nfe' ativo. O único portão está no PDV e na lista de pendências. A tela da Configuração fiscal também abre sem o add-on.

**Para quem usa.** Um estabelecimento que não paga a nota fiscal liga a emissão e emite chamando a função direto. A receita do add-on vaza, e o Console mostra o add-on desligado para quem está emitindo.

**Evidência.** Busca por addon, tenant_addons, planos_modulos e assinatura nas cinco funções (emitir, cancelar, reenviar, inutilizar, certificado-fiscal) e em credenciaisFiscais.ts: nenhum resultado. Portões só no navegador: useFinalizarPagamento.js:173 e usePendenciasDeConfiguracao.js:19. Rota /app/fiscal (src/app/rotas/estabelecimento.jsx:93) pede só a permissão configuracoes. Produção: o tenant d96e3643 guardou configuração e certificado sem ter o add-on. ADR-005 §3 e decisão 019: nota fiscal é add-on pago, 'pergunta apenas se seu tenant tem o add-on ativo'.

**Correção sugerida.** Função SQL estável tenant_tem_addon(codigo) e checagem no começo da emitir-nfce, reenviar-nfce e certificado-fiscal, com recusa e frase humana ('A nota fiscal não está contratada para este estabelecimento. Fale com a Kora.'). Cancelar e inutilizar continuam liberadas, para quem desligou o add-on poder resolver notas já emitidas. A Configuração fiscal avisa quando o add-on está desligado.

**Verificação.** Busca por addon, tenant_addons, planos_modulos nas cinco funções fiscais, em credenciaisFiscais.ts e em nfceTransmissao.ts: nenhum resultado (os únicos acertos são a palavra 'assinatura' do XML). Portões só no navegador: useFinalizarPagamento.js:173 e usePendenciasDeConfiguracao.js:19. Rota 'fiscal' (estabelecimento.jsx:93) pede só 'configuracoes'. Produção: d96e3643 tem configuração e certificado gravados sem ter o add-on. Rebaixo de médio para baixo: a decisão 040 (memory/decisions.md:98, 2026-11-30) revisou a 019 e pôs a NFC-e dentro do pacote único de R$ 89,90, 'sem add-on pago à parte' (pacoteKora.js:28), e a própria linha da 019 está marcada 'Revisada (ver 040)'. O argumento de receita que vaza não vale para o pacote vendido hoje; o que sobra é a incoerência entre o Console (add-on desligado) e o servidor (emite assim mesmo).

## S-7, Número de nota pode ser gasto fora da emissão: o caixa chama proximo_numero_nfce direto e o admin reescreve o contador

- Gravidade: baixo. Tipo: seguranca. Impede emitir: não. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: supabase/migrations/20260732_proximo_numero_nfce.sql, supabase/migrations/20260731_tenant_fiscal_config.sql, supabase/functions/emitir-nfce/index.ts, src/features/fiscal/dados/fiscalConfigRepo.js

**O que acontece.** A reserva de número é uma RPC que o usuário logado executa pela API, e o contador é uma coluna que o admin atualiza direto. Nenhum dos dois caminhos deixa registro.

**Para quem usa.** Cada chamada direta abre buraco na sequência sem registro, e número pulado precisa ser inutilizado (Ajuste SINIEF 07/05, cláusula 14ª, para NF-e; confirmar a regra da NFC-e no Ajuste SINIEF 19/16). Voltar o contador gera nota com número repetido, recusada por duplicidade.

**Evidência.** Produção: proximo_numero_nfce SECURITY DEFINER, authenticated com EXECUTE, aceita caixa, gerente e admin do próprio tenant e só faz UPDATE ... RETURNING, sem gravar nada em nfce_emitidas. fiscal_config_write_admin (FOR ALL) e o UPDATE por coluna de authenticated incluem proximo_numero e serie; fiscalConfigRepo.js:25-26 deixa proximo_numero fora do que a tela grava, mas o banco aceita. A RPC olha o papel do JWT, não users.active, então conta desativada segue podendo chamar até o token vencer (guardaEntrada.ts:20-27).

**Correção sugerida.** Tirar o EXECUTE de authenticated e fazer a emitir-nfce reservar com o cliente do servidor depois do portão; melhor, uma função só que reserva o número e grava a linha de reserva em nfce_emitidas na mesma transação. REVOKE UPDATE (proximo_numero) ON tenant_fiscal_config FROM authenticated.

**Verificação.** Produção: proximo_numero_nfce(uuid) SECURITY DEFINER, ACL com authenticated=X; a definição confere tenant e gastro_role IN ('caixa','gerente','admin') e só faz UPDATE ... RETURNING, sem gravar em nfce_emitidas. has_column_privilege('authenticated','public.tenant_fiscal_config','proximo_numero','UPDATE') = true e fiscal_config_write_admin (FOR ALL, admin do próprio tenant). fiscalConfigRepo.js:24-35 deixa proximo_numero fora da gravação da tela, mas o banco aceita. O papel vem do JWT; o custom_access_token_hook só tira o papel de conta desativada na renovação do token (até 1 hora). Rebaixo para baixo: exige funcionário mal-intencionado chamando a API direto, sem ganho para ele, e o buraco se resolve com inutilização; reescrever o contador é do admin, que é o próprio dono. Mesmo critério com que a C49 foi rebaixada. A regra de inutilização do Ajuste SINIEF citada não foi conferida (confaz.fazenda.gov.br fora da rede desta sessão), fica 'confirmar'.

## S-10, Apagar os dados de um estabelecimento deixa certificado, senha e CSC no cofre (C48, ainda aberto)

- Gravidade: baixo. Tipo: seguranca. Impede emitir: não. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: supabase/migrations/20261222_certificado_fiscal_por_estabelecimento.sql

**O que acontece.** A exclusão de estabelecimento apaga a ficha do certificado, mas não os três segredos que ela aponta no Vault.

**Para quem usa.** Credencial de ex-cliente fica guardada sem dono depois de uma exclusão que se declara completa (retenção indevida pela LGPD). Continua cifrada e inacessível a outros estabelecimentos.

**Evidência.** Produção: a definição de apagar_dados_estabelecimento não menciona vault (position('vault') = 0). tenant_certificado_fiscal só guarda os ids (20261222:24-36), e fiscal_remover_certificado é a única função que apaga de vault.secrets (20261222:135-139). C48 da varredura de 2026-12-17 segue aberto.

**Correção sugerida.** Na mesma transação de apagar_dados_estabelecimento, ler cert_secret_id, senha_secret_id e csc_secret_id e apagar esses ids de vault.secrets, como fiscal_remover_certificado já faz.

**Verificação.** Produção: a definição de apagar_dados_estabelecimento(uuid,text) tem position('vault') = 0 e position('secret') = 0. Ela apaga por varredura toda tabela de public com coluna tenant_id (o que inclui tenant_certificado_fiscal, que também tem ON DELETE CASCADE de tenants, 20261222:25) e nunca toca em vault.secrets. tenant_certificado_fiscal guarda só cert_secret_id, senha_secret_id e csc_secret_id (20261222:24-36); fiscal_remover_certificado é quem apaga do cofre (20261222:131-141). Nenhum gatilho em tenant_certificado_fiscal em produção. C48 (varredura_2026-12-17.md:462) segue aberto. Correção de detalhe: a função não nomeia tenant_certificado_fiscal; a ficha some pela varredura genérica.

## S-11, Remover ou trocar o certificado não deixa rastro de quem fez

- Gravidade: baixo. Tipo: operacao. Impede emitir: não. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: supabase/functions/certificado-fiscal/index.ts

**O que acontece.** Remover apaga a linha da ficha e os segredos; nada registra quem removeu. Na troca, só o último usuário fica em atualizado_por.

**Para quem usa.** Se o certificado some e a nota para, ninguém sabe quem removeu nem quando.

**Evidência.** certificado-fiscal/index.ts:197-201 chama fiscal_remover_certificado, que apaga a linha de tenant_certificado_fiscal (20261222:135-139). Nenhuma das três ações (salvar, salvar_csc, remover) grava em log de atividade.

**Correção sugerida.** Registrar em activity_log, sem bloquear a operação, as ações salvar, salvar_csc e remover com usuário e data, sem conteúdo do certificado.

**Verificação.** certificado-fiscal/index.ts:183-201: salvar_csc chama fiscal_gravar_csc e remover chama fiscal_remover_certificado, que apaga a linha (20261222:135-139); nenhuma das ações grava log (grep por operator_logs, activity ou registrar no arquivo: só registrarFalhaInterna no erro). Nada em src/features/fiscal grava log de operador. Correção de detalhe: a tabela activity_log não existe em produção; a de log de operação é operator_logs (information_schema.tables), então o registro sugerido deve ir para ela.

## S-12, anon tem todos os privilégios de tabela em tenant_fiscal_config, nfce_emitidas, nfce_inutilizacoes e itens_fiscal

- Gravidade: baixo. Tipo: seguranca. Impede emitir: não. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: supabase/migrations/20260731_tenant_fiscal_config.sql, supabase/migrations/20260733_nfce_emitidas.sql, supabase/migrations/20260736_nfce_inutilizacoes.sql

**O que acontece.** A proteção dessas tabelas contra quem não está logado depende só da RLS; os grants continuam abertos.

**Para quem usa.** Uma policy futura com OR mal escrito abriria dado fiscal para quem nem fez login.

**Evidência.** Produção, information_schema.role_table_grants: anon com DELETE, INSERT, SELECT, TRUNCATE e UPDATE nas quatro tabelas. Hoje a RLS barra, porque tenant_atual_id() é nulo para anon. nfce_emissao_trava (20270119) e tenant_certificado_fiscal (20261222:42-43) já fazem REVOKE ALL FROM anon.

**Correção sugerida.** REVOKE ALL nessas quatro tabelas FROM anon, como já foi feito nas duas mais novas, com guarda SQL que cobre.

**Verificação.** Produção, information_schema.role_table_grants: anon com DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE e UPDATE em itens_fiscal, nfce_emitidas, nfce_inutilizacoes e tenant_fiscal_config; has_table_privilege('anon','public.nfce_emitidas','SELECT') = true e TRUNCATE em itens_fiscal = true. tenant_certificado_fiscal e nfce_emissao_trava não aparecem com grant para anon (REVOKE em 20261222:42-43). Hoje a RLS barra porque tenant_atual_id() é nulo para anon. TRUNCATE não passa pela RLS, mas a API REST não expõe TRUNCATE, então segue latente.

## T-18, Cortesia pede CPF na nota e afirma que não gera nota fiscal antes de o contador responder

- Gravidade: baixo. Tipo: conformidade. Impede emitir: não. Quem resolve: contador. Esforço: pequeno.
- Arquivos: src/features/pdv/hooks/useCheckout.js, src/features/fiscal/regras/nfceMensagem.js

**O que acontece.** Numa venda de R$ 0,00, o caixa passa pela janela "CPF na nota fiscal" com o botão "Emitir sem CPF R$ 0,00", e em seguida lê "Venda sem valor a pagar não gera nota fiscal". A pergunta é inútil, e a frase afirma uma regra que ainda está nas pendências do dono para o contador. Para brinde ou bonificação, costuma valer outro documento (NF-e com CFOP 5.910), a confirmar com o contador e a Sefaz-RS.

**Para quem usa.** Um toque a mais no balcão, e uma frase da tela que pode estar dizendo ao dono uma regra fiscal errada.

**Evidência.** useCheckout.js:378-385 (abre a janela do CPF sem olhar o total). ModalCpfNota.jsx:111-112. nfceMensagem.js:57-64. Pendência do dono: perguntar ao contador se a cortesia precisa de documento fiscal.

**Correção sugerida.** Pular a janela do CPF quando o total pago for zero. Trocar a frase por algo neutro ("Esta venda não teve valor a pagar, por isso não saiu NFC-e") até o contador responder, e só depois decidir se precisa de outro documento.

**Verificação.** useCheckout.js:381-384 abre a janela do CPF só pelo add-on, sem olhar o total; podeConfirmar (useCheckout.js:197-199) não barra total zero. ModalCpfNota.jsx:111-112 ("Emitir sem CPF" com o total, que seria R$ 0,00). fiscal.js:85-86 devolve sem_valor e nfceMensagem.js:57-64 diz "Venda sem valor a pagar não gera nota fiscal.". A regra fiscal da cortesia segue pendente com o contador, como diz o achado.

## T-19, Detalhes de toque e de texto: X pequeno, avisos repetidos, ID do CSC com jargão e o atalho de IE isenta

- Gravidade: baixo. Tipo: ux. Impede emitir: não. Quem resolve: codigo. Esforço: pequeno.
- Arquivos: src/features/fiscal/desktop/ModalCupomNfce.css, src/features/fiscal/regras/nfceDanfe.js, src/features/fiscal/desktop/CupomNfce.jsx, src/features/fiscal/desktop/PainelFiscal.jsx

**O que acontece.** O X que fecha a janela da nota tem cerca de 32 px (ícone de 20 com folga de 6), abaixo do alvo de toque recomendado para PDV. Na nota pendente o papel repete três vezes a mesma ideia ("EMITIDA EM CONTINGÊNCIA OFFLINE, AGUARDANDO AUTORIZAÇÃO", "DOCUMENTO PENDENTE DE AUTORIZAÇÃO" e "Aguardando autorização da SEFAZ"). O CPF sai no papel sem máscara (11 dígitos corridos). O campo avançado chama "ID do CSC (idToken)" e diz "NÃO é o valor secreto", com jargão e caixa alta. O botão "A empresa é isenta de IE" fica a um toque, mas quem emite NFC-e é contribuinte de ICMS, e emitente sem IE tende a ser recusado (a confirmar no MOC, regras de IE do emitente). O tutorial já pede a confirmação do contador.

**Para quem usa.** São atritos pequenos no balcão e um atalho que leva o dono a uma configuração que tende a ser recusada.

**Evidência.** ModalCupomNfce.css:52-58 e ModalCupomNfce.jsx:95. nfceDanfe.js:175-185 e CupomNfce.jsx:168-172. CupomNfce.jsx:155 e nfceDanfe.js:161-166. PainelFiscal.jsx:344-345. PainelFiscal.jsx:279-281 e tutoriaisFiscais.js:19.

**Correção sugerida.** Alvo de pelo menos 44 px no X. Uma tarja só por situação. CPF com máscara. Rótulo "Número do CSC" sem o termo técnico. Mover "isenta de IE" para dentro do tutorial, com a frase de confirmar com o contador.

**Verificação.** ModalCupomNfce.css:51-59 (padding 6px) com LuX size 20 em ModalCupomNfce.jsx:95, cerca de 32 px. nfceDanfe.js:178-185 junta a tarja de contingência e "DOCUMENTO PENDENTE DE AUTORIZAÇÃO", e CupomNfce.jsx:170-171 ainda escreve "Aguardando autorização da SEFAZ" (a sonda do T-8 mostrou as duas). CupomNfce.jsx:155 imprime o documento como veio. PainelFiscal.jsx:344-345 ("ID do CSC (idToken)" e "NÃO é o valor secreto"). PainelFiscal.jsx:279-281 ("A empresa é isenta de IE" a um toque) e tutoriaisFiscais.js:19. A recusa de emitente sem IE fica como confirmar no MOC (fonte oficial fora da rede).

## Descartados

- E-5, A primeira nota de homologação vai ser recusada: falta o texto obrigatório do ambiente de homologação: O fato do código conferi: "AMBIENTE DE HOMOLOGACAO" só aparece em nfceDanfe.js:176 (cupom); nfceXml.js:223 grava xProd como vem e :404 grava dest.xNome como vem; produção tem ambiente 2. A regra da Sefaz (rejeição 373 para o primeiro item da NFC-e em homologação, 598 para o nome do destinatário) não consegui abrir em fonte oficial: o XSD oficial não traz essa exigência, e os portais nfe.fazenda.go
- E-13, Responsável técnico (infRespTec) não é informado: O fato conferi: grep por infRespTec em src e supabase não acha nada. Mas o próprio achado diz que falta confirmar se o RS exige o grupo na NFC-e hoje, e eu também não consegui: no XSD oficial infRespTec é opcional (minOccurs 0) e as fontes citadas são de terceiros (Oobj, Senior); portais da Sefaz bloqueados nesta sessão. Sem a exigência, a ausência não é defeito. Fica como pergunta a confirmar ant
- E-18, Formas de pagamento: falta o grupo do cartão e a descrição de "outros", e o PIX pode estar no código errado: Os fatos conferi: nfceVenda.js tem pix "17", voucher e vale "10", resto "99"; nfceXml.js:420-433 só escreve tPag e vPag. Mas tudo o que faria disso um defeito é regra de validação que não consegui abrir: no XSD oficial o grupo card e o xPag são opcionais e o tPag é só [0-9]{2}, sem tabela de códigos; minha sonda com cartão, PIX e 99 passa no esquema. A exigência do card com tpIntegra no RS, do xPa
- E-21, Sem o valor aproximado dos tributos e sem decisão sobre a taxa de serviço na nota: Parte conferida: grep por vTotTrib, IBPT e 12.741 em src e supabase não acha nada; nfceVenda.js rateia taxa como vOutro. Parte refutada: a decisão sobre a taxa de serviço está registrada em .full-auto/historico/2026-12-13-onda-5/DECISOES.md:5 (R-01: vOutro fora da base do ICMS, "Conferir com o contador do primeiro cliente de regime normal"), então "não encontrei registrada" não procede; o que falt
- E-22, Nome do primeiro estabelecimento fixo em toda nota, e indicadores fixos de venda presencial: A premissa principal não procede: memory/decisions.md, decisão 017, diz "A marca GastroMundi é a plataforma/produto; cada cliente pode ter sua própria identidade sobreposta". Então verProc "GastroMundi" (nfceXml.js:368) é o nome da plataforma, não o do primeiro estabelecimento, e não fere o white-label. Resta um detalhe menor: o XSD oficial define verProc como "versão do aplicativo utilizado no pr
- S-9, Homologação e Produção usam o mesmo contador de número: ao virar Produção, a numeração começa de onde os testes pararam (confirmar): O fato de código se confirma: tenant_fiscal_config tem um proximo_numero só (20260731:56), PainelFiscal.jsx:154-167 troca o ambiente sem tocar no contador, o modal 'Mudar para Produção?' (:462-475) não fala de numeração, e o índice de produção nfce_emitidas_numero_unico é (tenant_id, tp_amb, serie, numero), então não há colisão, só o salto. Mas o achado só é defeito se a norma exigir que a Produçã
- F-4, Venda no cartão sai sem o grupo de cartão que a NFC-e exige: O código confere: a sonda gera '<detPag><tPag>03</tPag><vPag>10.00</vPag></detPag>' sem card, e não há card, tpIntegra nem xPag em src/features/fiscal ou supabase/functions. Mas no XSD oficial que abri, card e xPag são opcionais (minOccurs 0) e o XML do cartão passa no schema; a recusa depende da regra YA04-10 (rejeição 391) do MOC, que não consegui abrir (MOC em moc.sped.fazenda.pr.gov.br e NT 20
- F-8, Falta o grupo do responsável técnico, e a Kora precisa de um CNPJ para preenchê-lo: O código confere: a sonda não tem infRespTec e nfceXml.js:368 fixa verProc 'GastroMundi' (montarEntradaXml em emitir-nfce/index.ts:850-858 não passa verProc), o que fere a regra white-label do projeto. Mas no XSD oficial infRespTec tem minOccurs 0, e resultados de busca citando a NT 2018.005 e a NT 2020.005 no Portal da NF-e dizem que a rejeição 972 é facultativa, a critério da UF. Não achei nem c
- F-9, A emitir-nfce publicada é anterior à correção de troco e cortesia: A data confere (emitir-nfce versão 10, atualizada em 2026-12-13 14:21 UTC; c5ae71ad é de 2026-12-17), mas o efeito descrito não acontece. A correção C3 não mora na função: o vPag com troco é montado no navegador, em nfceVenda.js:116-133, chamado por src/features/fiscal/dados/fiscal.js:77, e a função só repassa os pagamentos (montarEntradaXml, emitir-nfce/index.ts:876; a própria varredura_2026-12-1
- F-10, Em homologação, a descrição do primeiro item não leva o texto que a Sefaz exige: O código confere: com tpAmb 2 a sonda gera '<xProd>Refrigerante</xProd>' (nfceXml.js:223) e só o cupom tem a tarja (nfceDanfe.js:176). A regra (I04-10, rejeição 373) não está no schema e não consegui abrir o MOC nem a NT 2015.002 (gov.br fora da rede). Resultados de busca que citam a NT 2015.002 dizem que, para NFC-e, essa regra é opcional a critério da UF. Sem saber se o RS aplica, fica como conf
