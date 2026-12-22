# Nota fiscal (NFC-e)

Esta área prepara o estabelecimento para emitir a nota fiscal do consumidor (NFC-e) em cada venda do caixa, e depois deixa consultar, reimprimir, cancelar e inutilizar notas.

**Quem usa:** Administrador (configura tudo, envia o certificado, inutiliza números). Gerente (consulta, reimprime e cancela notas). Caixa (emite a nota ao fechar a venda e reenvia pendentes).
**Onde fica:** menu lateral "Gestão" (/app/admin), cartões "Configuração Fiscal" (/app/fiscal), "Notas Emitidas" (/app/notas-fiscais) e "Impostos". A emissão acontece na "Frente de Caixa" (/app/pdv), ao confirmar o pagamento.
**Computador ou celular:** configuração, histórico, cancelamento e inutilização só no computador. No celular a venda pode emitir a nota em segundo plano, mas não pergunta CPF, não mostra o cupom e não tem tela de notas.

**Atenção:** até hoje (22/12/2026) nenhuma NFC-e foi emitida pelo sistema, nem de teste. Há bloqueios conhecidos no próprio sistema e na configuração: o certificado digital guardado venceu, faltam CSC e Inscrição Estadual, nenhum produto tem os impostos cadastrados, e mesmo com tudo preenchido a Sefaz recusaria a nota por defeitos que ainda estão sendo corrigidos (QR Code, alguns códigos de imposto, o usuário Caixa não lê o cadastro fiscal). Não prometa nota fiscal para cliente nenhum antes de a Kora confirmar que a primeira nota de teste foi autorizada.

## Pedir ao contador o que a nota precisa

**Para quem:** dono do estabelecimento.
**Onde:** fora do sistema, antes de começar.

1. Peça ao contador o número da **Inscrição Estadual** e se ela está ativa no estado.
2. Pergunte o regime da empresa: Simples Nacional, Simples com excesso de sublimite ou Regime Normal.
3. Pergunte se a empresa já emitiu NFC-e por outro sistema. Se sim, anote a série e o último número usado.
4. Pergunte se a empresa já está credenciada como emissora de NFC-e na Receita Estadual. Se não, peça ajuda para credenciar.
5. Peça a tabela de impostos por grupo de produto (comida feita na casa, café e bebidas preparadas, refrigerante, cerveja e água, produtos de revenda). Para cada grupo: NCM, CFOP, CSOSN (Simples) ou CST (Regime Normal), CEST quando houver substituição tributária, e CST de PIS e de COFINS.
6. Pergunte também:
   - se o Simples vai precisar informar IBS e CBS na nota a partir de 04/01/2027;
   - se a taxa de serviço de 10% entra na nota;
   - se venda de cortesia (valor zero) precisa de algum documento fiscal;
   - qual o prazo para cancelar uma nota (o sistema usa 30 minutos) e o que fazer depois do prazo;
   - qual o prazo para inutilizar números pulados no seu estado;
   - se as notas de teste devem usar uma série separada;
   - se o cupom deve trazer o valor aproximado dos tributos;
   - se a Sefaz exige no cupom os dados do cartão e como lançar vale-refeição;
   - se é aceitável a nota sair depois, com a hora do envio, quando o caixa fica sem internet.
7. Compre o certificado digital **A1 e-CNPJ** da empresa (é pago, e é do estabelecimento). Guarde o arquivo .pfx e a senha.

**Atenção:** o sistema não decide imposto nenhum. Sem a tabela do contador não dá para cadastrar os produtos, e sem os produtos cadastrados nenhuma nota sai.

## Ver o que falta para emitir nota

**Para quem:** Administrador.
**Onde:** "Gestão" → "Configuração Fiscal" (/app/fiscal), quadro **"Situação da nota fiscal"** no topo.

1. Abra "Gestão" no menu lateral e toque no cartão **"Configuração Fiscal"**.
2. No topo, o quadro lista cada passo com **"Feito."** ou **"Falta."**: "Certificado digital", "Dados da empresa", "Inscrição Estadual", "CSC (código da Sefaz para o QR Code)", "Endereços da Sefaz" e "Emissão ligada".
3. Embaixo de cada passo aparece o detalhe, por exemplo "Falta a senha do CSC, no quadro do certificado."
4. Quando nada falta, o título muda para **"Tudo pronto para emitir"**. Com a emissão ligada, muda para **"Nota fiscal ligada"**.
5. O mesmo aviso aparece no Painel e em Configurações, como pendência "Nota fiscal", para quem tem o add-on de nota ligado.

