export const etapas=[
  ['pageview','Visitaram o quiz'],['relacao','Indicaram para quem é a música'],['nome_homenageado','Informaram o nome'],['ocasiao','Escolheram a ocasião'],
  ['estilo','Escolheram gênero e voz'],['historia','Descreveram a pessoa'],['recuerdos','Contaram as memórias'],['mensaje','Escreveram a mensagem'],
  ['letra_gerada','Geraram a letra'],['letra_aprovada','Aprovaram a letra'],['email','Informaram o e-mail'],
  ['vsl_view','Começaram a assistir ao vídeo'],['musica_pronta','Música pronta','extra'],['vsl_fim','Avançaram para a prévia'],
  ['oferta_view','Viram a oferta'],['previa_play','Ouviram a prévia','extra'],['checkout_click','Clicaram em comprar'],
  ['checkout_redirect','Abriram o pagamento'],['pagamento_confirmar','Clicaram em pagar'],['retorno_stripe','Voltaram da Stripe'],['compra','Compraram a música'],
  ['upsell_view','Viram o abcPremium'],['upsell_pago','Assinaram na 1ª oferta'],
  ['downsell_view','Viram a 2ª oferta','ramo'],['downsell_pago','Assinaram na 2ª oferta'],['gratis_view','Viram a semana grátis','ramo'],
  ['gratis_inicio','Começaram o teste grátis'],['app_entrar','Clicaram para abrir o app','ramo']
]
export const siteQuiz='https://abcmusic-es-quiz-v3.netlify.app/live-panel/'

export function transicoes(q) {
 let prev=null
 return etapas.map(([id,nome,tipo],i)=>{
   const n=q.valores[i]
   const base=tipo==='ramo'||tipo==='extra'?null:prev
   const juntos=base!=null && q.passagens?.length===etapas.length ? q.passagens[i] : null
   const avanco=base==null?null:juntos??(n<=base?n:null)
   const perda=base==null||avanco==null?null:base-avanco
   if(tipo!=='extra')prev=n
   return {id,nome,tipo,n,base,avanco,perda,juntos}
 })
}
