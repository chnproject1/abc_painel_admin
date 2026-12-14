import {num,dec,money,pct,country,dayISO,date,time,stamp,icon,labels,metric,heading,row,note,empty} from './ui.mjs'
export const gasto=m=>m.midia.gastos.every(v=>v!=null)?m.midia.gastos.reduce((s,v)=>s+v,0):null
const dif=(n,p)=>{
 if(!p)return n?'Sem base anterior':'Sem movimentação'
 const d=(n/p-1)*100
 return `<span class="dif ${d<0?'neg':''}">${d!==0?icon('ne',14):''}${dec(Math.abs(d))}%</span> <span>vs. período anterior</span>`
}
const cores=['#b08bff','#7069fb','#ec95fa','#6bd7df','#94bcff','#fdc498','#51cf9c','#e483a9','#8aceff','#c5c3fa']
export function composicao(m){
 const partes=Object.entries(m.grupos).sort((a,b)=>b[1].valor-a[1].valor)
 return partes.length?`<div class="faixa">${partes.map(([,x],i)=>`<i style="width:${100*x.valor/m.atual.valor}%;background:${cores[i]}"></i>`).join('')}</div>
 ${partes.map(([k,v],i)=>row(`<i class="dot" style="background:${cores[i]}"></i>${labels[k]} <small>· ${num(v.n)}</small>`,money(v.valor))).join('')}`:empty('Nenhuma venda neste período.')
}
export function vendas(m,limite=6){
 return m.recentes.slice(0,limite).map(x=>`<div class="sale">
 <span class="disc ${x.tipo}">${icon(x.tipo==='frente'?'music':x.tipo==='assinatura'?'star':x.tipo==='renovacao'?'refresh':'layers',18)}</span>
 <div><b>${labels[x.tipo]}</b><small>${country(x.pais)}</small></div>
 <div><b>${money(x.valor)}</b><small>${date(dayISO(x.t))} · ${time(x.t)}</small></div></div>`).join('')||empty('Nenhuma venda neste período.')
}
export function paises(m){
 return m.paises.map((p,i)=>`<div class="ranking"><span class="iso">${p.codigo||'—'}</span><div><div><b>${country(p.codigo)}</b><small>${num(p.n)} ${p.n===1?'venda':'vendas'}</small><b>${money(p.valor)}</b></div>
 <div class="track"><i style="width:${100*p.n/m.paises[0].n}%"></i></div></div></div>`).join('')||empty('Nenhuma venda neste período.')
}
function activity(m){
 const max=Math.max(1,...m.ritmo),r=m.periodo
 return `<div class="pulse"><div class="head"><h3>${icon('activity',16)} Atividade de vendas</h3>
 <span>${r.dias===1?'24 horas':r.dias+' dias'}</span></div>
 <div class="ticks" aria-label="Intensidade de vendas">${m.ritmo.map((v,i)=>{
   const t=r.inicio+i*r.dias*86400000/84
   return `<i style="--power:${v?.35+.65*Math.sqrt(v/max):0}" title="${date(dayISO(t))} às ${time(t)} · ${t>=r.limite?'Ainda sem leitura':v+(v===1?' venda':' vendas')}"></i>`
 }).join('')}</div></div>`
}
export function macro(m){
 const a=m.atual,sp=gasto(m),app=m.app,roas=sp?dec(a.valor/sp,2)+'x':'—',ticket=a.n?money(a.valor/a.n):'—'
 const todos=m.funil.geral||m.funil.coorte
 const pais=m.paises.filter(p=>p.codigo).length
 const ultima=m.midia.atualizado?'UTMify · '+stamp(m.midia.atualizado):'UTMify'
 return `<section class="main-grid">
  <article class="card hero">
    <div class="hero-top">
      <div><button class="eyebrow" data-action="receita">Faturamento bruto ${icon('info',15)}</button>
      <div class="amount"><span>US$</span> ${money(a.valor).slice(4)}</div>
      <div class="compar">${dif(a.valor,m.anterior.valor)}</div></div>
      <div class="roas"><button data-action="midia">ROAS ${icon('ne',13)}</button><strong>${roas}</strong></div>
    </div>
    <div class="metric-grid">
      ${metric('ads','Gasto com anúncios',money(sp),sp==null?'Conferir UTMify':ultima,'midia')}
      ${metric('bag','Vendas',num(a.n),num(m.grupos.frente?.n||0)+' no front','lista')}
      ${metric('ticket','Ticket médio',ticket,'Por venda','receita')}
      ${metric('new','Novos assinantes',num(app.novos),'Primeiro pagamento','assinantes')}
      ${metric('gift','Testes grátis',num(app.testes),'Iniciados','assinantes')}
      ${metric('up','Upsell pós-assinatura',num(app.pos.n),app.pos.n?money(app.pos.valor):'Sem registro','pos')}
    </div>
    ${activity(m)}
  </article>
  <article class="card planet">
    <div class="head"><h2>Vendas por país</h2><button class="link" data-action="paises">Ver ranking ${icon('right',15)}</button></div>
    <div class="orbit">
     <canvas tabindex="0" aria-label="Globo de vendas. Arraste ou use as setas para girar e Home para centralizar."></canvas>
     <button hidden class="tag" data-action="paises"></button>
    </div>
    <button class="iconbtn center" data-recenter aria-label="Centralizar nas Américas" title="Centralizar nas Américas">${icon('center',18)}</button>
    <div class="globe-bottom">
     <button class="iconbtn" data-rotate="-1" aria-label="País anterior">${icon('left')}</button>
     <button class="countries" data-action="paises">${icon('globe',16)} ${pais===1?'1 país com vendas':pais+' países com vendas'}</button>
     <button class="iconbtn" data-rotate="1" aria-label="Próximo país">${icon('right')}</button>
    </div>
  </article>
 </section>
 <section class="lower">
  <article class="card pad chart">
    <div class="head"><h2>Evolução ${m.periodo.dias===1?'por hora':'diária'}</h2>
      <div class="switch small"><button data-chart="receita">Receita</button><button data-chart="vendas">Vendas</button></div>
    </div>
    <div id="plot"></div>
    <div class="totals"><div><small>Após anúncios</small><b>${money(sp===null?null:a.valor-sp)}</b></div><div><small>Custo por venda</small><b>${money(sp==null||!a.n?null:sp/a.n)}</b></div>
    <div><small>Ofertas do funil</small><b>${money(m.grupos.oferta?.valor||0)}</b></div></div>
  </article>
  <article class="card pad feed">${heading('Últimas vendas','lista','Ver todas')}${vendas(m,5)}</article>
  <article class="card pad">${heading('Composição da receita','receita','Detalhes')}${composicao(m)}</article>
  <article class="card pad">${heading('Música → assinatura','funil','Ver funil')}<strong class="big">${pct(m.funil.coorte.assinantes,m.funil.coorte.compradores)}</strong>
    ${note(`${m.funil.coorte.assinantes} de ${m.funil.coorte.compradores} compradores do quiz V3 fizeram o primeiro pagamento do abcPremium após a compra.`)}
    ${row('Têm senha do app · V3',num(m.funil.coorte.com_senha))}${row('Iniciaram um teste · V3',num(m.funil.coorte.testes))}
    ${row('Todos os funis LATAM',num(todos.assinantes)+' de '+num(todos.compradores)+' · '+pct(todos.assinantes,todos.compradores))}</article>
 </section>`
}

