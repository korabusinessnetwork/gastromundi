# Configurações e equipe

Aqui o dono deixa o sistema com a cara e o jeito do estabelecimento: como é o atendimento, taxa de serviço, formas de pagamento, nome e logo, mesas, horário do delivery, assinatura e, principalmente, a equipe: quem entra no sistema, com qual login e o que cada um pode fazer. A área "Gestão" junta fichas técnicas, fornecedores e compras.

**Quem usa:** o Administrador (dono). O Gerente só entra se o Administrador liberar para o cargo dele a permissão "Configurações". Caixa e Garçom não entram.
**Onde fica:** no computador, menu lateral, parte de baixo: "Configurações" (/app/configuracoes) e "Gestão" (/app/admin). No celular (Palm): aba "Mais", botão "Configurações".
**Computador ou celular:** tudo no computador. No celular só uma parte: Geral (taxa de serviço e alerta de validade), Meios de pagamento, Unidades de medida, Mesas, Delivery e Radar de oportunidades. Usuários, Impressão e Importar e exportar aparecem no celular com a etiqueta "Melhor no computador". Identidade, Minha assinatura e Gestão só existem no computador.

## Abrir as Configurações e achar a aba certa

**Para quem:** Administrador. Gerente, se tiver a permissão "Configurações".
**Onde:** menu lateral → "Configurações".

1. No menu lateral, clique em **"Configurações"**.
2. No alto aparecem as abas. O Administrador vê todas: **"Geral"**, **"Identidade"**, **"Usuários"**, **"Meios de Pagamento"**, **"Unidades de Medida"**, **"Mesas"**, **"Delivery"**, **"Radar de Oportunidades"**, **"Impressão"**, **"Importar / Exportar"** e **"Minha assinatura"**.
3. O Gerente (com a permissão liberada) vê: Geral, Usuários, Meios de Pagamento, Unidades de Medida, Mesas, Delivery, Radar de Oportunidades e Minha assinatura. Não vê Identidade, Impressão nem Importar / Exportar.
4. No celular: toque em **"Mais"** na barra de baixo, depois em **"Configurações"**. Aparece uma lista. Toque na seção para abrir e na seta do topo para voltar.

**Se der errado:** se o item "Configurações" não aparece no menu, seu cargo não tem a permissão "Configurações". Peça ao Administrador. Se você digitar o endereço direto sem ter a permissão, o sistema leva você para outra tela que você pode usar.
**Atenção:** por padrão, o cargo Gerente NÃO tem a permissão "Configurações". Mesmo as abas marcadas "para gerente" só aparecem depois que o Administrador liga essa permissão para o cargo Gerente (veja "Mudar o que cada cargo pode fazer").

## Escolher como é o atendimento (salão ou balcão)

**Para quem:** Administrador (e Gerente com a permissão "Configurações").
**Onde:** Configurações → aba "Geral" → quadro "Como é o atendimento". Só no computador.

1. Abra a aba **"Geral"**.
2. No quadro **"Como é o atendimento"**, clique em uma das opções:
   - **"Salão, com mesa"**: o sistema pede a mesa ao abrir a comanda. O botão em destaque na Frente de Caixa é "Lançar pedido", que manda para a cozinha.
   - **"Balcão, sem mesa"**: a mesa é opcional. O botão em destaque é "Finalizar comanda", que cobra na hora.
3. Pronto. Salva sozinho, sem botão de salvar.

**Se der errado:** quando grava, aparece "Salvo". Se aparecer "Não deu para salvar agora. Confira a internet e toque de novo.", nada mudou: confira a internet e clique de novo.
**Atenção:** no estabelecimento novo, a opção marcada é só o padrão e aparece "Toque para confirmar" nela. Clique na opção certa, mesmo que já esteja marcada, para gravar a escolha. O mesmo vale pelo quadro "Primeiros passos", no passo "Dizer como é o atendimento".

## Ligar a taxa de serviço e mudar o percentual

**Para quem:** Administrador (e Gerente com a permissão "Configurações").
**Onde:** Configurações → aba "Geral" → quadro "Taxa de serviço". No celular: Configurações → "Geral".

1. Abra a aba **"Geral"**.
2. No quadro **"Taxa de serviço"**, clique na chave da direita para ligar. A chave fica colorida.
3. Com a taxa ligada, aparece o campo do percentual com **"%"** ao lado. Digite o valor (de 0,5 em 0,5, até 30).
4. Clique em **"Salvar"**. O texto passa a dizer "Cobra automaticamente X% de taxa de serviço no fechamento".
5. Para desligar, clique na chave de novo.

**Se der errado:** o botão "Salvar" fica apagado se o número for zero, negativo, maior que 30 ou igual ao que já está salvo.
**Atenção:** no celular dá para ligar e desligar a taxa, mas o percentual só se muda no computador. No fechamento da comanda o caixa ainda pode tirar a taxa daquela conta.

## Ajustar o alerta de validade

**Para quem:** Administrador (e Gerente com a permissão "Configurações").
**Onde:** Configurações → "Geral" → quadro "Alerta de Validade". No celular: Configurações → "Geral" → "Alerta de validade".

1. No quadro **"Alerta de Validade"**, digite quantos dias antes do vencimento o PDV deve avisar (de 1 a 365).
2. Clique em **"Salvar"**.

**Se der errado:** o "Salvar" fica apagado se o número estiver fora de 1 a 365 ou igual ao atual.

## Definir o limite de retirada sem autorização

**Para quem:** Administrador (e Gerente com a permissão "Configurações").
**Onde:** Configurações → "Geral" → quadro "Retirada sem autorização". Só no computador.

1. No quadro **"Retirada sem autorização"**, digite o valor em R$. O padrão é R$ 200.
2. Clique em **"Salvar"**.
3. A partir daí, tirar do caixa um valor acima desse limite pede a senha de um gerente ou administrador.

**Se der errado:** o "Salvar" fica apagado se o valor for zero, vazio ou igual ao atual.

## Escolher quem pode usar o Jarvas