**Se der errado:** "Não foi possível carregar a configuração." → toque em **"Tentar de novo"**. Se continuar, confira a internet.
**Atenção:** o quadro conta o certificado como "Feito." mesmo se ele estiver vencido. Olhe a etiqueta do certificado ("Válido", "Vence em X dias", "Vencido") logo abaixo.

## Enviar o certificado digital A1

**Para quem:** só o Administrador (papel "Administrador"). Outros papéis veem a ficha, mas não enviam.
**Onde:** "Configuração Fiscal", quadro **"Certificado digital"**.

1. Tenha em mãos o arquivo do certificado (.pfx ou .p12) e a senha que veio com ele.
2. No quadro "Certificado digital", toque em **"Escolher arquivo"** e escolha o arquivo.
3. Em **"Senha do certificado"**, digite a senha.
4. Toque em **"Enviar certificado"**. O botão mostra "Conferindo o certificado..." enquanto o servidor confere.
5. Deu certo quando aparece "Certificado guardado: A1 de (nome da empresa), vale até (data)." Se o sistema conseguiu, aparece também "Os dados da empresa foram preenchidos sozinhos."
6. A ficha passa a mostrar o titular, o CNPJ, "Vale até" e a etiqueta "Válido".

Se você só tem o certificado instalado no Windows, abra **"Só tem o certificado instalado no computador?"** no próprio quadro e siga os passos para exportar o .pfx com a chave privada.

**Se der errado:**
- "Este arquivo não é um certificado digital (.pfx ou .p12)." → escolha o arquivo certo.
- "A senha não abre este certificado. Confira a senha e tente de novo."
- "Este arquivo não traz a chave do certificado. Exporte de novo marcando a opção de exportar a chave privada."
- "Este certificado não é de empresa (e-CNPJ)..." → precisa ser o A1 do CNPJ do estabelecimento, não o de pessoa física.
- "Este certificado é do CNPJ X, e o estabelecimento é do CNPJ Y..." → o CNPJ digitado na configuração é outro. Use o certificado da própria empresa.
- "Este certificado venceu em (data). Renove com a certificadora e envie o novo."
- "Este CNPJ já tem certificado em outro estabelecimento do sistema. Fale com o suporte da Kora."
- "Só o dono do estabelecimento pode mexer no certificado digital." → entre com um usuário Administrador.
**Atenção:** o certificado A1 vale um ano. Quando vence, o caixa para de emitir nota sem mostrar aviso nenhum. Anote a data de "Vale até" e renove antes.

## Trocar ou remover o certificado

**Para quem:** Administrador.
**Onde:** "Configuração Fiscal", quadro "Certificado digital".

1. Na ficha do certificado, toque em **"Trocar certificado"**.
2. Escolha o arquivo novo, digite a senha e toque em **"Enviar certificado"**. Para desistir, toque em **"Cancelar"**.
3. Para tirar o certificado, toque em **"Remover"**. O sistema pergunta "Sem certificado o estabelecimento para de emitir nota. Remover mesmo assim?". Toque em **"Remover"** de novo para confirmar.
4. Depois de remover aparece "Certificado removido. O estabelecimento não emite nota até enviar outro."

**Atenção:** ao trocar o certificado, confira a senha do CSC de novo no mesmo quadro. Hoje a troca e a remoção não ficam registradas no histórico de quem fez.

## Informar a Inscrição Estadual

**Para quem:** Administrador.
**Onde:** "Configuração Fiscal", quadro "Situação da nota fiscal" (enquanto falta) ou "Conferir os dados preenchidos" → "Identidade".

1. Enquanto a IE falta, o campo **"Inscrição Estadual (IE)"** aparece no próprio quadro do topo.
2. Digite só os números. No RS são 10 números.
3. Toque em **"Salvar"**.
4. Se não sabe o número, abra **"Não sei onde achar a Inscrição Estadual"** logo abaixo: pergunte ao contador, procure o cartão de inscrição ou consulte pelo CNPJ no Sintegra.

