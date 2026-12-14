import {dec, pct, dayISO, labels} from './ui.mjs'
import {transicoes} from './etapas.mjs'

function celula(v){
 const s=String(v??'')
 const neutro=/^\s*[=+@-]/.test(s)&&!/^-[0-9]+(?:,[0-9]+)?$/.test(s)?"'"+s:s
 return '"'+neutro.replaceAll('"','""')+'"'
}
export function relatorio(m,tab){
 const geral=m.funil.geral||m.funil.coorte
 const r=m.periodo,format=v=>v==null?'':(v/100).toFixed(2).replace('.',',')
 let linhas=[]
 if(tab==='macro'){
  linhas=[['Data BRT','Vendas','Faturamento USD','UTMify USD','Após anúncios USD','ROAS'],...r.datas.map((d,i)=>{
   const dias=m.serie.filter(x=>dayISO(x.t)===d),v=dias.reduce((s,x)=>s+x.valor,0),sp=m.midia.gastos[i]
   return [d,dias.reduce((s,x)=>s+x.n,0),format(v),format(sp),format(sp==null?null:v-sp),sp?dec(v/sp,2):'']
  }),[],['UTMify · última leitura',m.midia.atualizado??''],[],['País','Vendas','USD'],...m.paises.map(p=>[p.codigo||'Sem país',p.n,format(p.valor)]),[],['Produto','Vendas','USD'],...Object.entries(m.grupos).map(([k,v])=>[labels[k],v.n,format(v.valor)]),[],['Novos pagantes','Testes','Upsell pós-assinatura'],[m.app.novos,m.app.testes,m.app.pos.n]]
 }else if(tab==='funil'){
  const c=m.funil.coorte,q=m.quiz
  linhas=[['Data BRT','Pedidos V3','Pagos','Front USD'],...m.funil.serie.map(x=>[x.dia,x.pedidos,x.pagos,format(x.valor*100)]),[],['Compradores únicos','Pagantes posteriores','Testes','Com senha'],[c.compradores,c.assinantes,c.testes,c.com_senha]]
  linhas.push([],['Funil','Compradores únicos','Primeira assinatura paga','Teste','Já eram assinantes','Com senha'],...[...(m.funil.porFunil||[]),geral].map(c=>[c.grupo||'LATAM',c.compradores,c.assinantes,c.testes,c.ja_assinavam,c.com_senha]))
  if(q)linhas.push([],['Quiz',q.de,q.ate,q.fuso],['Etapa','Sessões','Base anterior',q.passagens?'Avançaram na mesma sessão':'Total da etapa',q.passagens?'Passagem':'Proporção',q.passagens?'Perda':'Variação'],...transicoes(q).map(x=>[x.nome,x.n,x.base??'',x.avanco??'',pct(x.avanco,x.base),x.perda??'']))
 }else{
  const a=m.app
  linhas=[['Dia BRT','Ativos','Pagos','Teste','Livres','Premium sem classificação','Permitiram','Negaram','Sem decisão','Push inscrito'],...r.datas.map(d=>{
    const x=a.uso.find(u=>u.dia===d)
    if(!x&&(!a.ativacao.inicio||d<dayISO(+new Date(a.ativacao.inicio))))return [d,...Array(9).fill('')]
    return [d,...['ativos','pagos','testes','livres','indefinidos_plano','permitiram','recusaram','indefinidos','push'].map(k=>x?.[k]??0)]
  }),[],['Contas agora','Com senha','Premium ativo','Novos pagantes','Testes','Cancelamentos'],[a.contas.total,a.contas.com_senha,a.contas.premium,a.novos,a.testes,a.cancelamentos],[],['Funil','Compradores','Com senha','Acessos após pedido','Permitiram notificações'],...[...(m.funil.porFunil||[]),geral].map(c=>[c.grupo||'LATAM',c.compradores,c.com_senha,a.ativacao.inicio?c.acessos:'',a.ativacao.inicio?c.permitiram:''])]
 }
 return linhas.map(arr=>arr.map(celula).join(';')).join('\r\n')
}