**Para quem:** Administrador (e Gerente com a permissão "Configurações").
**Onde:** Configurações → aba "Geral" → quadro "Quem pode usar o Jarvas". Só no computador, e só no plano com o Jarvas (Completo ou Avançado).

1. Abra a aba **"Geral"**.
2. No quadro **"Quem pode usar o Jarvas"**, clique em uma das opções:
   - **"Toda a equipe"**: Administrador, Gerente, Caixa e Garçom perguntam ao Jarvas. É o padrão de quem nunca mexeu. Os avisos continuam só para a gerência.
   - **"Só a gerência (administrador e gerente)"**: Caixa e Garçom não veem o Jarvas.
3. Pronto. Salva sozinho, sem botão de salvar. A opção marcada é a que vale.
4. Para tirar o Jarvas de uma pessoa só, deixe "Toda a equipe" e desligue "Jarvas, o assistente" no cadastro dela (veja "Escolher o cargo e dar uma exceção de acesso a um funcionário").

**Se der errado:** "Não deu para salvar a escolha agora. Tente de novo." → o banco recusou (sem internet ou sem permissão). A opção volta para a anterior. Se as opções aparecem apagadas com "Só o administrador ou o gerente muda esta escolha.", seu cargo não pode mudar.
**Atenção:** quem já está com o sistema aberto passa a ver a mudança ao sair e entrar de novo (ou recarregar a página). Mesmo antes disso, a pergunta de quem ficou de fora é recusada com "O Jarvas está liberado só para a gerência neste estabelecimento. O administrador muda isso em Configurações." As perguntas livres do dia são do estabelecimento todo: com a equipe toda usando, elas acabam mais rápido.

## Trocar o nome e o logo do estabelecimento

**Para quem:** só Administrador.
**Onde:** Configurações → aba "Identidade". Só no computador.

1. Abra a aba **"Identidade"**. No topo aparece a prévia: "Assim sua marca aparece no sistema."
2. Em **"Nome do estabelecimento"**, digite o nome que deve aparecer (até 40 caracteres). Se deixar em branco, aparece o nome cadastrado.
3. Em **"Logo"**, clique em **"Enviar logo"** (ou **"Trocar logo"**, se já tiver um) e escolha a imagem. PNG com fundo transparente fica melhor. O sistema ajusta o tamanho sozinho.
4. Confira a prévia.
5. Clique em **"Salvar identidade"**. Aparece "Identidade salva.".
6. Para tirar o logo: clique em **"Remover"**, depois em **"Remover logo"** e depois em "Salvar identidade". Sem logo, aparece o nome escrito.

O nome e o logo aparecem no menu do sistema, na tela de entrada dos funcionários e no cardápio que o cliente vê.

**Se der errado:**
- "Envie um arquivo de imagem (PNG, JPG ou WEBP)." → o arquivo não é imagem.
- "Imagem muito grande (máximo 8 MB)." → use uma imagem menor.
- "Não foi possível ler essa imagem. Tente um arquivo PNG ou JPG." → arquivo com defeito.
- "O nome precisa ter no máximo 40 caracteres." → encurte o nome.
- O botão "Salvar identidade" fica apagado com o aviso "Nada mudou ainda." quando não há mudança.
**Atenção:** as cores e o layout do sistema não são trocados por aqui. Quem muda é a equipe Kora, pelo painel da plataforma. Enviar o logo não basta, é preciso clicar em "Salvar identidade".

## Conferir os dados da empresa (CNPJ, razão social, endereço)

**Para quem:** Administrador (e Gerente com a permissão "Configurações").
**Onde:** menu lateral "Gestão" → cartão "Configuração Fiscal" (/app/fiscal).

1. Os dados da empresa não ficam na tela de Configurações. Eles ficam na **"Configuração Fiscal"**.
2. Abra **"Gestão"** no menu lateral e clique no cartão **"Configuração Fiscal"**.
3. Lá ficam CNPJ, razão social, endereço, inscrição estadual, série e o certificado digital. O passo a passo está no tutorial da área Fiscal.

**Atenção:** a nota fiscal (NFC-e) ainda nunca foi emitida em produção. O endereço e a mensagem que saem no cupom impresso são configurados no programa Kora Printer (veja a área de Impressão).

## Criar um funcionário com login e senha

**Para quem:** só Administrador. O Gerente vê o botão, mas o sistema recusa.
**Onde:** Configurações → aba "Usuários". Só no computador (no celular aparece "Melhor no computador").

1. Abra a aba **"Usuários"**.
2. Desça até a lista e clique em **"+ Novo Usuário"**.
3. Preencha **"Nome completo *"** (ex.: João Silva).
4. Preencha **"Usuário (login) *"**: só letras minúsculas, números e _ , sem espaço (ex.: joao). É o que a pessoa digita na tela de entrada.
5. Em **"Cargo *"**, escolha **"Administrador"**, **"Gerente"**, **"Caixa"** ou **"Garçom"**.
6. Em **"Acesso deste funcionário"**, deixe como está para seguir o cargo. Só mexa se precisar de exceção (veja o tutorial do cargo).
7. Em **"Senha inicial *"**, digite a **"Senha"** e repita em **"Confirmar Senha"**. Mínimo de 8 caracteres. O olho mostra ou esconde o que você digitou. A barra mostra a força da senha.
8. Clique em **"Criar Usuário"**.
9. Passe o login e a senha para o funcionário. Ele entra na tela de acesso do estabelecimento, nos campos **"Usuário"** e **"Senha"**, e clica em **"Entrar"**.

**Se der errado:**
- "Informe o nome." / "Informe o usuário." / "Informe uma senha inicial." → falta preencher.
- "Usuário: apenas letras, números e _" → tire espaço, acento ou símbolo.
- "Esse nome de usuário já está em uso." ou "Esse nome de usuário já está em uso (pode ser um usuário desativado)." → escolha outro login.
- "As senhas não coincidem." → digite igual nos dois campos.
- "Use pelo menos 8 caracteres." → senha curta.
- "Sem permissão para realizar esta ação." → quem está criando não é Administrador.
- "Usuário criado, mas falha no Auth: ..." → o cadastro foi feito, mas o login não. A pessoa não vai conseguir entrar. Exclua esse usuário e crie de novo.
**Atenção:** os caracteres < > " ' ` e espaços nas pontas não entram na senha. A barra avisa quando isso acontece. Não existe PIN no sistema: cada pessoa entra com usuário e senha. Quando uma tela pede "senha de gerente", é o usuário e a senha de um Gerente ou Administrador.

