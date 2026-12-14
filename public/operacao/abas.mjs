import {money,num,pct,dayISO,date,icon,metric,heading,note,row,empty,list,labels,stamp,safe} from './ui.mjs'
import {transicoes} from './etapas.mjs'
const bar=(title,n,total,info='')=>`<div class="progress"><div class="line"><span>${title}</span><b>${num(n)} <small>${info||pct(n,total)}</small></b></div>
<div class="track"><i style="width:${total?Math.min(100,100*n/total):0}%"></i></div></div>`
const sum=(rows,key)=>rows.reduce((n,r)=>n+r[key],0)
const cap=(text)=>`<div class="cap">${text}</div>`
function etapasQuiz(m) {
 const q=m.quiz
 const title=heading('Passagem pelo quiz','quiz','Atualizar etapas')
 if(!q)return title+empty('Sem leitura do quiz para as datas escolhidas.')+
   note('Os pedidos e assinaturas do admin continuam disponíveis. Abra o painel V3 e importe o resumo de etapas.')+
   `<button data-action="quiz" class="btn">Importar resumo ${icon('arrow')}</button>`
 const v=q.valores
 const mesmaData=m.periodo.de===q.de&&m.periodo.ate===q.ate
 const intervalo=q.de===q.ate?date(q.de):date(q.de)+' a '+date(q.ate)
 const exata=!!q.passagens
 const trans=transicoes(q)
 const foco=exata?trans.slice(2,21).filter(x=>x.perda>0).sort((a,b)=>b.perda-a.perda)[0]:null
 const pagos=sum(m.funil.serie,'pagos')
 const diferenca=mesmaData&&pagos!==v[20]&&q.fuso==='Brasília'
 const aviso=diferenca?note('O quiz marcou compra em '+num(v[20])+' sessões. O admin registrou '+num(pagos)+' pedidos V3 pagos neste período. '+(m.funil.serie[0]?.dia>q.de?'O primeiro pedido V3 deste intervalo no admin é de '+date(m.funil.serie[0].dia)+'. ':'')+'A conversão em assinatura usa os pedidos pagos do admin.'):''
 const linhas=trans.map(({id,nome,tipo,n,base,avanco,perda:diferenca,juntos},i)=>{
   const cls=diferenca>0&&diferenca/base>=.3?'baixa':''
   const cab=({0:'Entrada e perguntas',8:'Letra e contato',11:'Prévia e oferta',18:'Pagamento',21:'Assinatura e aplicativo'})[i]
   return `${cab?cap(cab):''}<div class="stage ${tipo||''}" title="${base!=null && juntos!=null ? num(juntos)+' de '+num(base)+' avançaram na mesma sessão' : nome}">
   <span>${nome}${tipo==='extra'?' <small>Paralela</small>':''}</span><b>${num(n)}</b>
   <div class="track"><i style="width:${v[0]?Math.min(100,n*100/v[0]):0}%"></i></div>
   <span class="${cls}">${tipo==='extra'?'—':pct(avanco,base)}</span><span class="drop ${cls}">${tipo==='extra'||diferenca===null?'—':diferenca<0?'+'+num(-diferenca):diferenca?'−'+num(diferenca):'0'}</span></div>`
 }).join('')
 return title+`<p class="quiz-info">${mesmaData?'':'Recorte disponível · '}<b>${intervalo}</b> · ${safe(q.fuso)} · ${q.conectado?'Supabase':'Leitura de '+stamp(q.atualizado)}</p>
 <div class="quiz-summary">${metric('users','Visitas',num(v[0]))}${metric('funil','Inícios',num(v[1]))}${metric('bag','Compras no quiz',num(v[20]))}${metric('up','Compras / inícios',pct(v[20],v[1]))}</div>
 ${aviso}
 ${foco?`<div class="focus"><b>Maior queda registrada após o início</b><div>${num(foco.avanco)} de ${num(foco.base)} avançaram para “${foco.nome}” (${pct(foco.avanco,foco.base)}).</div></div>`:''}
 <div class="stage stage-top"><span>Etapa</span><span>Sessões</span><span>Alcance</span><span>${exata?'Passagem':'Proporção'}</span><span>${exata?'Perda':'Variação'}</span></div>
 ${linhas}
 ${note((exata?'Passagem mede quem registrou as duas etapas na mesma sessão, na ordem indicada. A perda pode incluir eventos ausentes ou fora de ordem.':'A leitura contém apenas totais por etapa. A proporção usa a contagem anterior, sem parear sessões.')+' As barras usam visitas como base. Etapas paralelas ficam fora da sequência. O clique para abrir o app não confirma acesso.')}`
}
function comparar(m,uso=false){
 const {geral,porFunil}=m.funil
 if(!geral||!porFunil?.length)return ''
 const lista=[...porFunil,geral]
 const medido=m.app.ativacao.inicio
 const taxa=(x,key)=>!medido?'—':num(x[key])
 return `<article class="card pad compare">
 ${heading(uso?'Ativação por funil':'Música → assinatura por funil')}
 <table><thead><tr><th>Funil</th><th>Compradores</th>${uso?'<th>Acessos</th><th>Notif.</th>':'<th>Pagantes</th><th>Taxa</th>'}</tr></thead>
 <tbody>${lista.map(x=>`<tr><td>${x.grupo}</td><td>${num(x.compradores)}</td>${uso?`<td>${taxa(x,'acessos')}</td><td>${taxa(x,'permitiram')}</td>`:`<td>${num(x.assinantes)}</td><td>${pct(x.assinantes,x.compradores)}</td>`}</tr>`).join('')}</tbody></table>
 ${note('Cada comprador conta uma vez no total LATAM, mesmo que tenha comprado em mais de um funil. '+(uso?'Acessos e permissões observados após o pedido.':'Pagantes são compradores que fizeram a primeira assinatura paga depois do pedido da música.'))}
 </article>`
}
export function funil(m){
 const f=m.funil,c=f.coorte,quant=sum(f.serie,'pedidos'),pagos=sum(f.serie,'pagos')
 const series=m.periodo.datas.map(d=>f.serie.find(s=>s.dia===d)||{dia:d,pedidos:0,pagos:0,valor:0})
 return `<section class="card four">
 ${metric('music','Pedidos no V3',num(quant),'Com e sem pagamento')}
 ${metric('bag','Músicas pagas',num(pagos),pct(pagos,quant)+' dos pedidos')}
 ${metric('new','Compradores únicos',num(c.compradores),'Por e-mail do pedido')}
 ${metric('up','Música → assinatura',pct(c.assinantes,c.compradores),num(c.assinantes)+' com 1º pagamento','coorte')}
 </section>
 <section class="dual">
 <article class="card pad stages">${etapasQuiz(m)}</article>
 <div class="stack">
 <article class="card pad">
 ${heading('Depois da compra')}
 ${note('Compradores do quiz V3 no período, acompanhados até agora.')}
 ${bar('Compraram a música',c.compradores,c.compradores)}
 ${bar('Têm senha no aplicativo',c.com_senha,c.compradores)}
 ${bar('Iniciaram o teste grátis',c.testes,c.compradores)}
 ${bar('Viraram assinantes pagos',c.assinantes,c.compradores)}
 ${row('Pagaram em até 7 dias',num(c.ate7))}
 ${row('Já eram assinantes pagos',num(c.ja_assinavam))}
 ${note('Uma pessoa pode aparecer em mais de um grupo. A primeira cobrança do teste entra como assinatura paga. Compras recentes ainda podem converter.')}
 </article>
 ${comparar(m)}
 <article class="card pad">${heading('Origem dos pedidos')}
 ${f.canais.length?`<table><thead><tr><th>Fonte</th><th>Pedidos</th><th>Pagos</th><th>Taxa</th></tr></thead><tbody>${f.canais.map(x=>`<tr><td>${x.canal}</td><td>${num(x.pedidos)}</td><td>${num(x.pagos)}</td><td>${pct(x.pagos,x.pedidos)}</td></tr>`).join('')}</tbody></table>`:empty('Sem pedidos nesta janela.')}
 ${note('Fonte informada na UTM do pedido. A taxa divide pedidos pagos por pedidos criados.')}
 </article>
 <article class="card pad">${heading('Vendas do V3 por dia')}
 <div class="tablebox"><table><thead><tr><th>Dia</th><th>Pedidos</th><th>Pagos</th><th>Front</th></tr></thead><tbody>
 ${series.reverse().map(x=>`<tr><td>${date(x.dia)}</td><td>${num(x.pedidos)}</td><td>${num(x.pagos)}</td><td>${money(Math.round(x.valor*100))}</td></tr>`).join('')}
 </tbody></table></div></article>
 </div></section>`
}

