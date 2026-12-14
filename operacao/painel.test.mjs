import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {intervalo,montar,dataBR,ofertas} from './metricas.mjs'
import {registroDeUso} from './uso.mjs'
import {etapas,transicoes} from '../public/operacao/etapas.mjs'
import {importarGastos,importarRelatorio} from '../public/operacao/importar.mjs'
import {relatorio} from '../public/operacao/csv.mjs'
import {gasto,macro} from '../public/operacao/macro.mjs'
import {funil,aplicativo} from '../public/operacao/abas.mjs'
import {pct} from '../public/operacao/ui.mjs'

const hoje='2026-12-14', agora=Date.parse(hoje+'T13:05:00-03:00')
const intervaloDe=(p={})=>intervalo(new URLSearchParams(p),agora)
const dia=intervaloDe({de:hoje,ate:hoje})
const t=dia.inicio

test('datas em Brasília e comparação de períodos até a mesma hora',()=>{
  assert.equal(dataBR(t-1),'2026-12-13')
  assert.equal(dataBR(t),hoje)
  const r=intervaloDe()
  assert.equal(r.datas.length,7)
  assert.equal(r.de,'2026-12-08')
  assert.equal(r.limite,agora)
  assert.equal(r.limite-r.inicio,r.corte-r.antes)
  assert.equal(intervaloDe({de:'2026-12-13',ate:'2026-12-13'}).limite,t)
  assert.equal(intervaloDe({de:'2026-09-14'}).dias,92)
})

test('bloqueia Brasil, datas invertidas, inexistentes, futuras e intervalos extensos',()=>{
  for(const p of [{op:'br'},{de:'2026-02-30',ate:'2026-03-02'},{de:'2026-09-13'},{de:hoje,ate:'2026-12-13'},{ate:'2026-12-15'},{de:'teste'}])
    assert.throws(()=>intervaloDe(p),RangeError)
})

test('preço único de combo, extras do app e alternativa com colunas de oferta',()=>{
  assert.deepEqual(ofertas({upsell_status:'pago',upsell:'combo4,video_app,estilo_app',upsell_amount:'9.99,18,1.20',bump1_valor:10}),[999])
  assert.deepEqual(ofertas({upsell:'estilo_app',up1_status:'pago',up1_valor:'4.55',up2_status:'pago',up2_valor:5}),[455])
  assert.deepEqual(ofertas({bump1_valor:8,ds_status:'pendente',ds_valor:10}),[])
})

test('vendas em centavos, sem duplicar músicas incluídas, testes ou extras',()=>{
 const pedidos=[
  {t,valor:11.54,pais:'MX',upsell:'combo4,estilo_app',upsell_status:'pago',upsell_amount:'4.01,2.00'},
  {t,valor:11.54,canal:'premium'},
  {t,valor:2.55,canal:'app',pais:'CL'},
  {t:dia.antes,valor:20},{t:dia.corte,valor:30},{t:dia.limite,valor:40}
 ]
 const eventos=[
  {t,tipo:'assinou',valor:0,gratis:true},{t,tipo:'renovou',valor:5,primeiro:true,tinha_teste:true},
  {t,tipo:'renovou',valor:5},{t,tipo:'estilo',valor:2,pais:'MX'},{t,tipo:'upsell_pos',valor:7.5},
  {t,tipo:'video',valor:0},{t,tipo:'cancelou',valor:0},{t,tipo:'uso_dia',valor:0}
 ]
 const m=montar(dia,{pedidos,eventos})
 assert.deepEqual(m.atual,{valor:3760,n:7})
 assert.deepEqual(m.anterior,{valor:2000,n:1})
 assert.deepEqual(m.grupos.assinatura,{valor:500,n:1})
 assert.deepEqual(m.grupos.renovacao,{valor:500,n:1})
 assert.equal(m.app.testes,1)
 assert.equal(m.app.novos,1)
 assert.equal(m.app.convertidos,1)
 assert.equal(m.app.inclusas,2)
 assert.equal(m.app.cancelamentos,1)
 assert.deepEqual(m.app.pos,{n:1,valor:750})
 assert.equal(m.serie.length,24)
 assert.equal(m.serie[0].valor,m.atual.valor)
 assert.equal(m.ritmo.reduce((a,b)=>a+b),m.atual.n)
 assert.equal(m.paises.reduce((s,x)=>s+x.valor,0),m.atual.valor)
})

test('pessoas em teste, pagantes, sem plano e com plano sem histórico',()=>{
 const conta={premium_status:'ativa',premium_ate:new Date(agora+1)}
 const reg=(c,e,d)=>registroDeUso(c,e,d,new Date(agora)).detalhe
 assert.equal(reg(conta,{tipo:'assinou',valor:0,detalhe:'semana grátis'},{permissao:'default',push:false}),'teste|default|nao')
 assert.equal(reg(conta,{tipo:'renovou',valor:9},{permissao:'granted',push:true}),'pago|granted|sim')
 assert.equal(reg({...conta,premium_ate:new Date(agora)},null,{permissao:'denied',push:false}),'livre|denied|nao')
 assert.equal(reg(conta,null,{permissao:'qualquer',push:true}),'indefinido|indisponivel|indisponivel')
})