## Escolher o cargo e dar uma exceção de acesso a um funcionário

**Para quem:** só Administrador.
**Onde:** Configurações → "Usuários" → botão "Editar" na linha da pessoa.

1. Na lista, clique em **"Editar"** na linha do funcionário.
2. Para trocar o cargo, clique em outro botão em **"Cargo *"**.
3. Em **"Acesso deste funcionário"** aparece cada permissão com ✓ (tem) ou sem marca (não tem). O texto diz "Segue o cargo ..." quando não há exceção.
4. Clique numa permissão para dar ou tirar só para essa pessoa. O texto muda para "Personalizado, difere do cargo em algumas permissões."
5. Para desfazer as exceções, clique em **"Seguir o cargo"**.
6. Clique em **"Salvar Alterações"**.

O que cada cargo faz por padrão (texto do "Guia de Cargos e Permissões"):
- **Administrador**: acesso total.
- **Gerente**: gerencia produtos, vê relatórios completos, financeiro, estoque e opera o caixa. Não entra em Configurações, a não ser que o Administrador libere.
- **Caixa**: Frente de Caixa, Palm, transferir comandas, cozinha e clientes.
- **Garçom**: Palm pelo celular e cozinha.

**Se der errado:** "Não foi possível salvar: só um administrador pode editar usuários." → só o Administrador salva. O Gerente vê os botões apagados e não consegue mudar. A conferência é feita no cadastro: quem perdeu o cargo de Administrador, ou foi desligado, não salva mesmo que a tela ainda esteja aberta com o acesso antigo.
**Atenção:** para Caixa e Garçom, "Jarvas, o assistente" já vem ligado quando a aba "Geral" está em "Toda a equipe". Desligue aqui para tirar o Jarvas só dessa pessoa. Com "Só a gerência (administrador e gerente)", a permissão fica apagada no cadastro deles, porque não tem efeito. Dá para mudar o "Usuário (login)" no Editar, mas a pessoa continua entrando com o login antigo, porque a conta de acesso não muda junto. Se precisar trocar o login, exclua e crie de novo. Para mudar o seu próprio cargo, veja o tutorial seguinte.

## Mudar o seu próprio cargo de Administrador

**Para quem:** só Administrador.
**Onde:** Configurações → "Usuários" → "Editar" na linha marcada "você".

1. Antes de tudo, confira se existe outro Administrador ativo, que consiga entrar no sistema. Se não existe, crie ou edite alguém e dê o cargo "Administrador".
2. Clique em **"Editar"** na sua linha (a que tem "você").
3. Em **"Cargo *"**, clique no cargo novo.
4. Clique em **"Salvar Alterações"**.
5. Aparece **"Mudar o seu cargo?"**: "O seu cargo passa de Administrador para [cargo]. Só outro administrador pode devolver."
6. Clique em **"Sim, mudar meu cargo"**. Para desistir, **"Cancelar"**.

**Se der errado:**
- "Você é o único administrador. Torne outra pessoa administradora antes de mudar o seu cargo." → os outros cargos ficam travados. Faça o passo 1 primeiro.
- "Nenhum outro administrador consegue entrar no sistema ainda. Se você acabou de cadastrar um, recarregue a tela. Se não, exclua esse cadastro e faça de novo."
**Atenção:** depois de mudar, você não volta a ser Administrador sozinho: só outro Administrador devolve o cargo. Ninguém exclui a si mesmo: a sua linha não tem o botão "Excluir".

## Mudar o que cada cargo pode fazer

**Para quem:** só Administrador. Gerente vê a tabela, mas não muda.
**Onde:** Configurações → "Usuários" → quadro "Permissões por cargo".

1. Na aba **"Usuários"**, veja o quadro **"Permissões por cargo"**. Cada linha é uma permissão, cada coluna um cargo: Garçom, Caixa, Gerente, Administrador.
2. Clique na caixinha para dar ou tirar a permissão daquele cargo. Grava na hora, para todos os funcionários do cargo.
3. As permissões são: "Frente de Caixa (PDV)", "Palm, tirar pedidos", "Transferir comandas", "Cadastro de produtos", "Estoque", "Cozinha (KDS)", "Clientes", "Relatórios", "Financeiro", "Configurações" e "Jarvas, o assistente".
4. A coluna Administrador é travada: ele sempre tem tudo.

**Se der errado:** se aparecer uma mensagem vermelha acima da tabela, a mudança não foi gravada. A mais comum: "Não foi possível salvar: só um administrador pode editar usuários." Ela aparece também para quem deixou de ser Administrador (ou foi desligado) e ainda está com a tela aberta.
**Atenção:** exceções feitas na pessoa (tutorial anterior) valem por cima do cargo. "Jarvas, o assistente" mostra o Jarvas (perguntas prontas e perguntas ao assistente, e para Gerente e Administrador também os avisos), num plano com o Jarvas (Completo ou Avançado). Nas colunas Caixa e Garçom, a linha do Jarvas fica travada: para esses cargos vale a escolha "Quem pode usar o Jarvas", na aba "Geral". Para cadastrar o cardápio pelo PDF com o Jarvas, a pessoa precisa ser Gerente ou Administrador e ter também "Cadastro de produtos". Desligada, o Jarvas some para a pessoa.

## Trocar a senha de um funcionário

**Para quem:** só Administrador.
**Onde:** Configurações → "Usuários" → "Editar".

1. Clique em **"Editar"** na linha da pessoa.
2. Em **"Redefinir senha (deixe em branco para manter)"**, digite a nova **"Senha"** e repita em **"Confirmar Senha"** (mínimo 8 caracteres).
3. Clique em **"Salvar Alterações"**.
4. Avise a pessoa da nova senha.

