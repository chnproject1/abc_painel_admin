import {$,icon,num,dec,money,dayISO,date,time,stamp,safe,row,note,list} from './ui.mjs'
import {macro,composicao,grafico,vendas,paises,gasto} from './macro.mjs'
import {globe} from './globo.mjs'
import {funil,aplicativo} from './abas.mjs'
import {relatorio} from './csv.mjs'
import {etapas,siteQuiz} from './etapas.mjs'
import {importarGastos,importarRelatorio} from './importar.mjs'

let dados,modelo,dispose,chart='receita',seq=0,tab,range='7',custom,controller,timer,quizDados=null
const dia=86400000,horario=()=>dayISO(Date.now())
const modal=$('#modal'),root=$('#view'),sync=$('#sync')
const fmtData=d=>Number(d.slice(-2))+' '+['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'][+d.slice(5,7)-1]
document.querySelectorAll('[data-i]').forEach(n=>n.outerHTML=icon(n.dataset.i))
// Em uma nova aba, começar com sete dias. Ao recarregar, manter a análise em andamento.
function guardarVisao(){
 try {sessionStorage.setItem('abc-latam-visao',JSON.stringify({chart,range,custom}))} catch {}
}
function restaurarVisao(){
 try {
  const v=JSON.parse(sessionStorage.getItem('abc-latam-visao')||'{}')
  if(v.chart==='vendas')chart=v.chart
  if(['hoje','ontem','7','30','mes'].includes(v.range))range=v.range
  if(v.range==='custom' && [v.custom?.de,v.custom?.ate].every(d=>/^20\d\d-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d)&&
      v.custom.de<=v.custom.ate&&v.custom.ate<=horario()&&Date.parse(v.custom.ate)-Date.parse(v.custom.de)<=91*dia){
    custom={de:v.custom.de,ate:v.custom.ate};range='custom'
  }
 }catch{}
}
function datas(){
 if(range==='custom')return custom
 const fim=Date.now()-(range==='ontem'?dia:0)
 const ate=dayISO(fim)
 const de=range==='mes'?ate.slice(0,8)+'01':dayISO(fim-((+range||1)-1)*dia)
 return {de,ate}
}
function periodo(){
 const {de,ate}=datas()
 $('#data').textContent=(de===ate?fmtData(ate):fmtData(de)+' – '+fmtData(ate))+', '+ate.slice(0,4)
 document.querySelectorAll('[data-range]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.range===range)))
}
function toast(s){
 clearTimeout(timer);$('#toast').textContent=s;$('#toast').className='show'
 timer=setTimeout(()=>$('#toast').className='',3800)
}
function stored(k){try{return JSON.parse(localStorage.getItem('abc-latam-'+k))||{}}catch{return {}}}
function persist(k,o){localStorage.setItem('abc-latam-'+k,JSON.stringify(o))}
function mesclar(m){
 const gastos=stored('midia'),q=Object.values(stored('quiz'))
 const base=m.periodo
 const midia={...m.midia}
 midia.gastos=base.datas.map((d,i)=>{
  const v=gastos[d]
  if(v&&Number.isSafeInteger(v.centavos)&&v.centavos>=0&&(!m.midia.atualizado||Date.parse(v.em)>Date.parse(m.midia.atualizado)||m.midia.gastos[i]==null)){
   if(!midia.atualizado||Date.parse(v.em)>Date.parse(midia.atualizado))midia.atualizado=v.em
   return v.centavos
  }
  return midia.gastos[i]
 })
 const quiz=[...q,m.quiz,quizDados].filter(x=>x&&x.de>=base.de&&x.ate<=base.ate&&x.valores?.length===etapas.length&&x.valores.every(Number.isSafeInteger)&&Number.isFinite(Date.parse(x.atualizado)))
   .sort((a,b)=>Number(b.de===base.de&&b.ate===base.ate)-Number(a.de===base.de&&a.ate===base.ate)||b.ate.localeCompare(a.ate)||a.de.localeCompare(b.de)||Date.parse(b.atualizado)-Date.parse(a.atualizado))[0]
 return {...m,midia,quiz}
}
const rotas={macro:['Visão geral',macro],funil:['Funil de aquisição',funil],app:['Aplicativo',aplicativo]}
function aba(){
 const hash=location.hash.slice(1)
 tab=Object.hasOwn(rotas,hash)?hash:'macro'
 $('#titulo').textContent=rotas[tab][0]
 document.title=rotas[tab][0]+' · abcMusic LATAM'
 document.querySelectorAll('[data-tab]').forEach(b=>{if(b.dataset.tab===tab)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')})
 if(dados)draw()
 if(tab==='funil'&&dados&&!quizDados)carregarQuiz(seq)
}
function draw(){
 if(!dados)return
 modelo=mesclar(dados)
 const focused=root.contains(document.activeElement)?document.activeElement.dataset.action:null
 dispose?.();dispose=null
 root.innerHTML=rotas[tab][1](modelo)
 if(tab==='macro'){
   dispose=globe($('.planet'),modelo.paises)
   grafico(modelo,chart)
 }
 if(focused)root.querySelector('[data-action="'+focused+'"]')?.focus({preventScroll:true})
}
async function get(q,signal){
 const r=await fetch('/api/operacao?'+new URLSearchParams(q),{cache:'no-store',headers:{'X-ABC-Painel':'latam'},signal})
 if(!r.ok)throw Error([401,403].includes(r.status)?'Acesso restrito a administradores. Entre no admin para consultar.':r.status===400?'Escolha até 92 dias e confira as datas.':'Banco de pedidos indisponível. Verifique a conexão e tente de novo.')
 return r.json()
}
async function carregarQuiz(id){
 try{
  const {quiz,erro}=await get({...datas(),quiz:'1'},controller.signal)
  if(id!==seq)return
  if(quiz){quizDados=quiz;if(tab==='funil')draw()}
  if(erro&&tab==='funil')toast('Quiz indisponível. A data da última leitura aparece junto das etapas.')
 }catch(e){if(e.name!=='AbortError'&&tab==='funil')toast('Não foi possível atualizar o quiz.')}
}
async function carregar(manual=false){
 const id=++seq
 controller?.abort();controller=new AbortController()
 const d=datas()
 const novo=!dados||dados.periodo.de!==d.de||dados.periodo.ate!==d.ate
 if(novo){
   dados=modelo=null;dispose?.();dispose=null;quizDados=null
   root.innerHTML='<div class="loading"><span></span>Consultando a operação…</div>'
 }
 periodo()
 document.body.classList.add('busy')
 sync.textContent='Atualizando';sync.className=''
 try{
  const m=await get(d,controller.signal)
  if(id!==seq)return
  $('#alerta').innerHTML=''
  const anterior=dados
  dados=m
  const mudou=!anterior||m.atual.n!==anterior.atual.n||m.atual.valor!==anterior.atual.valor||
    JSON.stringify([m.grupos,m.app,m.funil,m.midia,m.quiz,m.serie,m.recentes])!==JSON.stringify([anterior.grupos,anterior.app,anterior.funil,anterior.midia,anterior.quiz,anterior.serie,anterior.recentes])
  if(mudou||manual)draw()
  else modelo.periodo=m.periodo
  sync.innerHTML='<span>Admin · </span>'+time(m.periodo.agora,true);sync.className='ok'
  if(manual)toast('Admin atualizado. Para importar anúncios ou quiz, abra Fontes e critérios.')
  if(tab==='funil')carregarQuiz(id)
 } catch(e) {
  if(id!==seq||e.name==='AbortError')return
  sync.textContent='Sem conexão';sync.className='error'
  $('#alerta').innerHTML=`<div class="warning">${safe(e.message)} ${dados?'Última leitura de '+stamp(dados.periodo.agora)+'.':''} <button class="link" data-action="atualizar">Tentar novamente</button></div>`
  if(!dados)root.innerHTML=''
 }finally{if(id===seq)document.body.classList.remove('busy')}
}
function show(title,html,size=''){
 $('#md-title').textContent=title;$('#conteudo').innerHTML=html
 modal.className=size;if(!modal.open)modal.showModal()
 modal.scrollTop=0
}
function intervalo(){
 const {de,ate}=datas(),max=horario()
 show('Escolher período',`<div class="options">${[['hoje','Hoje'],['ontem','Ontem'],['7','Últimos 7 dias'],['30','Últimos 30 dias'],['mes','Este mês']].map(([v,label])=>`<button class="btn" data-range="${v}">${label}</button>`).join('')}</div>
 <form id="datas"><div class="date-fields"><label>De<input type="date" name="de" value="${de}" max="${max}" min="2020-01-01" required></label>
 <label>Até<input type="date" name="ate" value="${ate}" max="${max}" min="2020-01-01" required></label></div>
 <p class="note">Até 92 dias, incluindo as duas datas. Horário de Brasília.</p><p role="alert" class="form-err"></p>
 <button class="btn primary">Aplicar período</button></form>`)
 periodo()
 $('#datas').onsubmit=e=>{
  e.preventDefault()
  const form=Object.fromEntries(new FormData(e.target))
  if(form.de>form.ate||Date.parse(form.ate)-Date.parse(form.de)>91*dia){$('.form-err').textContent='Escolha um intervalo válido de até 92 dias.';return}
  custom=form;selecionar('custom')
 }
}
function selecionar(valor){range=valor;guardarVisao();modal.close();carregar()}
const entrada=(action,label)=>`<button class="btn" data-action="${action}">${label} ${icon('arrow',15)}</button>`
function importar(tipo){
 const midia=tipo==='midia'
 const url=midia?modelo.midia.relatorio||'https://app.utmify.com.br/':siteQuiz
 const msg=midia?'Abra Relatórios no dashboard ESPANHOL. Selecione “Por dia”, todas as contas e produtos. Cole a tabela com os cabeçalhos DATA e GASTOS em USD, ou selecione o CSV.':'Para medir a passagem na mesma sessão, copie o resultado da consulta do quiz em JSON. Para ver apenas os totais, abra Funil no V3, selecione Anúncios e todas as campanhas, atualize e cole a página com Ctrl+A e Ctrl+C.'
 show(midia?'Atualizar gastos da UTMify':'Atualizar etapas do V3',`${note(msg)}
 <a class="link" href="${safe(url)}" target="_blank" rel="noreferrer">${midia?'Abrir UTMify':'Abrir quiz V3'} ${icon('ne',15)}</a>
 ${!midia&&modelo.consultaQuiz?'<a class="link" target="_blank" rel="noreferrer" href="'+safe(modelo.consultaQuiz)+'">Abrir consulta no Supabase '+icon('ne',15)+'</a>':''}
 <form id="importar"><textarea maxlength="300000" placeholder="Cole aqui o relatório" aria-label="Relatório" required></textarea>
 <input type="file" accept="${midia?'.csv,.tsv,.txt':'.json,.txt'}" aria-label="Selecionar relatório">
 ${note('Somente os totais e as datas serão guardados neste navegador. Novas leituras substituem as anteriores das mesmas datas.')}
 <p class="form-err" role="alert"></p><button class="btn primary">Conferir dados</button></form>`)
 const form=$('#importar'),area=form.querySelector('textarea')
 form.querySelector('input').onchange=async e=>{
  const file=e.target.files[0];if(!file)return
  if(file.size>300000){$('.form-err').textContent='Use um arquivo de até 300 KB.';return}
  area.value=await file.text();area.dispatchEvent(new Event('input'))
 }
 let pronto=false
 area.oninput=()=>{pronto=false;$('.form-err').textContent='';form.querySelector('button').textContent='Conferir dados'}
 form.onsubmit=e=>{
  e.preventDefault()
  try{
   const item=midia?importarGastos(area.value,horario()):importarRelatorio(area.value,horario())
   if(!pronto){
    pronto=true
    const dias=Object.keys(item).sort()
    const resumo=midia?dias.length+' dias · '+date(dias[0])+' a '+date(dias.at(-1))+' · '+money(Object.values(item).reduce((a,b)=>a+b,0)):item.length===1?date(item[0].de)+' a '+date(item[0].ate)+' · '+num(item[0].valores[0])+' visitas · '+num(item[0].valores[20])+' compras':item.length+' períodos com passagens por sessão · '+date(item.map(x=>x.de).sort()[0])+' a '+date(item.map(x=>x.ate).sort().at(-1))
    $('.form-err').textContent=resumo;form.querySelector('button').textContent='Salvar leitura';return
   }
   const todos=stored(tipo)
   if(midia)for(const [data,centavos] of Object.entries(item))todos[data]={centavos,em:new Date().toISOString()}
   else for(const q of item)todos[q.de+'_'+q.ate]=q
   persist(tipo,todos);modal.close();draw();toast('Leitura salva neste navegador.')
  }catch(err){$('.form-err').textContent=err.message}
 }
}
function abrir(action){
 const m=modelo,a=m?.app
 if(action==='fechar')return modal.close()
 if(action==='atualizar')return carregar(true)
 if(action==='periodo')return intervalo()
 if(!m)return toast('Aguarde a leitura do painel.')
 const spend=gasto(m),r=m.periodo
 const textoDeData=date(r.de)+' a '+date(r.ate)+' · Brasília'
 const ultimo=m.midia.atualizado?stamp(m.midia.atualizado):'Sem leitura'
 const statusQuiz=m.quiz?stamp(m.quiz.atualizado):'Sem leitura para estas datas'
 switch(action){
 case 'fontes':return show('Dados e critérios',`<h3>Origem dos indicadores</h3>
  ${list([['Admin abcMusic',stamp(r.agora)],['UTMify · ESPANHOL',ultimo],['Quiz V3',statusQuiz],['Acessos e notificações',a.ativacao.inicio?'Desde '+stamp(a.ativacao.inicio):'Aguardando coleta']])}
  ${note('Com a tela visível, os pedidos e eventos do admin são consultados a cada minuto. A mídia e o quiz importados mantêm o horário da leitura.')}
  <div class="options">${entrada('midia','Mídia')+entrada('quiz','Quiz V3')+entrada('uso','Uso do app')}</div>
  <h3>Operação LATAM</h3>${note('A Macro considera todos os funis da operação em espanhol, inclusive recuperações e app. O Funil acompanha a aquisição pelo quiz V3. Valores em dólares e datas de Brasília, exceto o resumo copiado da página do quiz V3, que usa a Cidade do México.')}
  ${note('O faturamento usa a data do pedido para a música e as ofertas do funil e a data do evento para o app. A hora do pedido pode anteceder a confirmação do pagamento. O período anterior tem a mesma duração e, se inclui hoje, termina no mesmo horário.')}
  ${note('As etapas usam sessões. O total LATAM deduplica as pessoas que compraram em mais de um funil. A conversão em assinante considera pessoas identificadas pelo mesmo e-mail e acompanha o primeiro pagamento até a última consulta. A lista de vendas não exibe nomes nem dados de contato.')}
  ${entrada('receita','Como somamos as vendas')}`)
 case 'receita':return show('Faturamento bruto',`<strong class="big">${money(m.atual.valor)}</strong>${note(textoDeData)}${composicao(m)}
  ${row('Cobranças positivas',num(m.atual.n))}${row('Ticket médio',m.atual.n?money(m.atual.valor/m.atual.n):'—')}
  ${row('Faturamento anterior',money(m.anterior.valor))}
  ${note('Cada compra paga, oferta cobrada à parte, assinatura ou renovação soma uma venda. Itens do mesmo checkout já estão no valor da música. Testes gratuitos e itens incluídos no plano não somam receita.')}
  ${note('Inclui contatos marcados como inválidos após o pagamento, conforme o admin. Valores brutos, sem conciliação de taxas, reembolsos ou estornos.')}`)
 case 'lista':return show('Últimas vendas',note(textoDeData+' · '+Math.min(60,m.atual.n)+' de '+num(m.atual.n)+' vendas. Horário do pedido ou do evento.')+vendas(m,60))
 case 'paises':return show('Vendas por país',note(textoDeData+' · País informado no pedido. Assinaturas sem país ficam fora dos marcadores.')+paises(m))
 case 'midia':return show('Mídia e retorno',`${note('UTMify · ESPANHOL · Última leitura '+ultimo+'.')}
  ${list([['Faturamento bruto',money(m.atual.valor)],['Anúncios',money(spend)],['Após anúncios',money(spend==null?null:m.atual.valor-spend)],['ROAS',spend?dec(m.atual.valor/spend,2)+'x':'—']])}
  ${note('ROAS é o faturamento bruto do admin dividido pelo gasto importado da UTMify. O saldo após anúncios ainda não desconta custos, tributos ou taxas.')}
  ${spend==null?note('Há dias sem dados. O painel não presume gasto zero.'):''}
  ${entrada('gastos','Atualizar pela UTMify')}<div class="tablebox">${r.datas.map((d,i)=>row(date(d),money(m.midia.gastos[i]))).reverse().join('')}</div>`)
 case 'coorte':{
   const c=m.funil.coorte
   return show('Da música à assinatura',note('Quiz V3 · '+textoDeData)+list([['Compradores únicos',num(c.compradores)],['Já tinham pago o plano',num(c.ja_assinavam)],['Iniciaram teste após o pedido',num(c.testes)],['Primeiro pagamento após o pedido',num(c.assinantes)],['Em até 7 dias',num(c.ate7)]])+note('A taxa divide os novos pagantes após o pedido pelos compradores únicos da música no V3. O painel considera o mesmo e-mail e acompanha o grupo até a consulta atual. Uma assinatura pode ser registrada em data posterior ao período da compra.'))
 }
 case 'assinantes':return show('Assinaturas e testes',list([['Primeira cobrança positiva',a.novos],['Testes iniciados',a.testes],['Primeiro pagamento após teste',a.convertidos],['Renovações',m.grupos.renovacao?.n||0],['Cancelamentos',a.cancelamentos]])+note('Cada pagante entra uma vez no histórico disponível. Uma assinatura com semana gratuita só vira paga quando houver a primeira cobrança positiva. A data é a do registro no admin.')+entrada('app','Ver aplicativo'))
 case 'pos':return show('Upsell pós-assinatura',row('Cobranças registradas',a.pos.n)+row('Receita',money(a.pos.valor))+note('Este indicador está reservado à oferta que será vendida após a assinatura. Para ativá-lo, o checkout deve registrar o pagamento confirmado como upsell_pos, com referência única. Ofertas da música e compras avulsas no aplicativo ficam separadas.'))
 case 'uso':return show('Como medimos o uso',note('Uma conta com sessão válida e aplicativo visível conta uma vez por dia. O perfil pago, em teste ou sem assinatura corresponde ao último acesso observado. O período inteiro também deduplica contas.')+note('A ativação após a compra exige uma abertura registrada depois do pedido da música. A permissão de notificação é consultada sem abrir um pedido de autorização. A inscrição push depende do suporte do aparelho e do aplicativo.')+note(a.ativacao.inicio?'Primeira abertura registrada em '+stamp(a.ativacao.inicio)+'.':'A coleta precisa estar publicada no admin e no app. Não é possível reconstruir acessos anteriores a partir do cadastro.'))
 case 'gastos':return importar('midia')
 case 'quiz':return importar('quiz')
 case 'app':case 'funil':modal.close();location.hash=action;return
 case 'exportar':return exportar(m)
 }
}
function exportar(m){
 const r=m.periodo,csv=relatorio(m,tab)
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8;'}))
 a.download='abcMusic-LATAM-'+tab+'-'+r.de+'_'+r.ate+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button')
 if(!b)return
 if(b.dataset.range)selecionar(b.dataset.range)
 if(b.dataset.action)abrir(b.dataset.action)
 if(b.dataset.chart){chart=b.dataset.chart;guardarVisao();grafico(modelo,chart)}
})
modal.onclick=e=>{if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close()}}
window.addEventListener('hashchange',()=>{aba();window.scrollTo(0,0)})
window.addEventListener('storage',e=>{if(e.key?.startsWith('abc-latam-'))draw()})
const atualizar=()=>{if(!document.hidden&&!modal.open&&!document.body.classList.contains('busy')&&(!dados||Date.now()-dados.periodo.agora>55000))carregar()}
setInterval(atualizar,60000)
document.addEventListener('visibilitychange',atualizar)
restaurarVisao();aba();carregar()