**Se der errado:** "Informe a Inscrição Estadual (só números) ou ISENTO." → tire pontos e barras.
**Atenção:** existe o atalho **"A empresa é isenta de IE"**, mas restaurante, bar e café quase sempre têm IE. Só use se o contador confirmar. A Sefaz não aceita a nota de quem vende ao consumidor sem IE.

## Gerar e informar o CSC

**Para quem:** Administrador.
**Onde:** portal da Receita Estadual (fora do sistema) e depois "Configuração Fiscal".

1. Entre no portal da Receita Estadual do seu estado (no RS, sefaz.rs.gov.br) com o certificado digital da empresa.
2. Na área da NFC-e, gere o CSC de **homologação** (teste). Se o portal pedir credenciamento como emissor de NFC-e, faça ali mesmo ou peça ao contador.
3. A Sefaz mostra dois dados: o **ID** (número curto, por exemplo 000001) e o **código** (sequência longa de letras e números).
4. No sistema, no quadro do topo (ou em "Emissão"), digite o ID em **"ID do CSC"** e toque em **"Salvar"**.
5. No quadro "Certificado digital", em **"Senha do CSC"**, cole o código longo e toque em **"Salvar"** ao lado. Aparece "Senha do CSC guardada." e a etiqueta muda de "Falta informar" para "Informada".
6. O passo a passo também está no próprio sistema, em **"Não sei como gerar o CSC"**.

**Se der errado:**
- "O ID do CSC tem até 6 dígitos."
- "A senha do CSC tem entre 16 e 36 caracteres. Confira no portal da Sefaz."
- "Envie o certificado digital antes da senha do CSC." → o campo da senha só aparece depois do certificado.
**Atenção:** o CSC de homologação e o de produção são diferentes. O sistema guarda só um. Ao passar para Produção, troque o ID e a senha.

## Conferir os dados da empresa

**Para quem:** Administrador.
**Onde:** "Configuração Fiscal" → **"Conferir os dados preenchidos"** (ou **"Preencher os dados à mão"**, se não houver certificado).

1. Depois do certificado, o sistema preenche sozinho CNPJ, razão social, nome fantasia, endereço, código IBGE do município, telefone e regime, pela consulta pública do CNPJ.
2. Abra **"Conferir os dados preenchidos"** e confira as seções **"Identidade"** e **"Endereço do emitente"**.
3. Em **"Regime tributário"**, confira com o contador: "Simples Nacional", "Simples Nacional, excesso de sublimite" ou "Regime Normal".
4. Complete o que estiver vazio. O quadro do topo avisa "Conferir os dados da empresa: algum campo do endereço não veio da Receita."
5. Toque em **"Salvar configuração"** no rodapé. Aparece "Configuração salva".

**Se der errado:** os erros aparecem embaixo do campo: "Campo obrigatório.", "CNPJ inválido, confira os 14 dígitos.", "O código IBGE tem 7 dígitos.", "O CEP tem 8 dígitos.", "Use a sigla de 2 letras (ex.: RS).". O botão fica apagado até corrigir. "Não foi possível salvar. Verifique a conexão e tente de novo."
**Atenção:** **"Avançado: endereços da Sefaz"** guarda os endereços técnicos da Sefaz. O sistema preenche sozinho. Só mexa se o suporte da Kora pedir. Hoje só o RS está cadastrado. Estabelecimento de outro estado não emite nota e vê "Os endereços da Sefaz do seu estado ainda não estão no sistema. Fale com o suporte da Kora."

## Escolher a série, o número e o ambiente

**Para quem:** Administrador.
**Onde:** "Configuração Fiscal", seção **"Emissão"**.

1. Em **"Ambiente de emissão"**, deixe **"Homologação (teste)"**. É o padrão. Nota de homologação não tem valor fiscal.
2. Em **"Série da NFC-e"**, use a série combinada com o contador (padrão 1).
3. Toque em **"Salvar configuração"**.
4. O número da nota é automático. O sistema reserva o próximo número a cada nota, sem repetir. Não existe campo para digitar o número.