**Se der errado:**
- "As senhas não coincidem." / "Use pelo menos 8 caracteres." → corrija.
- "Falha ao atualizar senha no Auth: ..." → a senha não foi trocada. Tente de novo. Se for Gerente tentando, a resposta é "Acesso restrito a administradores.".
**Atenção:** não existe "esqueci a senha" na tela de entrada e o funcionário não troca a própria senha sozinho. Quem troca é o Administrador, por aqui. O próprio Administrador troca a dele clicando em "Editar" na linha marcada "você".

## Tirar um funcionário do sistema

**Para quem:** só Administrador.
**Onde:** Configurações → "Usuários" → botão "Excluir" na linha da pessoa.

1. Clique em **"Excluir"** na linha do funcionário. A sua própria linha não tem esse botão.
2. Aparece "Excluir usuário?" com o nome e o login.
3. Clique em **"Sim, excluir"**. Ou **"Cancelar"** para desistir.
4. A pessoa sai da lista e não consegue mais entrar.

**Se der errado:**
- "Não foi possível excluir: ..." → nada foi apagado. Tente de novo.
- "O acesso de [nome] ao sistema foi removido, mas o cadastro ficou na lista (...). Tente excluir de novo." → a pessoa já não entra, falta só tirar da lista: clique em Excluir de novo.
- "Não foi possível concluir a exclusão: ... Confira a lista antes de tentar de novo."
**Atenção:** não existe "desativar" com volta. Excluir apaga e não dá para desfazer. Se a pessoa voltar a trabalhar, crie de novo. As vendas antigas que ela fez continuam no histórico.

## Ativar e desativar formas de pagamento

**Para quem:** só Administrador muda. Gerente vê.
**Onde:** Configurações → aba "Meios de Pagamento". No celular: Configurações → "Meios de pagamento".

1. Abra **"Meios de Pagamento"**. Aparecem Dinheiro, Crédito, Débito, Pix e as formas criadas por você.
2. Clique no cartão da forma (ou no botão **"Ativar"** / **"Desativar"** embaixo dele). O cartão mostra "Ativo" ou "Desativado".
3. Clique em **"Salvar Configurações"** no fim da tela. Aparece "✓ Configurações salvas".

**Se der errado:** se todas ficarem desligadas, aparece "É necessário pelo menos um meio de pagamento ativo." e o botão de salvar fica apagado.
**Atenção:** ligar e desligar só vale depois de "Salvar Configurações". Dinheiro, Crédito, Débito e Pix não podem ser renomeados nem excluídos, só desativados. Enquanto a chave Pix está sendo editada, o botão "Salvar Configurações" some: o único botão de salvar da tela é o da chave.

## Cadastrar a chave Pix do estabelecimento

**Para quem:** só Administrador cadastra. Caixa e Gerente que abrem a tela só veem a chave.
**Onde:** Configurações → aba "Meios de Pagamento" → quadro **"Pix com QR Code"**. No celular: Configurações → "Meios de pagamento".

1. No quadro **"Pix com QR Code"**, clique em **"Cadastrar chave Pix"**.
2. Em **"Que tipo de chave é?"**, escolha: **"Chave aleatória"**, **"CNPJ"**, **"CPF"**, **"Celular"** ou **"E-mail"**. Prefira a chave aleatória ou o CNPJ da empresa: a chave fica visível para quem paga.
3. Em **"Chave Pix, [tipo]"**, cole a chave. Ela fica no aplicativo do seu banco, na área Pix, em "Minhas chaves".
4. Em **"Nome de quem recebe"**, digite o nome (até 25 letras, sem acento).
5. Em **"Cidade"**, digite a cidade (até 15 letras, pode abreviar).
6. Com tudo certo, aparece o **"QR Code de teste"** de R$ 0,01 (o valor muda em "Valor do teste, em reais").
7. Leia o QR Code de teste com o aplicativo do seu banco, ou clique em "Copiar código" e cole no Pix copia e cola. Confira se o nome que o banco mostra é o do estabelecimento. Não precisa pagar o teste.
8. Clique em **"Salvar chave Pix"**. Aparece "Chave Pix salva.". O Enter do teclado não salva, de propósito.

**Se der errado:**
- "Este CPF não está certo, confira os números.", "Este CNPJ não está certo, confira os números.", "Digite o celular com DDD, como (11) 91234-5678.", "Este e-mail não está certo, confira.", "Copie a chave aleatória inteira do aplicativo do banco, com os tracinhos."
- "Ainda não aceitamos CNPJ com letras aqui, use a chave aleatória."
- "Não deu para confirmar se a mudança entrou. Confira a internet e tente de novo." → a tela lê a chave de novo antes de dizer qual vale. Confira o resumo.
- "Não deu para mudar a chave Pix. Nada foi alterado, tente de novo."
- "Outra aba deste navegador entrou em outro estabelecimento. Nada foi alterado, saia e entre de novo para mudar a chave Pix."
- "O cadastro da chave Pix ainda não está disponível. Tente de novo mais tarde." → a atualização do banco ainda não chegou ao seu estabelecimento.
**Atenção:** o dinheiro cai direto na conta dona da chave, sem taxa e sem empresa no meio. O sistema não confirma o pagamento: quem cobra confere no aplicativo do banco. A chave vale na próxima cobrança de todos os aparelhos. Se o Pix estiver marcado em "Maquininha (TEF)", o caixa não mostra o QR Code; a tela avisa para desmarcar o Pix ali. O cardápio online (delivery) não usa esta chave.

## Testar, trocar ou remover a chave Pix

**Para quem:** testar: quem vê a chave. Trocar e remover: só Administrador.
**Onde:** Configurações → "Meios de Pagamento" → quadro "Pix com QR Code".

1. Com a chave cadastrada, o quadro mostra o tipo e a chave, **"Quem recebe"** e **"Cidade"**.
2. Para testar, clique em **"Testar QR Code"**, leia com o banco e confira o nome. Para fechar, **"Fechar o teste"**.
3. Para trocar, clique em **"Trocar chave"**, preencha como no cadastro, confira o QR Code de teste e clique em **"Salvar chave Pix"**. Para desistir, **"Cancelar"**.
4. Para remover, clique em **"Remover"**. Aparece "Remover a chave? O caixa volta a cobrar em Pix sem o QR Code.". Clique em **"Sim, remover"**. Aparece "Chave Pix removida.".

