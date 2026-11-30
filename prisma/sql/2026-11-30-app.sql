-- abcMusic · APP (2026-11-30)
-- Só o que o app precisa. Pode rodar mais de uma vez (IF NOT EXISTS).
-- NÃO usar `npx prisma db push` neste banco: ele apaga as tabelas do
-- atendimento (atendimento_config / atendimento_mensagem), que não estão
-- no schema.prisma deste projeto.

-- 1) Contas do app (e-mail + senha criptografada pelo próprio app)
CREATE TABLE IF NOT EXISTS "AppCliente" (
    "email" TEXT NOT NULL,
    "senha_hash" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AppCliente_pkey" PRIMARY KEY ("email")
);

-- 2) Link do app de cada pedido ES (gerado quando o pedido fica pago)
ALTER TABLE "PedidoEs" ADD COLUMN IF NOT EXISTS "link_app" TEXT;
