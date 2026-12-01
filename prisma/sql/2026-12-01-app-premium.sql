-- abcMusic · APP — abcPremium (assinatura). Pode rodar mais de uma vez.
-- Rodar no pgAdmin, banco do portal. NÃO usar `npx prisma db push`.

-- quem assina pelo funil ainda não criou a senha: a conta nasce sem ela
ALTER TABLE "AppCliente" ALTER COLUMN "senha_hash" DROP NOT NULL;

ALTER TABLE "AppCliente" ADD COLUMN IF NOT EXISTS "premium_status"    TEXT;
ALTER TABLE "AppCliente" ADD COLUMN IF NOT EXISTS "premium_ate"       TIMESTAMP(3);
ALTER TABLE "AppCliente" ADD COLUMN IF NOT EXISTS "stripe_assinatura" TEXT;
ALTER TABLE "AppCliente" ADD COLUMN IF NOT EXISTS "stripe_cliente"    TEXT;
