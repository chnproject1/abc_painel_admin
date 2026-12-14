const DIA = 86400000
const BRT = 3 * 3600000
export const dataBR = ms => new Date(ms - BRT).toISOString().slice(0, 10)
export const iso = d => new Date(d).toISOString()

export function intervalo(params, agora = Date.now()) {
  const de = params.get('de') || dataBR(agora - 6 * DIA)
  const ate = params.get('ate') || dataBR(agora)
  const op = params.get('op') || 'es'
  const parse = x => Date.parse(x + 'T00:00:00-03:00')
  const inicio = parse(de), fim = parse(ate) + DIA
  const dias = (fim - inicio) / DIA
  if (![de, ate].every(x => /^20\d\d-\d\d-\d\d$/.test(x) && Number.isFinite(parse(x)) && dataBR(parse(x)) === x)
     || !(dias >= 1 && dias <= 92) || inicio > agora || ate > dataBR(agora) || !['es'].includes(op)) {
    throw new RangeError('Escolha um intervalo válido de até 92 dias, sem incluir datas futuras.')
  }
  // Mesmo horário no último dia comparado quando hoje está em andamento.
  const limite = Math.min(agora, fim)
  return {de, ate, op, dias, inicio, limite, antes:inicio - dias*DIA, corte:limite - dias*DIA,
    agora, moeda:'USD', datas:Array.from({length:dias},(_,i)=>dataBR(inicio+i*DIA))}
}

export const centavos = v => Math.round((Number(v) || 0) * 100)
const pais = code => /^[A-Z]{2}$/.test(code || '') ? code : null
const itens = s => s ? s.split(',').map(x=>x.trim()) : []

// O valor inicial já contém os bumps. A lista bruta preserva o preço único
// do combo4 e separa os extras pagos pelo app, que também geram AppEvento.
export function ofertas(p) {
  const produtos = itens(p.upsell), valores = itens(p.upsell_amount)
  if (p.upsell_status === 'pago' && produtos.length && produtos.length === valores.length &&
      valores.every(x=>/^\d+(\.\d+)?$/.test(x))) {
    return produtos.flatMap((produto,i)=>produto.endsWith('_app') ? [] : [centavos(valores[i])]).filter(v=>v>0)
  }
  const lista = []
  if (p.up1_status==='pago') lista.push(centavos(p.up1_valor))
  if (p.up2_status==='pago' && !produtos.includes('estilo_app')) lista.push(centavos(p.up2_valor))
  if (p.ds_status==='pago') lista.push(centavos(p.ds_valor))
  if (produtos.some(x=>/^(video_up|video_ds|combo4)(-teste)?$/.test(x))) lista.push(centavos(p.bump1_valor))
  return lista.filter(v=>v>0)
}

function vendas(pedidos,eventos) {
  const lista = []
  function incluir(t, valor, tipo, codigo) {
    if (valor>0) lista.push({t:+t, valor, tipo, pais:pais(codigo)})
  }
  for (const p of pedidos) {
    if (p.canal==='premium') continue
    incluir(p.t,centavos(p.valor),p.canal==='app'?'musicaApp':'frente',p.pais)
    for (const v of ofertas(p)) incluir(p.t,v,'oferta',p.pais)
  }
  for (const e of eventos) {
    const tipo = ({assinou:'assinatura',renovou:e.primeiro?'assinatura':'renovacao',video:'video',estilo:'estilo',libro:'livro',upsell_pos:'pos'})[e.tipo]
    if(tipo) incluir(e.t,centavos(e.valor),tipo,e.pais)
  }
  return lista.sort((a,b)=>b.t-a.t)
}

export function montar(r, {pedidos=[],eventos=[],coorte={},geral=coorte,porFunil=[],contas={},uso=[],acessos=[],ativacao={},serieFunil=[],canais=[]}) {
  const todas = vendas(pedidos,eventos)
  const intervaloAtual = x => x.t>=r.inicio && x.t<r.limite
  const lista = todas.filter(intervaloAtual)
  const anteriores = todas.filter(x=>x.t>=r.antes && x.t<r.corte)
  const numeros = registros=>({n:registros.length,valor:registros.reduce((s,x)=>s+x.valor,0)})
  const atual = numeros(lista)
  const grupos = {}
  const geo = {}
  const divisor = r.dias===1 ? 3600000 : DIA
  const serie = Array.from({length:r.dias===1?24:r.dias}, (_,i)=>({
    t:r.inicio+i*divisor, n:0,valor:0, anterior:0,nAnterior:0
  }))
  const ritmo = Array(84).fill(0)
  for (const x of lista) {
    const g = grupos[x.tipo] ||= {n:0,valor:0}
    g.n++; g.valor+=x.valor
    const p = geo[x.pais || 'XX'] ||= {codigo:x.pais,n:0,valor:0}
    p.n++; p.valor+=x.valor
    const ponto = serie[Math.floor((x.t-r.inicio)/divisor)]
    ponto.n++;ponto.valor+=x.valor
    ritmo[Math.floor((x.t-r.inicio)*ritmo.length/(r.dias*DIA))]++
  }
  for (const x of anteriores) {
    const ponto = serie[Math.floor((x.t-r.antes)/divisor)]
    ponto.anterior+=x.valor;ponto.nAnterior++
  }
  const ev = eventos.filter(intervaloAtual)
  const novos = ev.filter(e=>e.primeiro && e.valor>0).length
  const testes = ev.filter(e=>e.tipo==='assinou' && e.gratis).length
  const app = {
    contas,uso,acessos,ativacao,
    cancelamentos:ev.filter(e=>e.tipo==='cancelou').length,
    inclusas:pedidos.filter(p=>intervaloAtual(p)&&p.canal==='premium').length+
      ev.filter(e=>['video','estilo','libro'].includes(e.tipo) && !Number(e.valor)).length,
    novos,testes,
    pos:numeros(lista.filter(x=>x.tipo==='pos')),
    convertidos:ev.filter(e=>e.primeiro&&e.tinha_teste).length
  }
  return {periodo:r,atual,anterior:numeros(anteriores),grupos,ritmo,serie,
    paises:Object.values(geo).sort((a,b)=>b.n-a.n || b.valor-a.valor),recentes:lista.slice(0,60),
    funil:{coorte,geral,porFunil,serie:serieFunil,canais},app}
}
