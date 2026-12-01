-- abcMusic · ES — trava de duplicado da central de webhooks. Pode rodar mais de uma vez.
--
-- ⚠️ RODAR NO pgAdmin (banco do portal) ANTES DO COMMIT/DEPLOY DO PORTAL.
--    Portal no ar sem esta coluna = nenhum pedido ES é gravado (foi o que
--    aconteceu com a coluna "canal" em 2026-12-01, 13:34–13:42).
--    NÃO usar `npx prisma db push`.
--
-- stripe_session = o cs_ da Stripe que a central JÁ processou (produção avisada).
-- Com ela: a central não processa duas vezes o mesmo pagamento quando a Stripe
-- reenvia o aviso, e a fila de pedidos (limpar-fila-es) passa a tirar o item pago.
-- Pedidos antigos ficam com ela vazia: nada muda pra eles.

ALTER TABLE "PedidoEs" ADD COLUMN IF NOT EXISTS "stripe_session" TEXT;
