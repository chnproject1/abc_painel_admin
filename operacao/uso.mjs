import {dataBR} from './metricas.mjs'
export function registroDeUso(conta,evento,dados,agora) {
  const ativo=conta.premium_status==='ativa' && (!conta.premium_ate || conta.premium_ate>agora)
  const teste=evento?.tipo==='assinou' && evento.valor===0 && /gr[aá]tis|trial/i.test(evento.detalhe||'')
  const perfil=!ativo?'livre':teste?'teste':evento?.valor>0?'pago':'indefinido'
  const perm=['granted','denied','default'].includes(dados.permissao)?dados.permissao:'indisponivel'
  const push=dados.push===true&&perm==='granted'?'sim':dados.push===false?'nao':'indisponivel'
  return {dia:dataBR(+agora),detalhe:[perfil,perm,push].join('|')}
}
