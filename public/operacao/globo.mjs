import rows from './terra.js'
import {money,country,num,icon} from './ui.mjs'

const rad=Math.PI/180, tau=Math.PI*2
const pos={MX:[-102,23],CL:[-71,-31],EC:[-78,-1.4],US:[-99,39],CO:[-74,4.5],ES:[-3.5,40],PE:[-75,-10],CR:[-84,10],GT:[-90,15.6],HN:[-86,14.7],PR:[-66.4,18.2],SV:[-89,13.5],BR:[-53,-12],PA:[-80,8.6],DO:[-70,19],AR:[-64,-34],BO:[-64,-17],PY:[-58,-23],VE:[-66,8],UY:[-56,-33],NI:[-85,13],CU:[-79,22],CA:[-106,54],PT:[-8,39],FR:[2,46],IT:[12,42],GB:[-2,54],DE:[10,51],AU:[134,-25],FI:[26,63],NL:[5,52],BE:[4,50],CH:[8,47],IE:[-8,53],AT:[14,47],JP:[139,36],SE:[16,61],NO:[10,62],NZ:[175,-40],BZ:[-88,17],AD:[1,42],IL:[35,31],PH:[122,13],ZA:[24,-29],QA:[51,25]}
function vec(lon,lat) {const k=Math.cos(lat*rad);return [k*Math.sin(lon*rad),Math.sin(lat*rad),k*Math.cos(lon*rad)]}
const dots=rows.flatMap(([lat,n,off,indices])=>indices.map(i=>vec((i+off)*360/n-180,lat)))
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
export function globe(container,ranking) {
  const canvas=container.querySelector('canvas'), ctx=canvas.getContext('2d'), tag=container.querySelector('.tag')
  const places=ranking.filter(p=>pos[p.codigo]).map(p=>({...p,vec:vec(...pos[p.codigo])}))
  let w,h,x0,y0,r,scene,phi=-76,tilt=9,drag=null,id=0,shown=0,marks=[],target=null,cached=null
  let visible=true, disposed=false,active=0,last=0
  const center=()=>{target=[-76,9];select(0,false);start()}
  function select(i,focus=true){
    if(!places.length){tag.hidden=true;return}
    active=(i+places.length)%places.length
    const p=places[active]
    tag.innerHTML=`<span class="iso">${p.codigo}</span><div><b>${country(p.codigo)}</b><small>${num(p.n)} ${p.n===1?'venda':'vendas'}</small></div><strong>${money(p.valor)}</strong>`
    tag.title='Ver ranking de vendas por país'
    if(focus){
      const [a,b]=pos[p.codigo]
      target=[phi+((a-phi)%360+540)%360-180,clamp(b-8,-45,52)]
    }
    start()
  }
  function resize(){
    w=canvas.clientWidth;h=canvas.clientHeight
    if(!w||!h)return
    const d=Math.min(window.devicePixelRatio||1,2)
    canvas.width=Math.round(w*d);canvas.height=Math.round(h*d)
    ctx.setTransform(d,0,0,d,0,0)
    x0=w/2;y0=h*.5;r=Math.min(h*.452,w*.438)
    cached=null
    scene=document.createElement('canvas');scene.width=canvas.width;scene.height=canvas.height
    const s=scene.getContext('2d');s.scale(d,d)
    // Silhueta da esfera, luz atmosférica e uma pequena nuvem de estrelas fixas.
    for(let i=0;i<166;i++){
      const x=(Math.sin(i*571.17)*.5+.5)*w,y=(Math.cos(i*8713.1)*.5+.5)*h
      s.fillStyle='rgba(202,174,255,'+(.11+(i%6)*.055)+')'
      s.beginPath();s.arc(x,y,i%11===0?1:.55,0,tau);s.fill()
    }
    const fog=s.createRadialGradient(x0,y0,r*.8,x0,y0,r*1.47)
    ;[[0,'#351994'],[.24,'#7131edab'],[.35,'#7325fa4d'],[.62,'#6524c516'],[1,'#6026eb00']].forEach(([at,c])=>fog.addColorStop(at,c))
    s.fillStyle=fog;s.fillRect(0,0,w,h)
    const ball=s.createRadialGradient(x0,y0,0,x0,y0,r)
    ;[[0,'#110b28'],[.5,'#130b2c'],[.79,'#1b0c41'],[.935,'#351479'],[.975,'#6924cf'],[1,'#a36bff']].forEach(([at,c])=>ball.addColorStop(at,c))
    s.beginPath();s.arc(x0,y0,r,0,tau);s.fillStyle=ball;s.fill()
    s.shadowBlur=12;s.shadowColor='#9e52ff';s.strokeStyle='#be89ff';s.lineWidth=1.15;s.stroke()
    start()
  }
  function render(t){
    id=0
    if(disposed||!visible||!scene)return
    const dt=clamp(t-last,0,50);last=t
    if(target){
      const k=reduced.matches?1:1-Math.exp(-dt/100)
      phi+=(target[0]-phi)*k;tilt+=(target[1]-tilt)*k
      if(Math.abs(target[0]-phi)+Math.abs(target[1]-tilt)<.12){[phi,tilt]=target;target=null}
    }
    ctx.clearRect(0,0,w,h)
    if(cached&&cached.phi===phi&&cached.tilt===tilt){
      ctx.drawImage(cached.image,0,0,w,h)
    }else{
      ctx.drawImage(scene,0,0,w,h)
      const a=Math.cos(rad*phi),b=Math.sin(rad*phi),c=Math.cos(rad*tilt),d=Math.sin(rad*tilt)
      function project([X,Y,Z]){
        const q=Z*a+X*b
        return [x0+r*(X*a-Z*b),y0-r*(Y*c-q*d),q*c+Y*d]
      }
      // Projeção ortográfica. A densidade varia com a profundidade.
      const layers=Array.from({length:5},()=>new Path2D())
      for(const point of dots){
        const [x,y,z]=project(point)
        if(z<.058) continue
        const radius=r*.0063*(.55+.45*Math.sqrt(z))
        const layer=layers[Math.min(4,Math.floor(z*5))]
        layer.moveTo(x+radius,y);layer.arc(x,y,radius,0,tau)
      }
      layers.forEach((p,i)=>{ctx.fillStyle=['#773cdf','#9558ef','#af70fa','#c489ff','#d89fff'][i];ctx.fill(p)})
      marks=[]
      places.forEach((p,i)=>{
        const [x,y,z]=project(p.vec)
        if(z<.1)return
        marks.push({x,y,i})
      })
      // As marcações pulsam sobre a mesma projeção enquanto a esfera estiver parada.
      if(!drag&&!target){
        const image=cached?.image||document.createElement('canvas')
        image.width=canvas.width;image.height=canvas.height
        image.getContext('2d').drawImage(canvas,0,0)
        cached={phi,tilt,image}
      }else cached=null
    }
    const cycle=reduced.matches?.65:(t%2250)/2250
    for(const m of [...marks].reverse()){
      const {x,y,i}=m,sel=i===active
      const size=sel?5.4:2.2+2*Math.sqrt(places[i].n/places[0].n)
      if(sel) {
        ctx.beginPath();ctx.arc(x,y,size+cycle*17,0,tau)
        ctx.fillStyle='rgba(251,152,255,'+(.25*(1-cycle))+')';ctx.fill()
        ctx.strokeStyle='rgba(255,205,255,'+(.92*(1-cycle))+')';ctx.lineWidth=1.4;ctx.stroke()
      }
      ctx.beginPath();ctx.arc(x,y,size,0,tau);ctx.shadowColor=sel?'#ff71fa':'#b13eff';ctx.shadowBlur=sel?16:6
      ctx.fillStyle=sel?'#fff':'#fbddff';ctx.fill();ctx.shadowBlur=0
      ctx.strokeStyle='#ae38dc';ctx.lineWidth=sel?2:1;ctx.stroke()
    }
    const pin=marks.find(m=>m.i===active)
    tag.hidden=!pin||!!drag
    if(pin&&!drag){
      const left=clamp(pin.x+19,10,w-tag.offsetWidth-10)
      const top=clamp(pin.y-tag.offsetHeight-21,5,h-tag.offsetHeight-6)
      tag.style.transform=`translate(${left}px,${top}px)`
    }
    if(target||(!reduced.matches&&pin&&!drag))start()
  }
  function start(){
    if(disposed||id||!visible)return
    const frame=time=>{
      if(!target&&!drag&&time-shown<52&&!reduced.matches){id=requestAnimationFrame(frame);return}
      shown=time;render(time)
    }
    id=requestAnimationFrame(frame)
  }
  canvas.onpointerdown=e=>{
    if(e.button!==0)return
    target=null
    drag=[e.clientX,e.clientY,phi,tilt]
    canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointermove=e=>{
    if(!drag)return
    phi=drag[2]-(e.clientX-drag[0])*68/r
    tilt=clamp(drag[3]+(e.clientY-drag[1])*65/r,-76,76)
    start()
  }
  canvas.onpointerup=e=>{
    if(!drag)return
    const move=Math.hypot(e.clientX-drag[0],e.clientY-drag[1]);drag=null
    if(move<7){
      const near=marks.map(m=>[Math.hypot(m.x-e.offsetX,m.y-e.offsetY),m.i]).sort((a,b)=>a[0]-b[0])[0]
      if(near&&near[0]<23) select(near[1],false)
    }
    start()
  }
  canvas.onpointercancel=()=>{drag=null;start()}
  canvas.onkeydown=e=>{
    const v={ArrowRight:[15,0],ArrowLeft:[-15,0],ArrowUp:[0,10],ArrowDown:[0,-10]}[e.key]
    if(v){e.preventDefault();target=[phi+v[0],clamp(tilt+v[1],-76,76)];start()}
    if(e.key==='Home')center()
  }
  container.querySelector('[data-recenter]').onclick=center
  container.querySelectorAll('[data-rotate]').forEach(btn=>{
    btn.disabled=places.length<2
    btn.onclick=()=>select(active+Number(btn.dataset.rotate))
  })
  const obs=new ResizeObserver(resize);obs.observe(canvas)
  const io=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;if(visible)start()});io.observe(canvas)
  select(0,false)
  return ()=>{disposed=true;cancelAnimationFrame(id);obs.disconnect();io.disconnect()}
}
