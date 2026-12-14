-- abcMusic LATAM | Quiz V3 | Apenas leitura
-- Copie o resultado como JSON e importe em Funil > Atualizar etapas.
-- Sessões únicas no período. O segundo evento precisa existir após o primeiro,
-- sem exigir que a sessão tenha iniciado e concluído o funil inteiro.
WITH limites AS (
  SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date AS hoje
), eventos AS MATERIALIZED (
  SELECT e.session, e.ts, (e.ts AT TIME ZONE 'America/Sao_Paulo')::date AS dia,
    CASE WHEN e.step='upsell_pago' AND e.data->>'produto'='app_mensal_ds' THEN 'downsell_pago'
         WHEN e.step='upsell_pago' AND e.data->>'produto'='app_gratis' THEN 'gratis_inicio'
         ELSE e.step END AS etapa, e.data->>'app'='1' AS pelo_app
  FROM public.quiz_events_es e CROSS JOIN limites l
  WHERE e.ab='abc-es-v3' AND e.ts >= ((l.hoje-31)::timestamp AT TIME ZONE 'America/Sao_Paulo')
    AND e.ts<now()
), funil AS MATERIALIZED (
  SELECT e.dia,e.ts,e.session,e.etapa FROM eventos e
  WHERE NOT EXISTS (SELECT 1 FROM eventos a WHERE a.pelo_app AND a.session=e.session)
), periodos AS (
  SELECT hoje-n AS de,hoje-n AS ate FROM limites CROSS JOIN generate_series(0,29) n
  UNION SELECT hoje-6,hoje FROM limites
  UNION SELECT hoje-29,hoje FROM limites
  UNION SELECT date_trunc('month',hoje)::date,hoje FROM limites
), passos(etapa,ord,anterior) AS (VALUES
  ('pageview',0,null),
  ('relacao',1,0),
  ('nome_homenageado',2,1),
  ('ocasiao',3,2),
  ('estilo',4,3),
  ('historia',5,4),
  ('recuerdos',6,5),
  ('mensaje',7,6),
  ('letra_gerada',8,7),
  ('letra_aprovada',9,8),
  ('email',10,9),
  ('vsl_view',11,10),
  ('musica_pronta',12,null),
  ('vsl_fim',13,11),
  ('oferta_view',14,13),
  ('previa_play',15,null),
  ('checkout_click',16,14),
  ('checkout_redirect',17,16),
  ('pagamento_confirmar',18,17),
  ('retorno_stripe',19,18),
  ('compra',20,19),
  ('upsell_view',21,20),
  ('upsell_pago',22,21),
  ('downsell_view',23,null),
  ('downsell_pago',24,23),
  ('gratis_view',25,null),
  ('gratis_inicio',26,25),
  ('app_entrar',27,null)
), historico AS MATERIALIZED (
  SELECT p.de,p.ate,f.session,e.ord,e.anterior,min(f.ts) primeira,max(f.ts) ultima
  FROM funil f JOIN passos e USING(etapa) JOIN periodos p ON f.dia BETWEEN p.de AND p.ate
  WHERE f.session IS NOT NULL GROUP BY 1,2,3,4,5
), totais AS (
  SELECT a.de,a.ate,a.ord,count(*) n,count(b.session) filtro
  FROM historico a LEFT JOIN historico b ON a.de=b.de AND a.ate=b.ate AND a.session=b.session
    AND a.anterior=b.ord AND a.ultima>=b.primeira
  GROUP BY 1,2,3
)
SELECT de,ate,string_agg(coalesce(t.n,0)::text,',' ORDER BY e.ord) sessoes,
  string_agg(coalesce(t.filtro,0)::text,',' ORDER BY e.ord) passagens
FROM periodos p CROSS JOIN passos e LEFT JOIN totais t USING(de,ate,ord)
GROUP BY de,ate HAVING sum(t.n)>0 ORDER BY ate DESC,de DESC;
