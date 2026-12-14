import {readFile} from 'node:fs/promises'
import path from 'node:path'
import {etapas} from '../public/operacao/etapas.mjs'
import {consultar} from './banco.mjs'

async function resumoQuiz(periodo){
  const chave=process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  const url=process.env.SUPABASE_URL || process.env.SUPABASE_PUBLIC_URL || 'https://baltzukuszagxcgkfrpi.supabase.co'
  if(!chave || !url) return null
  // A RPC existente devolve agregados. Só o funil, sem UTMs ou respostas, sai desta camada.
  const link=new URL('/rest/v1/rpc/v3_funil',url)
  if (link.protocol!=='https:') throw Error('https')
  const resp=await fetch(link,{method:'POST',headers:{'Content-Type':'application/json',apikey:chave,Authorization:'Bearer '+chave},
    signal:AbortSignal.timeout(9500),cache:'no-store',redirect:'error',
    body:JSON.stringify({p_from:new Date(periodo.inicio),p_to:new Date(periodo.limite),p_canal:'anuncio'})})
  if(!resp.ok) throw Error('quiz')
  const {funil}=await resp.json()
  if(!funil || typeof funil!=='object' || Array.isArray(funil)) throw Error('quiz')
  const valores=etapas.map(([key])=>Number(funil[key]??0))
  if(!valores.every(x=>Number.isSafeInteger(x)&&x>=0)) throw Error('quiz')
  return {de:periodo.de,ate:periodo.ate,fuso:'Brasília',atualizado:new Date().toISOString(),valores,conectado:true}
}

export async function painel(db,params) {
  const m=await consultar(db,params)
  let leitura={}
  try {
    leitura=JSON.parse(await readFile(process.env.ABC_RELATORIO_LATAM ||
      path.join(process.cwd(),'exports','operacao-latam.json'),'utf8'))
  } catch(e){ if(e.code!=='ENOENT') m.arquivoInvalido=true }
  if(!leitura||typeof leitura!=='object')leitura={}
  const {periodo:r}=m
  const dados=leitura?.gastos||{}
  m.consultaQuiz=/^https:\/\/supabase\.com\/dashboard\/project\/[a-z0-9]+\/sql\/[0-9a-f-]{36}$/.test(leitura?.consultaQuiz)?leitura.consultaQuiz:null
  m.midia={atualizado:Number.isFinite(Date.parse(leitura.atualizado))?leitura.atualizado:null,relatorio:/^https:\/\/app\.utmify\.com\.br\/dashboards\/[a-z0-9]+\/relatorios\/?$/.test(leitura.relatorio)?leitura.relatorio:null,
    gastos:r.datas.map(d=>Number.isSafeInteger(dados[d])&&dados[d]>=0?dados[d]:null)}
  // Não repassar campos fora do formato agregado, mesmo em leituras geradas externamente.
  const contagens=xs=>Array.isArray(xs) && xs.length===etapas.length && xs.every(x=>Number.isSafeInteger(x)&&x>=0)
  const q=(Array.isArray(leitura.quiz)?leitura.quiz:[]).filter(q=>contagens(q?.valores) &&
    q.de>=r.de && q.ate<=r.ate && q.de<=q.ate && /^\d{4}-\d\d-\d\d$/.test(q.de) &&
    /^\d{4}-\d\d-\d\d$/.test(q.ate) && Number.isFinite(Date.parse(q.atualizado)))
    .sort((a,b)=>(b.ate===r.ate&&b.de===r.de?1:0)-(a.ate===r.ate&&a.de===r.de?1:0) ||
      b.ate.localeCompare(a.ate)||a.de.localeCompare(b.de))[0]
  m.quiz=q?{de:q.de,ate:q.ate,atualizado:q.atualizado,fuso:q.fuso==='Cidade do México'?q.fuso:'Brasília',
    valores:q.valores,passagens:contagens(q.passagens)?q.passagens:undefined}:null
  return m
}
export async function quiz(periodo) {
  try { return {quiz:await resumoQuiz(periodo)} }
  catch {return {erro:true,quiz:null}}
}