**Se der errado:** "A série é um número inteiro de 1 a 999."
**Atenção:** se a empresa já emitiu NFC-e por outro sistema na mesma série, a numeração precisa continuar de onde parou. Como não há campo para isso na tela, peça ao suporte da Kora antes da primeira nota real, ou use outra série combinada com o contador.

## Ligar a emissão fiscal

**Para quem:** Administrador.
**Onde:** "Configuração Fiscal", seção "Emissão", chave **"Emissão fiscal ativa"**.

1. Confira que o quadro do topo mostra "Tudo pronto para emitir".
2. Marque **"Emissão fiscal ativa"**.
3. Toque em **"Salvar configuração"**. O caixa deste computador passa a emitir na hora.
4. Para parar de emitir, desmarque e salve.

**Atenção:** além desta chave, o caixa só emite se o add-on de nota fiscal estiver ligado para o estabelecimento. Quem liga o add-on é a Kora. Hoje o add-on está ligado num estabelecimento e a configuração fiscal está em outro, então nada emite até a Kora acertar isso. A tela deixa ligar a chave mesmo com o certificado vencido.

## Cadastrar os impostos de cada produto

**Para quem:** Administrador (quem tem "Configurações").
**Onde:** "Gestão" → cartão **"Impostos"** → tela "Configuração Fiscal dos Itens".

1. Abra "Gestão" e toque em **"Impostos"**.
2. No topo aparecem os contadores: itens, configurados e pendentes. Produtos das categorias Produção e Insumo ficam de fora.
3. Use **"Buscar item..."**, o filtro de categoria e o filtro **"Configurados"** / **"Pendentes"** para achar o produto.
4. Toque em **"Configurar"** (ou **"Editar"**, se já tiver).
5. Na aba **"Identificação"**, preencha **"NCM *"** (obrigatório), **"CFOP"**, **"CEST"** (quando o contador mandar) e **"Origem da mercadoria"**.
6. Na aba **"ICMS"**, escolha o **"CSOSN, Simples Nacional"** ou o **"CST ICMS, Regime Normal"**, conforme o regime.
7. Na aba **"PIS / COFINS / IPI"**, escolha **"CST PIS"** e **"CST COFINS"** e as alíquotas que o contador indicar.
8. A aba **"Reforma 2026"** guarda alíquotas de IBS, CBS e IS, mas hoje esses valores não vão para a nota.
9. Toque em **"Salvar configuração"**. O item passa a mostrar "✓ Configurado".

**Se der errado:** "NCM é obrigatório.", "Alíquota de X deve ser um número entre 0% e 100%.", "Erro ao salvar configuração fiscal.", "Não deu para carregar as configurações fiscais. Confira a conexão, espere um minuto e tente de novo. Se continuar, saia do sistema e entre outra vez." → **"Tentar de novo"**. "Só gerente e administrador veem as configurações fiscais. Se o seu cargo mudou, saia do sistema e entre outra vez." → seu cargo não lê esta tela.
**Atenção:** é um produto por vez, não há cadastro em lote por categoria. Digite NCM e CFOP só com números (sem ponto), mesmo que o exemplo mostre "5.102". "Configurado" aparece mesmo se faltar CFOP ou CSOSN, então confira cada item. Os códigos CST 10 e 70 aparecem na lista, mas a nota não sai com eles. Venda com produto sem cadastro não gera nota.

## Emitir a nota numa venda

**Para quem:** Caixa, Gerente e Administrador.
**Onde:** "Frente de Caixa" (/app/pdv), ao confirmar o pagamento.

1. Feche a comanda e lance o pagamento normalmente.
2. Ao confirmar, abre a janela **"CPF na nota fiscal"**.
3. Para nota com CPF ou CNPJ, digite em **"CPF / CNPJ do cliente"** e toque em **"Emitir com CPF"** (ou "Emitir com CNPJ"). Se o cliente está vinculado à venda e tem documento, o campo já vem preenchido.
4. Para nota sem documento, deixe em branco e toque em **"Emitir sem CPF"**. Para voltar ao pagamento, toque em **"Voltar"**.
5. A venda é gravada na hora. Abre a janela **"Nota Fiscal do Consumidor"** com "Emitindo NFC-e…". Pode continuar atendendo.
6. Quando a nota sai, aparece o cupom com o QR Code. Toque em **"Imprimir"** ou em **"Fechar"**.

