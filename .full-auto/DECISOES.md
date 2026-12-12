# Decisões, Onda 2

- **I-05 (prévias com banco próprio):** depende de custo (um segundo projeto no Supabase); fica com o dono, como as outras decisões de custo.
- **I-03 (comparar produção com o repositório):** a comparação foi feita nesta rodada pela API de gestão, função por função (88 iguais, 6 trazidas para 20270111). Um guarda automático no CI exigiria a chave de gestão do Supabase no GitHub, o que é credencial nova fora do projeto; fica como roteiro manual registrado na migration, não como teste.
- **20270111 não precisa ser aplicada:** ela só repete o que a produção já tem. O guarda de search_path passou a aceitar redefinição posterior à corretiva desde que traga o SET search_path no corpo.