**Se der errado:** "Não deu para ler a chave Pix. Confira a internet e tente de novo." → clique em **"Tentar de novo"**. "Seu acesso mudou. Saia e entre de novo para ver a chave Pix." → seu cargo mudou: saia e entre.
**Atenção:** quem não é Administrador lê "Só o administrador cadastra ou troca a chave Pix.". O Garçom lê "Só o caixa, o gerente e o administrador veem a chave Pix, e só o administrador cadastra ou troca.".

## Ver quem mexeu na chave Pix

**Para quem:** só Administrador.
**Onde:** Configurações → "Meios de Pagamento" → quadro "Pix com QR Code", lista **"Quem mexeu na chave"**.

1. Abaixo do resumo da chave aparece **"Quem mexeu na chave"**, da mudança mais nova para a mais antiga.
2. Cada linha diz a data, a hora e o que foi feito. Exemplos: "[nome] cadastrou a chave ...", "[nome] trocou a chave ... por ...", "[nome] removeu a chave ...", "[nome] mudou o nome ou a cidade de quem recebe, com a mesma chave".
3. Se há mudanças antigas fora da tela, aparece "Estas são as últimas N mudanças, há outras mais antigas.". Clique em **"Ver mudanças mais antigas"**.

**Se der errado:** "Não deu para ler quem mexeu na chave. Confira a internet e tente de novo." → clique em **"Tentar de novo"**.
**Atenção:** o nome mostrado é o de hoje da conta que fez a mudança. Se o nome era outro na hora, aparece "Na hora da mudança, o cadastro desta conta dizia ...". Se a conta foi excluída, aparece "Esta conta foi excluída. O nome é o que estava no cadastro na hora da mudança.". Se você vir uma troca que não reconhece, confira a chave na hora: quem troca a chave desvia o dinheiro.

## Criar, renomear e excluir uma forma de pagamento própria

**Para quem:** só Administrador.
**Onde:** Configurações → "Meios de Pagamento".

1. Clique em **"Adicionar"** no topo do quadro.
2. Digite o nome (ex.: Vale-refeição) e clique em **"Confirmar"**. Ela já entra ativa e salva.
3. Para renomear: no cartão dela, clique em **"Editar"**, troque o nome e clique em **"Salvar"**. As vendas antigas passam a mostrar o nome novo no relatório.
4. Para excluir: clique em **"Excluir"** e depois em **"Sim, excluir"**. Ela some do caixa, as vendas antigas continuam no relatório.

**Se der errado:**
- "Digite o nome da forma de pagamento." → campo vazio.
- "Já existe uma forma de pagamento com esse nome." → escolha outro (maiúscula e acento não contam como diferença).

## Marcar quais formas passam pela maquininha

**Para quem:** só Administrador.
**Onde:** Configurações → "Meios de Pagamento" → quadro "Maquininha (TEF)".

1. No quadro **"Maquininha (TEF)"**, clique nas formas que passam pela maquininha. Elas ganham " · maquininha" no nome. Grava na hora.
2. Por padrão, Crédito e Débito vêm marcados. Dinheiro não aparece, porque nunca passa por maquininha.

O que muda: as formas marcadas só cobram com internet. As outras funcionam sem internet, a venda fica guardada e sobe quando a conexão voltar.
**Atenção:** a ligação direta do sistema com a maquininha (TEF) ainda não está integrada a nenhuma empresa de maquininha. Hoje esta marcação só decide o que pode ser cobrado sem internet. O valor continua sendo digitado na maquininha à parte.

## Cadastrar e remover unidades de medida

**Para quem:** só Administrador muda. Gerente vê.
**Onde:** Configurações → aba "Unidades de Medida". No celular: Configurações → "Unidades de medida".

1. A tela tem três grupos: **"Unidade de estoque"**, **"Unidade de compra"** e **"Unidade de consumo"**.
2. Para adicionar: no grupo certo, digite a abreviação no campo **"abrev."** (ex.: kg) e o nome em **"Nome completo"** (ex.: Quilo). Clique em **"Adicionar"** ou aperte Enter.
3. Para remover: clique no X ao lado da unidade. A janela **"Excluir unidade"** diz quantos produtos usam essa unidade.
4. Clique em **"Sim, excluir"**.

**Se der errado:**
- "Não deu para adicionar a unidade. Tente de novo."
- "Não deu para verificar quais produtos usam esta unidade. Tente de novo antes de excluir."
- "Não deu para carregar as unidades. Recarregue a página."
**Atenção:** excluir não tem volta. Os produtos que usavam a unidade ficam sem unidade configurada e precisam ser arrumados no Cadastro de Produtos.

## Cadastrar e arrumar as mesas

**Para quem:** Administrador e Gerente (com a permissão "Configurações").
**Onde:** Configurações → aba "Mesas". No celular: Configurações → "Mesas".

1. Clique em **"Nova Mesa"** (ou no + de um quadrado vazio do mapa).
2. Preencha **"Número / Nome *"** (ex.: 1, 2, Varanda A) e **"Capacidade (pessoas)"**.
3. Clique em **"Criar mesa"**.
4. Para ver o salão antes de cadastrar tudo, digite um número em **"Planejar"**. Aparecem cartões tracejados "criar mesa", nada é gravado até você clicar em cada um.
5. Arraste os cartões para montar o desenho do salão e clique em **"Salvar layout"**.
6. Para remover: clique no ícone de remover do cartão e confirme em **"Sim, remover"**.

**Atenção:** o número da mesa não pode ser trocado depois de criado. Remover a mesa não apaga pedidos e vendas antigos. Detalhes no tutorial da área de Mesas e comandas.

## Programar o horário do delivery

**Para quem:** Administrador e Gerente (com a permissão "Configurações").
**Onde:** Configurações → aba "Delivery". No celular: Configurações → "Delivery".

