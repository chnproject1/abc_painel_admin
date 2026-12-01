-- abcMusic · ES — de onde a música nasceu (quiz, app ou Premium). Pode rodar mais de uma vez.
-- Rodar no pgAdmin, banco do portal, ANTES do deploy do portal. NÃO usar `npx prisma db push`.
--
--   canal vazio   = quiz (venda da frente: V2, V3, recuperação — a coluna `funil` diz qual)
--   canal 'app'     = comprada pelo quiz aberto de dentro do app
--   canal 'premium' = incluída na assinatura abcPremium (valor zero)

ALTER TABLE "PedidoEs" ADD COLUMN IF NOT EXISTS "canal" TEXT;
CREATE INDEX IF NOT EXISTS "PedidoEs_canal_idx" ON "PedidoEs" ("canal");
