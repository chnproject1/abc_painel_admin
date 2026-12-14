import { Prisma } from '@prisma/client'
import { intervalo, montar } from './metricas.mjs'
const {sql} = Prisma

// O navegador recebe só somas, contagens, datas, tipos de produto e países.
// O pareamento de compradores e contas acontece dentro da própria consulta.
async function ler(t,r) {
  const inicio=new Date(r.inicio), fim=new Date(r.limite), antes=new Date(r.antes)
  const anteriores=sql`data_pedido >= ${antes} AND data_pedido < ${fim}`
  const pedidos=await t.$queryRaw(sql`
    SELECT data_pedido AS t,valor::float8, pais,canal,upsell,upsell_status,upsell_amount,
      up1_status,up2_status,ds_status,up1_valor::float8,up2_valor::float8,ds_valor::float8,bump1_valor::float8
    FROM "PedidoEs" WHERE status IN ('pago','cancelado') AND ${anteriores}`)
  const fonte = sql`SELECT data_pedido t, lower(btrim(email)) pessoa, status IN ('pago','cancelado') AND valor>0 pago,
        valor, utm_source FROM "PedidoEs"
        WHERE data_pedido>=${inicio} AND data_pedido<${fim} AND funil='abc-es-v3' AND canal IS NULL`
  const serieFunil=await t.$queryRaw`
    SELECT to_char(t - interval '3 hours','YYYY-MM-DD') dia,count(*)::int pedidos,
      (count(*) filter(where pago))::int pagos, coalesce(sum(valor) filter(where pago),0)::float8 valor
    FROM (${fonte}) q GROUP BY 1 ORDER BY 1`
  const canais=await t.$queryRaw`
    SELECT CASE WHEN lower(utm_source) ~ '(facebook|instagram|meta|^fb|^ig)' THEN 'Meta'
        WHEN lower(utm_source) ~ '(tiktok|ttk|^tt$)' THEN 'TikTok'
        WHEN lower(utm_source) ~ '(google|adwords|youtube)' THEN 'Google'
        WHEN nullif(btrim(utm_source),'') IS NULL THEN 'Sem UTM' ELSE 'Outros' END canal,
        count(*)::int pedidos, (count(*) filter(where pago))::int pagos,
        coalesce(sum(valor) filter(where pago),0)::float8 valor
      FROM (${fonte}) q GROUP BY 1 ORDER BY 2 DESC`
  // A 1ª fatura positiva após a semana grátis é uma nova assinatura paga.
  // Um novo evento "assinou" de uma conta que já pagou não é um novo cliente.
  const eventos=await t.$queryRaw`
    WITH e AS (
      SELECT criado_em t,tipo,valor,email,pedido_id,
        (tipo='assinou' AND valor=0 AND coalesce(detalhe,'') ~* '(gr[aá]tis|trial)') gratis,
        row_number() over (partition by email,(tipo IN ('assinou','renovou') AND valor>0) order by criado_em,id) ordem
      FROM "AppEvento" WHERE tipo IN ('assinou','renovou','cancelou','video','estilo','libro','upsell_pos')
        AND criado_em<${fim}
    )
    SELECT e.t,e.tipo,e.valor,e.gratis,
      (e.tipo IN ('assinou','renovou') AND e.valor>0 AND ordem=1) primeiro,
      EXISTS(SELECT 1 FROM e ant WHERE ant.email=e.email AND ant.gratis AND ant.t<e.t) tinha_teste,
      p.pais FROM e LEFT JOIN "PedidoEs" p ON p.id=e.pedido_id
    WHERE e.t>=${antes}`
  const [contas]=await t.$queryRaw`
    WITH c AS (
      SELECT (senha_hash IS NOT NULL) senha,
       (premium_status='ativa' AND (premium_ate IS NULL OR premium_ate > ${new Date(r.agora)})) premium,
       premium_plano plano,
       EXISTS(SELECT 1 FROM "AppEvento" p WHERE p.email=c.email AND p.tipo IN ('assinou','renovou') AND p.valor>0) existe_pagamento,
       (SELECT (tipo='assinou' AND valor=0 AND coalesce(detalhe,'') ~* '(gr[aá]tis|trial)')
        FROM "AppEvento" a WHERE a.email=c.email AND a.tipo IN ('assinou','renovou')
        ORDER BY criado_em DESC, id DESC LIMIT 1) teste
      FROM "AppCliente" c
    ) SELECT count(*)::int total,(count(*) filter(where senha))::int com_senha,
        (count(*) filter(where premium))::int premium,(count(*) filter(where premium AND teste))::int testes,
        (count(*) filter(where premium AND teste IS FALSE AND existe_pagamento))::int pagos,
        (count(*) filter(where premium AND plano='semanal'))::int semanal,
        (count(*) filter(where premium AND plano='mensal'))::int mensal,
        (count(*) filter(where premium AND plano='trimestral'))::int trimestral FROM c`
  // A mesma pessoa pode aparecer em mais de um funil. A linha LATAM recalcula
  // a primeira compra por pessoa em todos os funis, sem somar as linhas individuais.
  const porFunil=await t.$queryRaw`
    WITH compras AS (
      SELECT lower(btrim(email)) pessoa,data_pedido t,
        CASE WHEN funil='abc-es-v3' THEN 'Quiz V3' WHEN funil='joybox-es' THEN 'Joybox'
             WHEN funil LIKE 'recuperacao%' THEN 'Recuperação' ELSE 'Outros / sem funil' END origem
      FROM "PedidoEs"
      WHERE data_pedido>=${inicio} AND data_pedido<${fim} AND status IN ('pago','cancelado')
        AND valor>0 AND canal IS NULL AND email LIKE '%@%'
    ), frente AS (
      SELECT pessoa,coalesce(origem,'LATAM') grupo,min(t) compra
      FROM compras GROUP BY GROUPING SETS ((pessoa,origem),(pessoa))
    ), historico AS (
      SELECT email,
        min(criado_em) filter(where tipo IN ('assinou','renovou') AND valor>0) assinatura,
        min(criado_em) filter(where tipo='assinou' AND valor=0 AND coalesce(detalhe,'') ~* '(gr[aá]tis|trial)') teste
      FROM "AppEvento" WHERE tipo IN ('assinou','renovou') GROUP BY email
    ), jornada AS (
      SELECT grupo, compra, assinatura, teste, c.senha_hash IS NOT NULL AS senha,
        EXISTS(SELECT 1 FROM "AppEvento" u WHERE u.tipo='uso_dia' AND u.email=f.pessoa
          AND u.criado_em>=f.compra) AS acessou,
        EXISTS(SELECT 1 FROM "AppEvento" u WHERE u.tipo='uso_dia' AND u.email=f.pessoa
          AND u.criado_em>=f.compra AND split_part(u.detalhe,'|',2)='granted') AS notificou
      FROM frente f LEFT JOIN historico h ON h.email=f.pessoa LEFT JOIN "AppCliente" c ON c.email=f.pessoa
    )
    SELECT grupo,count(*)::int compradores,(count(*) filter(where senha))::int com_senha,
      (count(*) filter(where assinatura>=compra))::int assinantes,
      (count(*) filter(where assinatura<compra))::int ja_assinavam,
      (count(*) filter(where assinatura>=compra AND assinatura<compra+interval '7 days'))::int ate7,
      (count(*) filter(where teste>=compra))::int testes,
      (count(*) filter(where acessou))::int acessos,(count(*) filter(where notificou))::int permitiram
    FROM jornada GROUP BY grupo ORDER BY compradores DESC,grupo`
  const grupo=nome=>porFunil.find(c=>c.grupo===nome)||{grupo:nome,compradores:0,com_senha:0,assinantes:0,ja_assinavam:0,ate7:0,testes:0,acessos:0,permitiram:0}
  const coorte=grupo('Quiz V3'), geral=grupo('LATAM')
  const usos=sql`
    SELECT email,criado_em, to_char(criado_em-interval '3 hours','YYYY-MM-DD') dia,
       split_part(detalhe,'|',1) plano,split_part(detalhe,'|',2) permissao,split_part(detalhe,'|',3) push
    FROM "AppEvento" WHERE tipo='uso_dia' AND criado_em>=${inicio} AND criado_em<${fim}`
  const totais=sql`count(*)::int ativos,
      (count(*) filter(where plano='pago'))::int pagos,
      (count(*) filter(where plano='teste'))::int testes,
      (count(*) filter(where plano='livre'))::int livres,
      (count(*) filter(where plano='indefinido'))::int indefinidos_plano,
      (count(*) filter(where permissao='granted'))::int permitiram,
      (count(*) filter(where permissao='denied'))::int recusaram,
      (count(*) filter(where permissao='default'))::int indefinidos,
      (count(*) filter(where push='sim'))::int push`
  const uso=await t.$queryRaw`SELECT dia, ${totais} FROM (${usos}) d GROUP BY dia ORDER BY dia`
  const [acessos]=await t.$queryRaw`SELECT ${totais} FROM
    (SELECT DISTINCT ON (email) * FROM (${usos}) u ORDER BY email,criado_em DESC) a`
  const [ativacao]=await t.$queryRaw`SELECT min(criado_em) inicio FROM "AppEvento" WHERE tipo='uso_dia'`
  return {pedidos,eventos,contas,coorte,geral,porFunil:porFunil.filter(c=>c.grupo!=='LATAM'),serieFunil,canais,uso,acessos,ativacao}
}

export async function consultar(db,params,agora=Date.now()) {
  const r=intervalo(params,agora)
  const dados=await db.$transaction(async t=>{
    await t.$executeRaw`SET TRANSACTION READ ONLY`
    await t.$executeRaw`SET LOCAL TIME ZONE 'UTC'`
    await t.$executeRaw`SET LOCAL statement_timeout = '8s'`
    return ler(t,r)
  },{timeout:24000,isolationLevel:'RepeatableRead'})
  return montar(r,dados)
}
