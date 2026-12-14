import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {config} from 'dotenv'
import {PrismaClient} from '@prisma/client'
import {painel,quiz} from './fontes.mjs'
import {intervalo} from './metricas.mjs'
const raiz=fileURLToPath(new URL('../',import.meta.url))
process.chdir(raiz)
config({path:['.env.local','.env'],quiet:true})
const db=new PrismaClient()
const port=4177,host='127.0.0.1', base='http://'+host+':'+port
const tipos={html:'text/html',js:'text/javascript',mjs:'text/javascript',css:'text/css',woff2:'font/woff2',svg:'image/svg+xml',txt:'text/plain'}
const server=createServer(async (req,res)=>{
  const send=(status,body='',mime='text/plain')=>{
    res.writeHead(status,{'Content-Type':mime+'; charset=utf-8','Cache-Control':'private, no-store',
    'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin',
    'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'"})
    res.end(body)
  }
  try{
    if(req.headers.host!==host+':'+port||req.method!=='GET'||(req.headers.origin&&req.headers.origin!==base)) return send(403)
    const url=new URL(req.url,base)
    if(url.pathname==='/api/operacao'){
      if(req.headers['x-abc-painel']!=='latam'||(req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin'))return send(403)
      const result=url.searchParams.has('quiz')?await quiz(intervalo(url.searchParams)):await painel(db,url.searchParams)
      return send(200,JSON.stringify(result),'application/json')
    }
    if(url.pathname==='/status')return send(200,'abcMusic-LATAM')
    const arquivo=['/','/operacao','/operacao/'].includes(url.pathname)?'index.html':url.pathname.match(/^\/operacao\/([a-zA-Z0-9-]+\.(?:css|js|mjs|woff2|txt|svg))$/)?.[1]
    if(!arquivo)return send(404)
    return send(200,await readFile(path.join(raiz,'public','operacao',arquivo)),tipos[arquivo.split('.').pop()])
  }catch(e){
    if(e.code==='ENOENT')return send(404)
    if(e instanceof RangeError)return send(400)
    console.error('Falha na consulta',e.code||e.name)
    return send(503)
  }
})
server.on('error',err=>{console.error(err.code==='EADDRINUSE'?'Porta 4177 ocupada.':err.code);process.exitCode=1})
server.listen(port, host,()=>console.log('abcMusic LATAM em '+base+'/operacao'))
process.on('SIGINT',async()=>{server.close();await db.$disconnect()})