1. Ligue a chave **"Abrir e fechar automaticamente"**. Na primeira vez vem todos os dias, das 18:00 às 23:00.
2. Em **"Dias de atendimento"**, clique nos dias para marcar ou desmarcar.
3. Em **"Horários"**, ajuste **"Abre"** e **"Fecha"**. Para almoço e jantar, clique em **"+ Adicionar horário"**. Para fechar depois da meia-noite, ponha a hora menor no "Fecha" (ex.: abre 18:00, fecha 02:00).
4. Confira a frase "Vai abrir ...".
5. Clique em **"Salvar"**. Aparece "Abertura automática salva.".
6. Para controlar na mão pelo botão do Delivery, desligue a chave e salve.

**Se der errado:** "Escolha pelo menos um dia e horários de abrir e fechar diferentes." → falta dia ou o horário está igual. "Não foi possível salvar. Tente novamente." / "Não foi possível carregar a configuração do delivery."
**Atenção:** este é o único horário que o sistema guarda. Não existe horário de funcionamento geral do estabelecimento.

## Ligar as chaves de produto do delivery

**Para quem:** Administrador e Gerente (com a permissão "Configurações").
**Onde:** Configurações → aba "Delivery".

1. **"Publicar produto novo automaticamente"**: ligada, todo produto novo do Cadastro Produtos já entra no cardápio online (insumo, item de produção e produto sem preço nunca entram). Desligada, o produto só vai para o delivery quando você importar.
2. **"Desabilitar no cadastro tira do cardápio online"**: ligada, desabilitar um produto no cadastro tira também do delivery. Desligada, as duas listas são independentes.
3. Essas duas chaves gravam na hora, sem "Salvar".

**Se der errado:** "Não foi possível salvar essa opção. Nada mudou."

## Preparar o Radar de Oportunidades

**Para quem:** Administrador e Gerente (com a permissão "Configurações").
**Onde:** Configurações → aba "Radar de Oportunidades". No celular: Configurações → "Radar de oportunidades".

1. Aparece cada categoria do seu cardápio.
2. Em cada uma, escolha na lista o grupo: comida, bebida, sobremesa, café etc. Ou **"Sem tipo"**.
3. Grava na hora.
4. O Palm usa isso no painel do garçom para avisar a venda que falta (ex.: pediu comida e não pediu bebida).

**Atenção:** categoria "Sem tipo" é ignorada pelo radar. Enquanto faltar dizer o que é comida e bebida, aparece uma pendência em "Falta configurar".

## Configurar a impressão

**Para quem:** só Administrador.
**Onde:** Configurações → aba "Impressão". Só no computador.

1. A aba tem duas partes: **"Impressoras"** e **"Pedidos sem Internet"**.
2. Em "Impressoras": as impressoras, o layout do cupom e onde cada item imprime agora ficam no programa **Kora Printer**. Se o sistema já tinha impressoras, clique em **"Levar a configuração para o Kora Printer"**.
3. Em "Pedidos sem Internet": liga a **KORA Ponte**, que deixa o celular do garçom mandar pedido para o caixa sem internet.

O passo a passo completo está no tutorial da área de Impressão.

## Importar e exportar planilhas

**Para quem:** só Administrador.
**Onde:** Configurações → aba "Importar / Exportar". Só no computador.

1. Há três cartões: **"Produtos (cardápio)"**, **"Clientes"** e **"Estoque inicial"**.
2. Clique em **"Baixar modelo"** para pegar a planilha no formato certo.
3. Para tirar uma cópia dos seus dados, clique em **"Exportar produtos"**, **"Exportar clientes"** ou **"Exportar estoque"**.
4. Para trazer dados, clique em **"Importar…"** e escolha o arquivo (CSV ou Excel; para produtos também PDF do cardápio).
5. Confira a prévia. Nada foi gravado ainda.
6. Clique em **"Confirmar importação"**. Se houver linhas com erro, o botão vira **"Importar só as N válida(s) e corrigir o resto depois"**.

**Se der errado:** "Não consegui ler esse arquivo. É um CSV, Excel (.xlsx) ou PDF de cardápio? Baixe o modelo e compare."
**Atenção:** PDF escaneado pode ser lido "aqui no navegador" (grátis) ou pela "Leitura inteligente (IA)", que envia as páginas ao Google. Detalhes no tutorial de Importação.

## Ver a assinatura e os módulos do plano

**Para quem:** Administrador e Gerente (com a permissão "Configurações").
**Onde:** Configurações → aba "Minha assinatura". Só no computador.

1. Abra **"Minha assinatura"**.
2. No topo, a situação: em dia, vencendo ou vencida, e quantos dias faltam ("Faltam X dias", "Vence hoje", "Venceu há X dias").
3. Em **"Seu plano"**, o nome do plano e a mensalidade.
4. Em **"O que está incluído"**, os módulos ligados no seu plano (ex.: Frente de caixa, Estoque, Delivery).
5. Em **"Pagamentos"**, a lista do que já foi pago.

**Se der errado:** "Não foi possível carregar os pagamentos." → clique em **"Tentar de novo"**.
**Atenção:** os módulos não se ligam por aqui. Eles vêm do plano. Uma tela fora do plano mostra "... não está no seu plano atual. Fale com o suporte do Kora para habilitar esse recurso."

## Pagar mais dias de uso

**Para quem:** Administrador e Gerente (com a permissão "Configurações").
**Onde:** Configurações → "Minha assinatura" → "Adicionar dias de uso".

1. Em **"Por quanto tempo?"**, escolha o período.
2. Em **"Como quer pagar?"**, escolha **"Pix"**, **"Cartão de crédito"**, **"Débito"** ou **"Boleto"**.
3. Se pedir, preencha **"CPF ou CNPJ de quem paga"**.
4. Clique em **"Pagar R$ ... no ..."**.
5. Se ficar um pagamento em aberto, use **"Abrir a página de pagamento"** e depois **"Já paguei, conferir"**. Para trocar, **"Escolher outro período ou forma"**.

**Atenção:** um mês no cartão de crédito vira renovação automática, cobrada todo mês até você cancelar. Boleto leva até 3 dias úteis para os dias entrarem. Se aparecer "A compra de dias pelo sistema ainda não está ligada. Fale com a Kora para renovar.", a cobrança online ainda não foi ativada para a sua conta.