export function aplicativo(m){
 const a=m.app,c=a.contas,u=a.acessos,co=m.funil.geral||m.funil.coorte
 const inicio=a.ativacao.inicio?+new Date(a.ativacao.inicio):null
 const medido=inicio&&inicio<m.periodo.limite
 const visivel=v=>medido?num(v):'—'
 const incerto=u.indefinidos_plano?note(num(u.indefinidos_plano)+' contas ativas tiveram acesso Premium sem informação suficiente para distinguir pagamento e teste.') : ''
 const valores=['musicaApp','video','estilo','livro','assinatura','renovacao','pos']
 const conta=valores.reduce((s,k)=>s+(m.grupos[k]?.valor||0),0)
 const completo=medido&&inicio<=m.periodo.inicio
 const dias=m.periodo.datas.map(d=>a.uso.find(x=>x.dia===d)||{dia:d,ativos:0,pagos:0,testes:0,livres:0,permitiram:0})
 return `<section class="card four">
 ${metric('users','Usuários únicos',visivel(u.ativos),medido?'Com acesso no período':'Aguardando coleta','uso')}
 ${metric('star','Premium ativo',num(c.premium),'Agora · '+num(c.testes)+' em teste','assinantes')}
 ${metric('new','Compradores com senha',pct(co.com_senha,co.compradores),num(co.com_senha)+' de '+num(co.compradores)+' na LATAM')}
 ${metric('money','Receita de app e planos',money(conta),'No período')}
 </section>
 <section class="dual">
 <div class="stack">
 <article class="card pad">${heading('Acessos por dia','uso','Como medimos')}
 ${medido?`<div class="tablebox"><table><thead><tr><th>Dia</th><th>Ativos</th><th>Pagos</th><th>Teste</th><th>Livres</th></tr></thead><tbody>${dias.filter(x=>x.dia>=dayISO(inicio)).reverse().map(x=>`<tr><td>${date(x.dia)}</td><td>${num(x.ativos)}</td><td>${num(x.pagos)}</td><td>${num(x.testes)}</td><td>${num(x.livres)}</td></tr>`).join('')}</tbody></table></div>${note('Cada conta aparece uma vez por dia. Assinatura considerada no último acesso do dia.')+incerto}`:
 `<div class="waiting">${icon('activity',28)}<h3>Sem histórico de acessos</h3>${note('O app ainda não registrou aberturas neste período. A primeira leitura vai separar assinantes pagos, pessoas em teste e usuários sem plano.')}</div>`}
 ${medido&&!completo?note('Coleta parcial desde '+stamp(a.ativacao.inicio)+'.'):''}
 </article>
 <article class="card pad">${heading('Da música ao aplicativo')}
 ${bar('Compradores únicos da LATAM',co.compradores,co.compradores)}
 ${bar('Têm senha cadastrada',co.com_senha,co.compradores)}
 ${inicio?bar('Acessaram após o pedido',co.acessos,co.compradores)+bar('Permitiram notificações',co.permitiram,co.compradores):row('Acessaram após o pedido','—')+row('Permitiram notificações','—')}
 ${note('Compradores do período acompanhados até agora pelo e-mail. '+(inicio?'Acessos observados desde '+stamp(a.ativacao.inicio)+'.':'Criar a senha não comprova que a pessoa abriu o app.'))}</article>
 ${comparar(m,true)}
 <article class="card pad">${heading('Permissões de notificação')}
 ${list([['Permitiram',visivel(u.permitiram)],['Negaram',visivel(u.recusaram)],['Sem decisão',visivel(u.indefinidos)],['Sem suporte ou leitura',visivel(u.ativos-u.permitiram-u.recusaram-u.indefinidos)],['Push inscrito no aparelho',visivel(u.push)]])}
 ${note('Estado do último acesso da pessoa no período. A permissão do navegador e a inscrição para receber push são medidas separadamente.')}
 </article></div>
 <div class="stack"><article class="card pad">
 ${heading('Contas do aplicativo')}
 <div class="bank"><div><strong class="big">${num(c.total)}</strong>${note('Contas agora')}</div><div><strong class="big">${num(c.com_senha)}</strong>${note('Com senha')}</div><div><strong class="big">${num(c.pagos)}</strong>${note('Premium pago')}</div></div>
 ${c.premium>c.pagos+c.testes?row('Premium sem cobrança identificada',num(c.premium-c.pagos-c.testes)):''}
 ${list([['Plano semanal',c.semanal],['Plano mensal',c.mensal],['Plano trimestral',c.trimestral],['Sem plano identificado',c.premium-c.semanal-c.mensal-c.trimestral]])}
 ${note('Planos ativos agora, incluindo quem está no teste. O filtro de data vale para movimentos e acessos.')}
 </article>
 <article class="card pad">${heading('Assinaturas no período')}
 ${list([['Novos pagantes',a.novos],['Testes grátis iniciados',a.testes],['Primeira cobrança após teste',a.convertidos],['Renovações',m.grupos.renovacao?.n||0],['Cancelamentos registrados',a.cancelamentos]])}</article>
 <article class="card pad">${heading('Compras e assinaturas')}
 ${valores.map(k=>row(labels[k]+' <small>· '+(m.grupos[k]?.n||0)+'</small>',money(m.grupos[k]?.valor||0))).join('')}
 ${row('Pedidos incluídos no Premium',a.inclusas)}
 </article></div></section>`
}