test('UTMify aceita moeda americana e brasileira em USD, ignora futuro e preserva gasto zero',()=>{
 assert.deepEqual(importarGastos('DATA;GASTOS\n14/12/2026;US$ 1.057,53\n15/12/2026;US$ 55,00\n13/12/2026;$0.00',hoje),{[hoje]:105753,'2026-12-13':0})
 assert.deepEqual(importarGastos('Data,Gastos\n"14/12/2026","$1,057.53"',hoje),{[hoje]:105753})
 assert.deepEqual(importarGastos('DATA\nDIA\nVENDAS\nCPA\nGASTOS\n14/12/2026\nSegunda\n1\n$3.27\n$3.27',hoje),{[hoje]:327})
 assert.deepEqual(importarGastos('Data;Gastos\n14/12/2026;USD 3,5',hoje),{[hoje]:350})
 assert.equal(gasto({midia:{gastos:[10,null]}}),null)
 assert.equal(gasto({midia:{gastos:[10,0]}}),10)
})
test('UTMify rejeita reais, dias duplicados, valores desconhecidos e datas inválidas',()=>{
 for(const v of ['14/12/2026;R$ 55,00','14/12/2026;20\n14/12/2026;1','31/11/2026;$0.90','14/12/2026;-1','14/12/2026;N/A'])
   assert.throws(()=>importarGastos('Data;Gastos\n'+v,hoje))
})

test('o quiz usa o par em ordem e pula etapas paralelas e ramos',()=>{
 const sessoes=Array(etapas.length).fill(9),passagens=Array(etapas.length).fill(7)
 for(const i of [0,12,15,23,25,27])passagens[i]=0
 sessoes[12]=1
 const r={de:hoje,ate:hoje,sessoes:sessoes.join(','),passagens:passagens.join(','),campo:'ignorar'}
 const [q]=importarRelatorio(JSON.stringify([r]),hoje)
 assert.equal(q.campo,undefined)
 const trans=transicoes(q)
 assert.equal(trans[13].base,9)
 assert.equal(trans[13].avanco,7)
 assert.equal(trans[13].perda,2)
 assert.equal(trans[23].base,null)
 assert.equal(trans[24].base,9)
 assert.equal(trans[27].base,null)
 assert.throws(()=>importarRelatorio(JSON.stringify([{...r,passagens:'0,1'}]),hoje))
 assert.throws(()=>importarRelatorio(JSON.stringify([{...r,passagens:passagens.map(x=>x?10:0)}]),hoje))
 assert.throws(()=>importarRelatorio(JSON.stringify([r,r]),hoje))
 assert.equal(pct(null,9),'—')
 assert.equal(pct(0,9),'0,0%')
 assert.equal(pct(1,0),'—')
 assert.equal(pct(1,2047),'0,05%')
 assert.equal(pct(1,50000),'<0,01%')
})
test('cada etapa da consulta SQL segue a mesma ordem e base do painel',async()=>{
 const sql=await readFile(new URL('./quiz.sql',import.meta.url),'utf8')
 const passos=Array.from(sql.matchAll(/\('([a-z_0-9]+)',(\d+),(null|\d+)\)/g))
 assert.equal(passos.length,etapas.length)
 const trans=transicoes({valores:etapas.map((x,i)=>i)})
 passos.forEach(([,id,i,anterior],ord)=>{
  assert.equal(id,etapas[ord][0]);assert.equal(+i,ord)
  assert.equal(trans[ord].base,anterior==='null'?null:+anterior)
 })
})

function exemplo(){
 const m=montar(dia,{pedidos:[{t,valor:5,pais:'CL'}],contas:{total:0,premium:0,com_senha:0,testes:0,pagos:0,semanal:0,mensal:0,trimestral:0},
   coorte:{compradores:0,assinantes:0,testes:0,com_senha:0,ate7:0,ja_assinavam:0,acessos:0,permitiram:0}})
 m.midia={gastos:[655],atualizado:new Date(agora).toISOString()}
 return m
}

test('sem coleta, a interface e o CSV deixam os acessos sem valor',()=>{
 const m=exemplo()
 for(const html of [macro(m),funil(m),aplicativo(m)])assert.doesNotMatch(html,/undefined|NaN|Infinity/)
 assert.match(aplicativo(m),/Aguardando coleta/)
 assert.match(relatorio(m,'app'),/"2026-12-14";"";""/)
 assert.match(relatorio(m,'macro'),/"-1,55"/)
 assert.match(macro(m),/UTMify · 14\/12 às 13:05/)
})
test('com coleta, a interface reconhece dias sem atividade e dados de permissão',()=>{
 const m=exemplo()
 m.app.ativacao.inicio=new Date(t).toISOString()
 m.app.acessos={ativos:2,pagos:1,livres:1,testes:0,permitiram:1,recusaram:1,indefinidos:0,push:1}
 m.app.uso=[{dia:hoje,...m.app.acessos}]
 assert.doesNotMatch(aplicativo(m),/undefined|NaN|Infinity|Aguardando coleta/)
 assert.match(relatorio(m,'app'),/"2026-12-14";"2";"1";"0";"1"/)
})