**Se der errado:** a venda nunca é desfeita, só a nota não sai. Mensagens:
- "A SEFAZ não aceitou esta nota." com "Motivo informado pela SEFAZ: ..." → anote o motivo e mostre ao contador.
- "A nota ainda não foi emitida." e "...a nota entrou na fila: o sistema tenta emitir sozinho assim que a conexão voltar." → siga atendendo.
- "A emissão fiscal ainda não está configurada." → falta certificado ou CSC. Avise o Administrador.
- "Venda sem valor a pagar não gera nota fiscal." → cortesia, nenhuma nota.
- "Esta venda não gerou nota fiscal."
**Atenção:** a janela "CPF na nota fiscal" aparece sempre que o add-on de nota está ligado, mesmo com a emissão desligada. Com a emissão desligada ou com o certificado vencido, a venda sai sem nota e sem aviso nenhum. Produto sem imposto cadastrado também cai na fila como se fosse falta de internet. Hoje o usuário Caixa não consegue ler o cadastro de impostos, então a nota só sairia em venda fechada por Gerente ou Administrador (correção em andamento). As mensagens mandam "emitir de novo em Gestão › Notas emitidas", mas essa tela ainda não tem botão para emitir de novo. No celular a nota vai em segundo plano, sem CPF e sem cupom na tela.

## Consultar as notas emitidas

**Para quem:** Gerente e Administrador (permissão "Relatórios").
**Onde:** "Gestão" → **"Notas Emitidas"** (/app/notas-fiscais), tela "Notas fiscais emitidas".

1. Abra o cartão **"Notas Emitidas"**.
2. Filtre pela situação: **"Todas"**, **"Autorizadas"**, **"Pendentes"**, **"Rejeitadas"**, **"Canceladas"**.
3. Para achar uma nota, digite em **"Buscar pela chave de acesso"** e aperte Enter.
4. Use **"De"** e **"Até"** para escolher as datas.
5. Cada linha mostra número e série, data e hora, valor e a situação. Nota de teste mostra "· homologação".
6. No fim da lista, toque em **"Carregar mais"** para ver as mais antigas.

**Se der errado:** "Não foi possível carregar as notas." → **"Tentar de novo"**. Lista vazia mostra "Nenhuma nota fiscal por aqui ainda."
**Atenção:** a busca é só pela chave de acesso (44 números), não pelo número da nota nem pela comanda. O cartão "Notas Emitidas" fica dentro de "Gestão", que por padrão só o Administrador vê no menu. O Gerente entra pelo endereço /app/notas-fiscais, ou o Administrador libera "Configurações" para ele. Nota recusada não mostra o motivo na lista.

## Reimprimir o cupom fiscal

**Para quem:** Gerente e Administrador.
**Onde:** "Notas Emitidas", botão na linha da nota.

1. Ache a nota na lista.
2. Toque em **"Reimprimir cupom"**. Mostra "Abrindo…" enquanto busca os itens da venda.
3. Abre o cupom. Toque em **"Imprimir"**.

**Atenção:** só nota "Autorizada" reimprime. Nas outras aparece o motivo, por exemplo "NFC-e na fila de contingência, aguardando autorização da SEFAZ." ou "NFC-e rejeitada pela SEFAZ, não há cupom válido para reimprimir.". A segunda via ainda pode sair diferente da nota original (sem CPF, sem troco, sem taxa de serviço no total).

## Reenviar notas pendentes

**Para quem:** Caixa, Gerente e Administrador.
**Onde:** "Notas Emitidas", aviso no topo da lista.

1. Quando há nota esperando a Sefaz, aparece "X notas esperando a SEFAZ. O sistema tenta de novo sozinho a cada 10 minutos."
2. Para não esperar, toque em **"Reenviar agora"**. O botão mostra "Reenviando…".
3. No fim aparece o resultado, por exemplo "2 notas autorizadas, 1 nota ainda pendente.".
4. Se aparecer "X notas ainda não foram emitidas.", são vendas que nem chegaram ao servidor (caixa sem internet). Elas saem sozinhas quando a conexão volta e não aparecem na lista.

