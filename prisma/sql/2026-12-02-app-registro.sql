-- abcMusic · APP — registro do app (assinatura abcPremium e extras). Pode rodar mais de uma vez.
-- Rodar no pgAdmin, banco do portal, ANTES do deploy. NÃO usar `npx prisma db push`.

CREATE TABLE IF NOT EXISTS "AppEvento" (
    "id"        TEXT NOT NULL,
    "email"     TEXT NOT NULL,
    "tipo"      TEXT NOT NULL,
    "valor"     DOUBLE PRECISION NOT NULL DEFAULT 0,
    "detalhe"   TEXT,
    "pedido_id" TEXT,
    "ref"       TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AppEvento_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "AppEvento_ref_key"       ON "AppEvento"("ref");
CREATE INDEX        IF NOT EXISTS "AppEvento_email_idx"     ON "AppEvento"("email");
CREATE INDEX        IF NOT EXISTS "AppEvento_criado_em_idx" ON "AppEvento"("criado_em");

-- O plano de cada assinatura abcPremium: semanal | mensal | trimestral (painel /dashboard/app).
-- Até 2026-12-02 só existia o plano mensal, então quem já assinou é "mensal".
ALTER TABLE "AppCliente" ADD COLUMN IF NOT EXISTS "premium_plano" TEXT;
UPDATE "AppCliente" SET "premium_plano" = 'mensal' WHERE "premium_status" IS NOT NULL AND "premium_plano" IS NULL;