## Cancelar a assinatura ou a renovação automática

**Para quem:** só Administrador.
**Onde:** Configurações → "Minha assinatura".

1. Para parar só a cobrança mensal no cartão: clique em **"Cancelar a renovação automática"** e depois em **"Sim, cancelar"**.
2. Para cancelar a assinatura: em **"Cancelar a assinatura"**, leia o texto (ele diz se há devolução) e clique em **"Cancelar a assinatura"**, depois em **"Sim, cancelar"** ou **"Sim, cancelar e devolver"**.

**Atenção:** até 7 dias úteis depois do pagamento, o dinheiro é devolvido. Depois disso, cancelar só impede cobranças novas e o sistema funciona até o fim do período pago. Se a devolução não for aceita, a tela avisa para falar com a Kora.

## Resolver o que "Falta configurar"

**Para quem:** Administrador e Gerente.
**Onde:** no Painel (quadro "Falta configurar") e no topo da Frente de Caixa (botão "N configurações pendentes").

1. Na Frente de Caixa, clique no botão **"1 configuração pendente"** (ou "N configurações pendentes"). No Painel, o quadro **"Falta configurar"** já aparece aberto.
2. Cada item diz o assunto, o que fazer e por quê.
3. Clique no item: o sistema leva direto à tela que resolve (Configuração Fiscal ou aba Radar de Oportunidades).
4. Quando tudo estiver feito, o botão e o quadro somem.

**Atenção:** hoje a lista cobra dois assuntos: nota fiscal (só para quem contratou) e Radar de oportunidades. No estabelecimento novo, o "Falta configurar" só aparece depois da primeira venda; antes disso o lugar é dos "Primeiros passos".

## Seguir os Primeiros passos do estabelecimento novo

**Para quem:** Administrador e Gerente, só enquanto o estabelecimento não fez nenhuma venda.
**Onde:** "Frente de Caixa" (com o caixa fechado o quadro ocupa a tela; com o caixa aberto vira o botão "Primeiros passos, N de 4" no cabeçalho) e "Painel". Melhor no computador.

1. Ao entrar pela primeira vez, a "Frente de Caixa" mostra o quadro **"Primeiros passos"**, "Do cardápio até a sua primeira venda.", com o progresso (ex.: "1 de 4").
2. **"Cadastrar o cardápio"**: clique em **"Cadastrar produtos"** e cadastre pelo menos um produto com nome, preço e categoria.
3. **"Dizer como é o atendimento"**: clique ali mesmo em **"Salão, com mesa"** ou **"Balcão, sem mesa"**. Dá para trocar depois em Configurações, aba "Geral".
4. **"Cadastrar a equipe"**: clique em **"Cadastrar equipe"** (abre Configurações, aba "Usuários"). Quem trabalha sozinho clica em **"Pular"**.
5. **"Abrir o caixa e fazer a primeira venda"**: clique em **"Abrir caixa"**, informe o dinheiro da gaveta (pode ser zero), abra uma comanda, lance um produto e receba. No Painel o botão é **"Ir para a Frente de Caixa"**. Com o caixa já aberto, o passo vira "Fazer a primeira venda", com o botão **"Nova comanda"**.
6. Cada passo se marca sozinho quando fica pronto, e só o próximo fica em destaque. Para encolher o quadro, clique em **"Recolher"**.
7. Na primeira venda aparece "Parabéns pela primeira venda!" e o quadro some de vez.

**Se der errado:**
- "Não deu para salvar agora. Confira a internet e toque de novo." → o passo do atendimento ou o "Pular" não gravou.
- "Seu acesso não abre esta tela. Fale com o administrador." → o Gerente sem a permissão "Configurações" não abre a equipe, por exemplo.
**Atenção:** quem já tem comanda esperando pode abrir o caixa antes do último passo: o quadro mostra "Há N comandas abertas. Abra o caixa para receber." e o botão "Abrir caixa". O quadro só aparece quando o sistema tem certeza de que não há venda nenhuma: com a mensalidade bloqueada ou a leitura falhando, ele não aparece. Caixa e Garçom não veem o quadro.

## Usar a área Gestão

**Para quem:** Administrador (e Gerente com a permissão "Configurações").
**Onde:** menu lateral → "Gestão" (/app/admin). Só no computador.

1. Clique em **"Gestão"**. Aparecem cartões com o número de registros de cada um.
2. **"Ficha Técnica"**, **"Fornecedores"** e **"Compras"** abrem aqui mesmo (tutoriais abaixo).
3. **"Impostos"** (configuração fiscal dos itens) e **"Notas de Entrada"** (importar XML de nota do fornecedor) abrem aqui também, e estão nos tutoriais de Fiscal e Estoque.
4. **"Financeiro"**, **"Notas Emitidas"**, **"Configuração Fiscal"** e **"Feedbacks"** são atalhos que levam para outras telas. Mostram "Abrir" e só aparecem para quem tem a permissão da tela.
5. Para voltar à grade, clique em **"Voltar"**.

**Se der errado:** "Não deu para carregar os dados do administrativo. Confira a conexão, espere um minuto e tente de novo antes de mexer nos cadastros. Se continuar, saia do sistema e entre outra vez." → clique em **"Tentar de novo"**. Enquanto isso, a lista mostra "A lista não carregou. Toque em Tentar de novo." e nada que apague o que já existe é gravado.
**Atenção:** Ficha Técnica, Fornecedores e Compras gravam um item por vez, sobre a lista que está no banco. Se outro aparelho mudou o mesmo cadastro enquanto você editava, a janela diz "Nada foi salvo: este cadastro foi mudado em outro aparelho enquanto você editava...". Se outro aparelho excluiu, aparece o botão **"Cadastrar como novo"**.

## Cadastrar fornecedores

**Para quem:** Administrador (e Gerente com a permissão "Configurações").
**Onde:** Gestão → "Fornecedores".

