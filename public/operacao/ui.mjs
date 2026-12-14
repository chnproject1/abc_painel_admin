const paths={
 grid:'M4 3h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM15 3h5q1 0 1 1v5q0 1-1 1h-5q-1 0-1-1V4q0-1 1-1ZM4 14h5q1 0 1 1v5q0 1-1 1H4q-1 0-1-1v-5q0-1 1-1ZM15 14h5q1 0 1 1v5q0 1-1 1h-5q-1 0-1-1v-5q0-1 1-1Z',
 funil:'M3 4h18v2l-7 8v5l-4 2v-7L3 6Z',app:'M8 2h8q2 0 2 2v16q0 2-2 2H8q-2 0-2-2V4q0-2 2-2M11 18h2',
 refresh:'M3 11a9 9 0 0 1 15.4-5.4L21 8m0-5v5h-5M21 13a9 9 0 0 1-15.4 5.4L3 16m0 5v-5h5',
 database:'M4 6a8 3 0 1 1 16 0 8 3 0 1 1-16 0M4 6v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0',
 calendar:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7 3v4m10-4v4M3 10h18',
 down:'m6 9 6 6 6-6', export:'M12 3v12m-5-5 5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4',info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v5m0-9v.4',
 money:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v12m3-9.5c-3-2-6-.5-6 1.3 0 3 6 1.4 6 4.3 0 2-3 3.2-6 1.5',
 bag:'M4 7h16l1 13q0 1-1 1H4q-1 0-1-1L4 7ZM8 9V6a4 4 0 0 1 8 0v3',
 ads:'M3 9v6h5l11 5V4L8 9H3M8 9v6m-2 0 1 6h4l-1-5M22 11v2',
 ticket:'M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4V5Zm12 3v1m0 3v1m0 3v.5',
 new:'M14 21v-1a6 5 0 0 0-12 0v1M12 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M16 11h6m-3-3v6',
 users:'M15 21v-1a6 5 0 0 0-13 0v1M12.5 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M16 4a4 4 0 0 1 0 7m1 4a5 5 0 0 1 5 5v1',
 gift:'M3 9h18v4H3zM5 13v8h14v-8m-7-4v12M12 9C4 9 3 3 7 3q3 0 5 6c8 0 9-6 5-6q-3 0-5 6',
 up:'M4 17l6-6 4 4 7-9m-7 0h7v7', arrow:'M5 12h14m-6-6 6 6-6 6', ne:'M6 18 18 6M6 6h12v12',right:'m9 6 6 6-6 6',left:'m15 6-6 6 6 6',
 globe:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2a5 10 0 1 0 0 20 5 10 0 1 0 0-20',
 center:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 2v4m0 12v4M2 12h4m12 0h4M13 12a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
 close:'m6 6 12 12M6 18 18 6',activity:'M2 12h5l3-9 4 18 3-9h5',music:'M9 17V6l12-3v12M9 17a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0M21 15a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0M9 10l12-3',
 star:'M12 2l3 6.5L22 10l-5 5 1 7-6-3.6L6 22l1-7-5-5 7-1.5Z',
 bell:'M5 11v-1a7 7 0 1 1 14 0v1q0 4 2 6H3q2-2 2-6m4 9a4 4 0 0 0 6 0',
 check:'M4 12l5 5L20 6', clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
 layers:'m2 7 10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5',
 lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v2'
}
export const icon=(id,size=17)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[id]}"/></svg>`
export const $=selector=>document.querySelector(selector)
export const num=x=>x==null?'—':x.toLocaleString('pt-BR')
export const money=v=>v==null?'—':'US$ '+(v/100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})
export const dec=(v,n=1)=>v.toLocaleString('pt-BR',{minimumFractionDigits:n,maximumFractionDigits:n})
export function pct(a,b){
 if(!b||a==null)return '—'
 const v=100*a/b
 if(v>0&&v<.01)return '<0,01%'
 if(v>99.99&&v<100)return '>99,99%'
 return dec(v,(v>0&&v<1)||(v>99&&v<100)?2:1)+'%'
}
export const country=code=>code?new Intl.DisplayNames(['pt-BR'],{type:'region'}).of(code):'País não informado'
export const dayISO=ms=>new Date(ms-10800000).toISOString().slice(0,10)
export const time=(ms,sec=false)=>new Date(+new Date(ms)-10800000).toISOString().slice(11,sec?19:16)
export const date=x=>x.slice(8,10)+'/'+x.slice(5,7)
export const stamp=iso=>date(dayISO(+new Date(iso)))+' às '+time(iso)
export const labels={frente:'Música personalizada',musicaApp:'Música no app',oferta:'Oferta do funil',assinatura:'Assinatura Premium',renovacao:'Renovação',video:'Vídeo no app',estilo:'Estilo extra no app',livro:'Livro no app',pos:'Upsell pós-assinatura'}
export const metric=(i,label,value,sub='',action='')=>`<${action?'button':'div'} class="metric" ${action?'data-action="'+action+'"':''}>
<span>${icon(i)}${label}</span><strong>${value}</strong>${sub?' <small>'+sub+'</small>':''}</${action?'button':'div'}>`
export const heading=(title,action='',txt='Ver tudo')=>`<div class="head"><h2>${title}</h2>${action?`<button class="link" data-action="${action}">${txt} ${icon('right',14)}</button>`:''}</div>`
export const row=(label,value)=>`<div class="line"><span>${label}</span><b>${value}</b></div>`
export const note=(str)=>`<p class="note">${str}</p>`
export const list=(items)=>items.map(([a,b])=>row(a,b)).join('')
export const empty=msg=>`<div class="empty">${msg}</div>`
export const stampInfo=(v)=>v?stamp(v):'Pendente'
export const safe=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