**Se der errado:** "Não foi possível reenviar agora. Tente de novo em alguns minutos." "As notas continuam pendentes porque o certificado digital não está configurado."
**Atenção:** o reenvio automático só roda num computador aberto, logado como Caixa, Gerente ou Administrador. Com todos os caixas fechados à noite, nada é reenviado. A nota de contingência tem prazo para chegar à Sefaz, então abra o sistema no dia seguinte.

## Cancelar uma NFC-e

**Para quem:** Gerente e Administrador.
**Onde:** "Notas Emitidas", botão na linha da nota.

1. Ache a nota. O botão **"Cancelar NFC-e"** só aparece em nota "Autorizada" dentro do prazo.
2. Toque em **"Cancelar NFC-e"**.
3. Escreva o motivo no campo (mínimo de 15 letras), por exemplo "Cliente desistiu da compra.".
4. Toque em **"Confirmar cancelamento"**. Para desistir, toque em **"Voltar"**.
5. Deu certo quando aparece "NFC-e cancelada." e a linha muda para "Cancelada".

**Se der errado:**
- "Fora do prazo de cancelamento da NFC-e." → fale com o contador sobre o que fazer.
- "Cancelamento indisponível: falta o certificado configurado."
- "A SEFAZ não registrou o cancelamento." ou o motivo da Sefaz → a nota continua valendo.
- "Apenas gerente ou administrador podem cancelar uma NFC-e."
**Atenção:** cancelar a venda no caixa NÃO cancela a nota. O aviso do caixa manda cancelar a nota aqui. O prazo do sistema é de 30 minutos contados da emissão, e ainda falta o contador confirmar esse prazo para o RS.

## Inutilizar uma faixa de numeração

**Para quem:** só o Administrador.
**Onde:** "Configuração Fiscal", no fim da tela, quadro **"Inutilizar faixa de numeração"**.

1. Use só quando números pularam e **nunca viraram nota**. É definitivo.
2. Confira a **"Série"** (vem a mesma da configuração).
3. Digite o **"Número inicial"** e o **"Número final"** da faixa pulada.
4. Escreva a **"Justificativa"** (mínimo de 15 letras).
5. Toque em **"Inutilizar faixa"**. O sistema pergunta de novo. Toque em **"Confirmar inutilização"** ou **"Voltar"**.
6. Deu certo quando aparece "inutilizada na SEFAZ." Para outra, toque em **"Inutilizar outra faixa"**.

**Se der errado:**
- "A numeração final deve ser ≥ a inicial.", "Informe o número inicial.", "A justificativa precisa de ao menos 15 caracteres."
- "Só dá para inutilizar números já pulados, abaixo de (próximo número)."
- "Inutilize no máximo 1000 números de cada vez."
- "Apenas administradores podem inutilizar numeração fiscal."
- "Inutilização indisponível: falta o certificado configurado."
**Atenção:** a tela não mostra quais números estão pulados. Confira com o contador antes. Hoje o sistema não impede inutilizar uma faixa que tenha nota de verdade dentro. A mensagem de sucesso mostra "Faixa ?–?" em vez dos números. Não há lista das faixas já inutilizadas na tela.

## Entender a contingência (Sefaz fora do ar ou caixa sem internet)

**Para quem:** todos que fecham venda, e o Administrador.
**Onde:** janela do cupom no caixa, "Notas Emitidas" e "Configuração Fiscal".

1. **Sefaz fora do ar:** o sistema entra sozinho em contingência. O cupom sai na hora com o aviso "Emitida em contingência, cupom válido. Será transmitida à SEFAZ automaticamente quando o serviço voltar." e a nota fica "Pendente".
2. Na "Configuração Fiscal" aparece o aviso **"SEFAZ em contingência desde HH:MM."**. Não há botão para ligar ou desligar. Quem decide é o sistema.
3. A nota pendente é reenviada a cada 10 minutos ou pelo botão "Reenviar agora".
4. **Caixa sem internet:** a venda é gravada e o pedido de nota fica guardado no próprio computador. Quando a internet volta, o sistema emite sozinho. Até lá aparece em "Notas Emitidas" como "X notas ainda não foram emitidas.".
5. Não limpe os dados do navegador do caixa com notas na fila, senão o pedido de nota se perde.

