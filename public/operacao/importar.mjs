import {etapas,transicoes} from './etapas.mjs'
const fix=d=>d.split('/').reverse().join('-')
function validar(d) {
 if (!/^20\d\d-\d\d-\d\d$/.test(d)||!Number.isFinite(Date.parse(d))||new Date(d).toISOString().slice(0,10)!==d)
   throw Error('Data inválida no relatório.')
 return d
}
function cents(s) {
 const a=s.replace(/(US)?\$|\bUSD\b|\s/gi,'')
 if(!/^(?:\d+|\d{1,3}(?:[.,]\d{3})+)(?:[.,]\d{1,2})?$/.test(a))throw Error('Valor de gastos inválido. Use a coluna GASTOS em dólares.')
 const fracao=a.match(/[.,](\d{1,2})$/)?.[1]?.length||0
 const v=Number(a.replace(/[,.]/g,''))*10**(2-fracao)
 if(!Number.isSafeInteger(v))throw Error('Valor fora do intervalo.')
 return v
}
function csv(line,sep) {
 const out=[];let word='',q=false
 for(const x of line){
  if(x==='"')q=!q
  else if(x===sep&&!q){out.push(word.trim());word=''}
  else word+=x
 }
 out.push(word.trim())
 return out
}
export function importarGastos(text,hoje){
 if(/R\$|\bBRL\b|(?:^|\n)BRASIL\s*\n/i.test(text))throw Error('Selecione ESPANHOL e valores em US$.')
 const source=text.replaceAll('\r','').trim()
 const lines=source.split('\n')
 const res={}
 const add=(d,v)=>{
  const key=validar(fix(d))
  if(key>hoje)return
  if(res[key]!=null)throw Error('Datas repetidas. Agrupe o relatório por dia.')
  res[key]=cents(v)
 }
 const header=lines.findIndex(x=>/\bdata\b/i.test(x)&&/\bgastos\b/i.test(x))
 if(header>=0){
  const sep=['\t',';',','].find(s=>lines[header].includes(s))||'\t'
  const cols=csv(lines[header],sep).map(x=>x.toLowerCase())
  const i=cols.indexOf('data'),j=cols.findIndex(x=>/^gastos\b/.test(x))
  for(const line of lines.slice(header+1)){
   const c=csv(line,sep)
   if(/^\d\d\/\d\d\/\d{4}$/.test(c[i])){
     if(c.length!==cols.length)throw Error('Confira as colunas do CSV ou cole a tabela do relatório.')
     add(c[i],c[j])
   }
  }
 }
 if(!Object.keys(res).length&&/DATA\s+DIA\s+VENDAS\s+CPA\s+GASTOS/i.test(source)){
   const regex=/(\d\d\/\d\d\/\d{4})\s+\S+\s+[\d.]+\s+(?:N\/A|—|-|(?:US)?\$\s*[\d.,]+)\s+((?:US)?\$\s*[\d.,]+)/gi
   for(const m of source.matchAll(regex))add(m[1],m[2])
 }
 if(!Object.keys(res).length)throw Error('Cole a tabela diária da UTMify com os cabeçalhos DATA e GASTOS.')
 return res
}

export function importarQuiz(text){
 if(/não consegui carregar|não respondeu/i.test(text)) throw Error('O quiz indicou erro na consulta. Atualize o relatório primeiro.')
 const janela=text.match(/De\s+(\d\d\/\d\d\/\d{4}),[^\n]*até agora/i)
 const visit=text.match(/([\d.]+)\s+Pageviews/i)
 const start=text.indexOf('Começou (pra quem)')
 const end=text.indexOf('Desvios do caminho',start)
 if(!janela||!visit||start<0||!text.includes('Cidade do México'))throw Error('Copie a aba Funil completa, incluindo o resumo e o período.')
 const valores=[Number(visit[1].replaceAll('.','')),...Array.from(text.slice(start,end>0?end:undefined).matchAll(/([\d.]+)\s*·\s*(?:[\d.,]+%|[–—-])/g),m=>Number(m[1].replaceAll('.','')))]
 if(valores.length!==etapas.length||!valores.every(Number.isSafeInteger))throw Error('Não foi possível reconhecer as 27 etapas. Confira a cópia do painel V3.')
 const de=validar(fix(janela[1])),ate=new Date(Date.now()-21600000).toISOString().slice(0,10)
 if(de>ate)throw Error('Confira as datas do resumo V3.')
 return {de,ate,fuso:'Cidade do México',valores,atualizado:new Date().toISOString()}
}

function contagens(coluna) {
 const partes=Array.isArray(coluna)?coluna:String(coluna).split(',')
 if(partes.length!==etapas.length||!partes.every(x=>/^\d{1,12}$/.test(String(x).trim())))
   throw Error('Confira as 28 contagens de cada coluna do quiz.')
 return partes.map(Number)
}

// O relatório SQL contém somente agregados. Nunca persistir a linha recebida inteira.
export function importarRelatorio(text,hoje) {
 const fonte=text.trim()
 if(!fonte.startsWith('['))return [importarQuiz(fonte)]
 let rows
 try { rows=JSON.parse(fonte) } catch { throw Error('Copie o resultado completo em JSON, incluindo os colchetes.') }
 if(!Array.isArray(rows)||!rows.length||rows.length>120)throw Error('Use de 1 a 120 períodos por leitura.')
 const chaves=new Set()
 return rows.map(r=>{
   const de=validar(r?.de),ate=validar(r?.ate)
   if(de>ate||ate>hoje||Date.parse(ate)-Date.parse(de)>91*86400000)throw Error('Período inválido no relatório do quiz.')
   const chave=de+'_'+ate
   if(chaves.has(chave))throw Error('O mesmo período aparece mais de uma vez.')
   chaves.add(chave)
   const valores=contagens(r.sessoes),passagens=contagens(r.passagens)
   const q={de,ate,valores,passagens,fuso:'Brasília',atualizado:new Date().toISOString()}
   if(transicoes(q).some(({base,n},i)=>passagens[i]>Math.min(n,base??0)))
     throw Error('Passagens maiores que as sessões registradas. Confira as colunas.')
   return q
 })
}