function curva(pts) {
 return pts.map(([x,y],i)=>{
   if(!i)return `M${x},${y}`
   const [u,v]=pts[i-1], d=(x-u)*.4
   return ` C${u+d} ${v} ${x-d} ${y} ${x} ${y}`
 }).join('')
}
export function grafico(m,mode){
 document.querySelectorAll('[data-chart]').forEach(el=>el.setAttribute('aria-pressed',el.dataset.chart===mode))
 const rec=mode==='receita',hoje=m.periodo.dias===1
 const midia=rec&&!hoje&&m.midia.gastos.every(v=>v!=null)
 const all=m.serie.map((s,i)=>({label:hoje?time(s.t):date(dayISO(s.t)),a:s.t<m.periodo.limite?(rec?s.valor:s.n):null,
 b:midia?m.midia.gastos[i]:s.t<m.periodo.limite?(rec?s.anterior:s.nAnterior):null}))
 const view=document.querySelector('#plot')
 const labelA=rec?'Faturamento':'Vendas',labelB=midia?'Gasto com anúncios':'Período anterior'
 const fmt=rec?money:num
 const w=640,h=180,dx=w/(all.length-1),max=Math.max(1,...all.flatMap(x=>[x.a,x.b]))
 const factor=Math.pow(10,Math.floor(Math.log10(max/4)))
 const step=Math.max(rec?100:1,Math.ceil(Math.ceil(max/4/factor)*factor))
 const y=v=>h-h*v/(step*4)
 const serie=k=>all.map((s,i)=>[i*dx,s[k]===null?null:y(s[k])]).filter(p=>p[1]!=null)
 const p=serie('a'),q=serie('b')
 const line=(points,k)=>points.length?`<path d="${curva(points)}" class="trace ${k}" vector-effect="non-scaling-stroke"/>${points.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="${points.length>13?1.5:3.6}" class="spot ${k}"/>`).join('')}`:''
 const tickCount=Math.min(all.length,innerWidth<580?5:7)
 view.innerHTML=`<div class="legend"><span><i></i>${labelA}</span><span><i></i>${labelB}</span></div>
 <div class="graph" tabindex="0" role="group" aria-label="${labelA} e ${labelB}. Use as setas para consultar os valores.">
 ${[4,3,2,1,0].map((n,i)=>`<div class="guide" style="top:${25*i}%"><small>${num(rec?Math.round(step*n/100):Math.round(step*n))}</small></div>`).join('')}
 <svg viewBox="0 0 640 180" preserveAspectRatio="none" aria-hidden="true">
 <defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#9359ff" stop-opacity=".33"/><stop offset="1" stop-color="#9359ff" stop-opacity=".01"/></linearGradient></defs>
 ${p.length?`<path fill="url(#fill)" d="${curva(p)} L${p.at(-1)[0]} ${h} L0 ${h}Z"/>`:''}${line(q,'b')}${line(p,'a')}
 </svg>
 ${Array.from({length:tickCount},(_,i)=>Math.round(i*(all.length-1)/(tickCount-1))).map(i=>`<small class="axis" style="left:${100*i/(all.length-1)}%">${all[i].label}</small>`).join('')}
 <div class="guide-v" hidden></div><div class="hint" hidden></div>
 </div>`
 const g=view.querySelector('.graph'),hint=g.querySelector('.hint'),v=g.querySelector('.guide-v')
 let idx=0
 const show=i=>{
  idx=Math.max(0,Math.min(i,all.length-1))
  const s=all[idx]
  const x=g.clientWidth*idx/(all.length-1)
  hint.hidden=v.hidden=false
  hint.innerHTML=`<b>${s.label}</b><br>${labelA} · ${fmt(s.a)}<br>${labelB} · ${fmt(s.b)}`
  v.style.left=x+'px'
  hint.style.left=Math.max(-28,Math.min(g.clientWidth-hint.offsetWidth+10,x-hint.offsetWidth/2))+'px'
 }
 g.onpointermove=g.onpointerdown=e=>show(Math.round((e.clientX-g.getBoundingClientRect().left)*(all.length-1)/g.clientWidth))
 g.onpointerleave=g.onblur=()=>{v.hidden=hint.hidden=true}
 g.onfocus=()=>show(idx)
 g.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();show(idx+(e.key==='ArrowRight'?1:-1))}}
}