**Atenção:** a contingência nunca foi testada. Do jeito que está hoje, uma única demora da Sefaz pode deixar o estabelecimento preso em contingência para sempre, e a nota de contingência sai sem dados que a Sefaz exige, sendo recusada depois. Até a correção, se aparecer o aviso de contingência, avise a Kora.

## Passar de homologação para produção

**Para quem:** Administrador, com o contador.
**Onde:** "Configuração Fiscal".

1. Só faça depois que a Kora confirmar que as notas de teste em homologação foram autorizadas, incluindo cancelamento, inutilização e contingência.
2. Gere o CSC de **produção** no portal da Receita Estadual.
3. Em **"Ambiente de emissão"**, escolha **"Produção"**. Abre "Mudar para Produção?". Toque em **"Sim, usar Produção"** (ou **"Continuar em Homologação"**). Os endereços da Sefaz trocam sozinhos.
4. Troque o **"ID do CSC"** pelo de produção.
5. Confira a **"Série da NFC-e"** com o contador.
6. Toque em **"Salvar configuração"**.
7. No quadro "Certificado digital", digite a senha do CSC de produção em "Digite para trocar a senha do CSC" e toque em **"Salvar"**.
8. Faça uma venda real de baixo valor, confira a nota na consulta pública da Sefaz e mande ao contador.

**Atenção:** a janela de Produção não lembra de trocar o CSC nem a série. Se trocar só o ambiente, a nota sai com o CSC de teste e é recusada.

## Perguntas comuns

- **A nota fiscal já funciona?** Não. Nenhuma nota foi emitida até hoje, nem de teste. Faltam certificado válido, CSC, Inscrição Estadual, impostos dos produtos e correções no sistema.
- **Fechei a venda e não abriu cupom nenhum. Por quê?** A emissão está desligada, o add-on de nota não está ligado, ou o certificado venceu. Nos três casos a venda sai sem nota e sem aviso. Peça ao Administrador para olhar "Configuração Fiscal".
- **Apareceu "A SEFAZ não aceitou esta nota". A venda foi perdida?** Não. A venda está gravada. Anote o motivo e mostre ao Administrador ou ao contador.
- **Quem pode enviar o certificado?** Só o usuário com papel Administrador.
- **Onde consigo o certificado A1?** Numa certificadora (ICP-Brasil). É pago pelo estabelecimento e vale um ano. Precisa ser e-CNPJ, em arquivo (A1).
- **O que é o CSC?** Um código que a Receita Estadual dá para o QR Code da nota. Tem um ID curto e uma senha longa. O ID vai em "ID do CSC" e a senha no quadro "Certificado digital".
- **Posso escolher o número da próxima nota?** Não pela tela. O número é automático. Se a empresa já emitia por outro sistema, fale com a Kora antes.
- **Dá para cancelar uma nota depois de uma hora?** Pelo sistema, não. O limite é 30 minutos. Depois disso, fale com o contador.
- **Cancelei a venda no caixa. A nota cancelou junto?** Não. Cancele a nota em "Gestão" → "Notas Emitidas" dentro do prazo.
- **O que é inutilizar?** É avisar a Sefaz que uma faixa de números pulou e nunca virou nota. Só o Administrador faz, e não tem volta.
- **A internet caiu. Continuo vendendo?** Sim. A venda é gravada e a nota sai sozinha quando a conexão volta, com a hora do envio.
- **O que quer dizer "homologação"?** É o ambiente de teste da Sefaz. A nota não tem valor fiscal. O sistema começa sempre nele.
- **Por que o celular não pergunta CPF?** A venda pelo celular não tem a etapa "CPF na nota" nem mostra o cupom. Para nota com CPF, feche a venda no computador.
- **Meu estabelecimento não é do RS. Funciona?** Ainda não. Só os endereços da Sefaz do RS estão no sistema.
- **O que levo ao contador?** A lista do tutorial "Pedir ao contador o que a nota precisa": IE, regime, série e último número, tabela de impostos por grupo de produto e os prazos de cancelar e inutilizar.
