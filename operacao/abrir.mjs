import {spawn} from 'node:child_process'
import {setTimeout as esperar} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'

async function ativo(){
  let res
  try {
    res=await fetch('http://127.0.0.1:4177/status',{signal:AbortSignal.timeout(2000),redirect:'error'})
  } catch {return false}
  if(!res.ok||await res.text()!=='abcMusic-LATAM') throw Error('A porta 4177 está em uso por outro programa.')
  return true
}

async function abrir(){
  if(await ativo())return
  const node=spawn(process.execPath,['operacao/local.mjs'],{
    cwd:fileURLToPath(new URL('../',import.meta.url)),windowsHide:true,detached:true,stdio:'ignore'
  })
  let falha=null
  node.on('error',e=>{falha=e})
  node.unref()
  for(let i=0;i<36;i++){
    await esperar(250)
    if(await ativo())return
    if(falha||node.exitCode!==null)break
  }
  throw Error('Confira a instalação do admin e tente abrir o painel novamente.')
}
abrir().catch(e=>{console.error(e.message);process.exitCode=1})
