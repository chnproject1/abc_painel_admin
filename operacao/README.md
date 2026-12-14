# Painel abcMusic LATAM

[Abra o painel neste computador](http://127.0.0.1:4177/operacao). Se estiver desligado, clique duas vezes em **Abrir painel LATAM.cmd** na pasta do admin. A janela abre no navegador padrão. O atalho reaproveita o servidor quando ele já está ativo.

A tela inicial cobre os últimos 7 dias, incluindo hoje. Use **Hoje** para ver o dia por hora ou selecione até 92 dias pelo calendário. O filtro vale para as três abas. O botão de download exporta a aba atual em CSV, sem nomes ou e-mails.

## O que olhar

| Aba | O que mostra | Como interpretar |
| --- | --- | --- |
| [Macro](http://127.0.0.1:4177/operacao#macro) | Faturamento bruto, mídia, ROAS, vendas, ticket, novos pagantes, testes e upsell | Clique nos indicadores para abrir os detalhes. Arraste o globo, use as setas ou consulte o ranking. |
| [Funil](http://127.0.0.1:4177/operacao#funil) | Passagem pelo quiz V3, pagamento da música e assinatura posterior | Compare os compradores do V3 com os demais funis na tabela de conversão. O total LATAM conta cada pessoa uma vez. |
| [Aplicativo](http://127.0.0.1:4177/operacao#app) | Contas, planos, receita, acessos por dia, ativação e notificações | Contas e planos refletem a situação atual. Compras e acessos respeitam o período. Um traço indica dado indisponível. |

## Como atualizar

**Admin.** A consulta de pedidos e eventos é somente leitura. Com a página visível e sem uma janela de detalhe aberta, a tela consulta o admin a cada minuto. O horário no topo é o do admin. O botão **Fontes e critérios** mostra as demais leituras.

**UTMify.** Em **Macro → Gasto com anúncios → Atualizar pela UTMify**, abra o relatório **ESPANHOL**, com todas as contas e produtos, agrupado por dia em USD. Copie a tabela com os títulos **DATA** e **GASTOS** ou escolha um CSV com essas colunas. Confira as datas e o total antes de clicar em **Salvar leitura**. As datas seguem os dias informados no relatório, sem redistribuir o gasto por hora. Se um dia estiver faltando, o painel mantém os valores diários conhecidos e suspende o total, o ROAS e o saldo.

**Etapas do V3.** Em **Funil → Atualizar etapas**, abra a consulta do Supabase e execute a leitura. Copie o resultado como JSON ou selecione o arquivo JSON. A [consulta de referência](./quiz.sql) retorna apenas contagens, inclusive os pares de etapas na mesma sessão. Também é possível colar a página **Funil** do V3, com o filtro **Anúncios** e todas as campanhas. Essa versão fornece os totais por etapa e usa a data da Cidade do México. O painel identifica essa diferença. Uma janela parcial aparece como **Recorte disponível**.

As leituras salvas pela interface ficam no perfil do navegador, no endereço usado para abri-lo. O painel não manda esse conteúdo para o admin. Uma leitura anterior a uma nova importação só é substituída nas datas correspondentes. Use o mesmo navegador e o mesmo endereço para manter seus dados locais.

## O que entra em cada conta

- **Operação LATAM** segue a área em espanhol do admin. Inclui o V3, Joybox, recuperações, pedidos sem funil identificado e o app. O país do comprador pode estar fora da América Latina. As vendas da operação brasileira ficam fora. Os valores estão em dólares americanos e os períodos do admin usam Brasília.
- **Faturamento** soma pagamentos positivos. A música já contém os adicionais do checkout. Ofertas cobradas à parte, itens avulsos do aplicativo, assinaturas e renovações entram separadamente, sem duplicar os extras do app. Músicas incluídas no Premium e testes gratuitos ficam de fora. Pedidos marcados como contato inválido após o pagamento seguem o critério do admin.
- **Vendas** conta cobranças. **Compradores** identifica pessoas com o mesmo e-mail, normalizado no banco. O mesmo comprador pode estar em dois funis e entra uma vez no total LATAM. Os pedidos do funil são agrupados pela data de criação do pedido e os eventos do app pela data de registro. Uma confirmação pode ocorrer depois. O período anterior tem a mesma duração e, se inclui hoje, para no horário equivalente.
- **ROAS** divide o faturamento bruto do admin pelo gasto da UTMify. **Após anúncios** subtrai somente a mídia. O cálculo ainda não desconta taxas, impostos, estornos, devoluções e outros custos.
- **Passagem** conta sessões com as duas etapas na ordem indicada. O denominador é o número de sessões na etapa anterior. Etapas paralelas e caminhos alternativos ficam separados. A perda pode incluir falhas de registro. Uma sessão com evento de compra e um pedido pago são medições distintas.
- **Música → assinatura** acompanha quem comprou a música no período até o momento da consulta. Exige o primeiro pagamento positivo de plano depois do pedido. Pessoas já pagantes continuam no total de compradores e aparecem separadas. O primeiro pagamento após teste conta como novo pagante. Os compradores recentes ainda podem converter.
- **Acesso e notificações** exigem sessão autenticada e app visível. Cada pessoa entra uma vez no dia e uma vez no total do período, com o último perfil observado. Senha cadastrada, clique para abrir, abertura confirmada, permissão e inscrição para push são indicadores distintos.

## Instalação e continuidade

A versão deste computador escuta apenas em `127.0.0.1:4177`. Ela usa a conexão já configurada no admin e deve ficar em um computador de confiança. O endereço local não deve ser compartilhado ou exposto na rede. O servidor local não exige login. No Next.js, `/operacao` e `/api/operacao` exigem sessão de administrador.

- O arquivo privado `exports/operacao-latam.json` contém as leituras agregadas iniciais e os links dos relatórios. Ele é ignorado pelo Git. Para usar outro caminho no servidor, configure `ABC_RELATORIO_LATAM`. O campo `gastos` usa datas ISO e centavos de dólar. Não coloque o arquivo em `public`.
- Se o servidor tiver a configuração de serviço do Supabase da operação, a aba Funil pode consultar a função existente `v3_funil` para totais. A consulta detalhada em JSON preserva a medição por pares. Mantenha as credenciais apenas no servidor.
- Para começar a medir o uso, publique primeiro o admin com `/api/app/uso` e em seguida o app com `site/netlify/functions/uso.mjs` e a chamada em `site/index.html`. O app usa a sessão existente. A coleta não solicita permissão, não registra tokens de push e não exige nova tabela. Cada conta gera no máximo uma linha `uso_dia` por data em `AppEvento`. A primeira publicação não recupera acessos anteriores.
- Quando a oferta pós-assinatura estiver disponível, o checkout deve registrar `upsell_pos` em `AppEvento` com valor positivo em USD e referência única da cobrança. O indicador já separa essa oferta das vendas da música.
- Para conferir os cálculos, rode `node --test operacao/painel.test.mjs`. Para iniciar em primeiro plano, use `node operacao/local.mjs` e encerre com Ctrl+C.

O painel e as alterações de coleta foram preparados localmente. Publicar o admin e o aplicativo é uma etapa separada.
