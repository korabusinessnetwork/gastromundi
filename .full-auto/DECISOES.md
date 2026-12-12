# Decisões, Onda 2

- **I-05 (prévias com banco próprio):** depende de custo (um segundo projeto no Supabase); fica com o dono, como as outras decisões de custo.
- **I-03 (comparar produção com o repositório):** a comparação foi feita nesta rodada pela API de gestão, função por função (88 iguais, 6 trazidas para 20270111). Um guarda automático no CI exigiria a chave de gestão do Supabase no GitHub, o que é credencial nova fora do projeto; fica como roteiro manual registrado na migration, não como teste.
- **20270111 não precisa ser aplicada:** ela só repete o que a produção já tem. O guarda de search_path passou a aceitar redefinição posterior à corretiva desde que traga o SET search_path no corpo.
- **2.3 sem cópia offline do fuso:** o fuso é lido de config_delivery na carga, sem guardar no snapshot. Sem rede o app fica em America/Sao_Paulo, que é o padrão da coluna e o de todos os estabelecimentos de hoje.
- **2.3 cardápio público:** a vitrine não usa as funções de horário do app (conferido: só as telas de configuração do delivery usam), então não precisa carregar o fuso.
- **2.4 fechamento relendo a sessão:** não feito. O fechamento já recebe as vendas dos outros aparelhos pelo tempo real da tabela certa (0.3) e a abertura do caixa é conferida no banco antes de fechar (D-02, D-10). Reler mais uma vez não muda o resultado.
- **2.4 D-08, op sem carimbo:** a fila não envia mais op sem estabelecimento na sessão de um estabelecimento; ela fica guardada. Com o estabelecimento lido do token guardado, isso só acontece se não houver token nenhum no aparelho.
- **2.4 X-12:** o banco troca o autor pelo usuário do login (trigger, migration 20270113). Sem usuário achado, fica o que veio, para o registro nunca travar a operação.
- **2.5 P-05:** feito o aviso (amarelo depois de um minuto) e o texto do celular. O Kora Printer imprimir sozinho o pedido do celular fica para depois: pede montar a comanda no motor, que hoje só o app monta.
- **2.5 P-07:** a conferência é antes do envio e nunca bloqueia se a consulta ao Windows falhar. Se o Windows marca USB desligada como offline depende da máquina; precisa conferir num computador real (pendência).
