// Os casos da junção de linhas na transferência, em texto para valerem iguais nos dois lados (rodada 342):
// `juntarNaTransferencia.test.js` roda a regra do app, e o cenário de banco 210 roda a do banco
// (junta_na_transferencia, 20270521) com estes mesmos textos. O guarda da migration cobra que os dois
// tenham todos eles. Cada caso: o que ele prova, a linha que chega, a que já está lá, e se viram uma só.
export const CASOS_DA_JUNCAO = [
  ["o mesmo item, sem nada a mais", '{"id":1,"name":"Pão","price":9}', '{"id":1,"name":"Pão","price":9}', true],
  ["o mesmo preço escrito de outro jeito", '{"id":1,"name":"Pão","price":16.10}', '{"id":1,"name":"Pão","price":16.1}', true],
  ["o preço mudou no cadastro entre um lançamento e outro", '{"id":1,"name":"Pão","price":9}', '{"id":1,"name":"Pão","price":8}', false],
  ["outro produto", '{"id":1,"name":"Pão","price":9}', '{"id":2,"name":"Pão","price":9}', false],
  ["a observação só na que chega", '{"id":1,"name":"Pão","price":9,"obs":["sem glúten"]}', '{"id":1,"name":"Pão","price":9}', false],
  ["a observação só na que já está lá", '{"id":1,"name":"Pão","price":9}', '{"id":1,"name":"Pão","price":9,"obs":["sem glúten"]}', false],
  ["observações diferentes", '{"id":1,"name":"Pão","price":9,"obs":["sem glúten"]}', '{"id":1,"name":"Pão","price":9,"obs":["sem queijo"]}', false],
  ["uma observação a mais", '{"id":1,"name":"Pão","price":9,"obs":["sem glúten","tostado"]}', '{"id":1,"name":"Pão","price":9,"obs":["tostado"]}', false],
  ["as mesmas observações em outra ordem", '{"id":1,"name":"Pão","price":9,"obs":["tostado","sem glúten"]}', '{"id":1,"name":"Pão","price":9,"obs":["sem glúten","tostado"]}', true],
  ["a mesma observação, texto e lista", '{"id":1,"name":"Pão","price":9,"obs":"sem glúten"}', '{"id":1,"name":"Pão","price":9,"obs":["sem glúten"]}', true],
  ["sem observação, escrito de três jeitos", '{"id":1,"name":"Pão","price":9,"obs":[""]}', '{"id":1,"name":"Pão","price":9,"obs":null}', true],
  ["o pedido da mesa e o da equipe", '{"id":1,"name":"Chope","price":13.1,"pedidoDaMesa":"ped1"}', '{"id":1,"name":"Chope","price":13.1}', false],
  ["dois pedidos da mesa", '{"id":1,"name":"Chope","price":13.1,"pedidoDaMesa":"ped1"}', '{"id":1,"name":"Chope","price":13.1,"pedidoDaMesa":"ped2"}', false],
  ["o mesmo pedido da mesa", '{"id":1,"name":"Chope","price":13.1,"obs":["sem gelo"],"pedidoDaMesa":"ped1"}', '{"id":1,"name":"Chope","price":13.1,"obs":["sem gelo"],"pedidoDaMesa":"ped1"}', true],
  ["outra escolha", '{"id":3,"name":"Refri","price":8,"combo":{"escolhas":[{"produtoId":"coca","qtd":1}]}}', '{"id":3,"name":"Refri","price":8,"combo":{"escolhas":[{"produtoId":"fanta","qtd":1}]}}', false],
  ["as mesmas escolhas em outra ordem", '{"id":3,"name":"Pizza","price":50,"combo":{"escolhas":[{"produtoId":7,"qtd":1},{"produtoId":8,"qtd":2}]}}', '{"id":3,"name":"Pizza","price":50,"combo":{"escolhas":[{"produtoId":8,"qtd":2},{"produtoId":7}]}}', true],
  ["a mesma escolha em outra quantidade", '{"id":3,"name":"Pizza","price":50,"combo":{"escolhas":[{"produtoId":7,"qtd":2}]}}', '{"id":3,"name":"Pizza","price":50,"combo":{"escolhas":[{"produtoId":7,"qtd":1}]}}', false],
  ["o combo e o produto avulso", '{"id":4,"name":"Hambúrguer","price":30,"combo":{"comboId":9}}', '{"id":4,"name":"Hambúrguer","price":30}', false],
  ["o mesmo combo", '{"id":4,"name":"Trio","price":40,"combo":{"comboId":9,"escolhas":[]}}', '{"id":4,"name":"Trio","price":40,"combo":{"comboId":9}}', true],
  ["sem produto do cadastro, vale o nome", '{"name":"Rolha","price":30}', '{"name":"Couvert","price":30}', false],
];