1. Clique em **"Novo Fornecedor"**.
2. Preencha **"Nome *"** e, se quiser, **"Categoria"**, **"CNPJ"**, **"Contato"**, **"Telefone"**, **"E-mail"** e **"Observações"**.
3. Clique em **"Salvar"**.
4. Para mudar, clique em **"Editar"** na linha. Para apagar, clique na lixeira e em **"Excluir"**.

**Se der errado:** "Não deu para salvar. A alteração não foi gravada, tente de novo." / "Não deu para excluir. Nada foi apagado, tente de novo." Sem nome, o "Salvar" não faz nada. "Nada foi salvo: o sistema demorou demais para responder. Confira a internet e tente de novo, o que você digitou continua aqui."
**Atenção:** o fornecedor cadastrado de dentro de uma nota de entrada não entra duas vezes: vale o CNPJ (ou CPF) e, sem ele, o nome. "Isento", "não tem" e só zeros contam como CNPJ em branco.

## Registrar compras

**Para quem:** Administrador (e Gerente com a permissão "Configurações").
**Onde:** Gestão → "Compras".

1. Clique em **"Registrar Compra"**.
2. Em **"Fornecedor *"**, escolha da lista (ou **"Outro (digitar)"**) e confira a **"Data"**.
3. Clique em **"Adicionar item"** e preencha produto, quantidade, unidade e preço por unidade. O total aparece embaixo.
4. Em **"Status"**, marque **"Pendente"**, **"Pago"** ou **"Cancelado"**.
5. Clique em **"Salvar"**.

**Atenção:** esta lista é só um registro. Ela não dá entrada no estoque e não lança no Financeiro. Para entrada no estoque, use as Notas de Entrada ou o Estoque. Sem fornecedor, o "Salvar" não faz nada e não avisa.

## Montar uma ficha técnica

**Para quem:** Administrador (e Gerente com a permissão "Configurações").
**Onde:** Gestão → "Ficha Técnica".

1. Clique em **"Nova Ficha"**.
2. Em **"Produto vinculado *"**, busque e escolha o prato do cardápio. A **"Categoria"** vem sozinha.
3. Em **"Rendimento"**, diga quantas porções a receita rende.
4. Em **"Itens do Estoque"**, busque e clique nos ingredientes para incluir. Ou clique em **"Adicionar manualmente"**.
5. Em cada ingrediente, preencha quantidade, unidade e custo por unidade. O ingrediente escolhido do estoque já vem com o custo da última compra por nota, e embaixo aparece "Última compra em [data]: R$ ... por [unidade].". Aparecem **"Custo total"** e **"Por porção"**.
6. Escreva o **"Modo de preparo"**, se quiser.
7. Clique em **"Salvar"**.

**Atenção:** a ficha serve para calcular o custo e a margem nos Relatórios (produto sem ficha aparece "sem custo"). Sem produto vinculado, o "Salvar" não faz nada. Se a unidade da nota não converte com certeza para a da ficha, o custo fica vazio e a frase diz por quê, por exemplo "O sistema não sabe converter, digite o custo de 1 [unidade].". Mais detalhes no tutorial de Estoque, "Atualizar o custo dos pratos com o preço da nota".

## Perguntas comuns

- **Não aparece "Configurações" no meu menu. Por quê?** Seu cargo não tem a permissão "Configurações". Só o Administrador tem por padrão. Peça a ele.
- **Sou gerente. Consigo criar funcionário?** Não. O botão aparece, mas só o Administrador cria, edita, troca senha e exclui.
- **Esqueci minha senha. Como recupero?** Não existe "esqueci a senha". Peça ao Administrador para trocar em Configurações, Usuários, Editar.
- **O sistema tem PIN para o garçom?** Não. Cada pessoa entra com usuário e senha. A autorização de gerente também é usuário e senha.
- **Errei a senha várias vezes e travou. E agora?** Depois de 5 tentativas erradas, o login fica bloqueado por 2 minutos. Espere e tente de novo.
- **Por que o sistema me deslogou sozinho?** Depois de 30 minutos sem uso em nenhuma aba do mesmo navegador ele avisa e sai. E nenhuma aba passa de 8 horas desde que você entrou nela. Sair numa aba também tira as outras abas do navegador.
- **Como desativo um funcionário que saiu?** Use "Excluir" na aba Usuários. Não existe desativar com volta, e excluir não dá para desfazer.
- **Mudei o login de um funcionário e ele não consegue entrar. O que houve?** O login de acesso não muda pelo Editar. Ele continua entrando com o login antigo. Para trocar de vez, exclua e crie de novo.
- **Como deixo o caixa e o garçom usarem o Jarvas?** Em Configurações, "Geral", quadro "Quem pode usar o Jarvas", marque "Toda a equipe". Já vem assim de fábrica. Para fechar, marque "Só a gerência (administrador e gerente)".
- **Como deixo o caixa ver relatórios?** Em Usuários, ou marque "Relatórios" para o cargo Caixa na tabela "Permissões por cargo", ou dê a exceção só para aquela pessoa em "Editar".
- **Onde mudo as cores do sistema?** Não muda por aqui. Só o nome e o logo, na aba "Identidade". Cores e layout são da equipe Kora.
- **Onde coloco CNPJ e endereço?** Em Gestão, "Configuração Fiscal".
- **Onde marco o horário de funcionamento?** Só existe o horário do delivery, na aba "Delivery".
- **Como ligo um módulo, tipo Estoque ou Delivery?** Os módulos vêm do plano. Veja em "Minha assinatura", "O que está incluído". Para incluir, fale com o suporte do Kora.
- **Desliguei o Pix e ele continua aparecendo no caixa.** Faltou clicar em "Salvar Configurações" na aba Meios de Pagamento.
- **Sou gerente. Posso cadastrar a chave Pix?** Não. Só o Administrador cadastra, troca ou remove, porque quem troca a chave desvia o dinheiro. O Gerente só vê.
- **Quero deixar de ser administrador. Posso?** Pode, se houver outro Administrador ativo. O único administrador não consegue mudar o próprio cargo.
- **A compra que registrei em Gestão entrou no estoque?** Não. Compras em Gestão é só registro. Entrada de estoque é pelas Notas de Entrada ou pela tela de Estoque.
