# Dashboard de campanhas

Primeira versão para hospedar na Vercel. HTML/CSS/JavaScript e funções Node, sem dependências externas. O modo demonstração usa valores fictícios e não requer conta Meta. A integração real está implementada, mas precisa de credenciais, autorização e validação contra seu Gerenciador.

Ofertas em uso informadas: TOEFL, TJSP Escrevente, INSS e PRF Administrativo. TJSP Oficial de Justiça permanece disponível para o início das campanhas. Na demonstração, Oficial fica sem dados; na conexão real, qualquer campanha correspondente encontrada no período é contabilizada normalmente.

## O que funciona

- Filtros de datas, visão geral e por produto; comparação por campanha.
- Compras, valor de compras, gasto, ROAS ponderado, CPA e lucro.
- Lucro antes das taxas = valor de compras − gasto, conforme o print fornecido.
- Lucro após taxas, **estimado** sobre as compras atribuídas pela Meta.
- Taxa informada pelo usuário: 7,49% do valor da transação + R$ 1 se a venda for de R$ 1 até R$ 20, inclusive; R$ 2 nos demais valores.
- Classificação de campanhas por palavras no nome: TOEFL, Escrevente, Oficial, INSS e PRF; o termo Oficial ainda precisa ser confirmado. Acentos e separadores são ignorados. Campanhas sem correspondência ou ambíguas ficam em Sem classificação, incluídas no total.
- Consulta à Meta a cada 5 minutos enquanto o painel estiver aberto e visível; botão de atualização. Cache do servidor de até 60 segundos. Não há coleta agendada com o painel fechado ou banco histórico nesta versão: períodos passados são consultados diretamente na Meta.

## Rodar a demonstração

Requer Node 22 ou posterior.

```sh
npm run dev
```

Abra http://localhost:3000. Para executar verificações: `npm test`.

## Configurar na Vercel

1. Suba o conteúdo desta pasta para um repositório privado e importe esse projeto na Vercel.
2. Escolha o preset **Other**, mantenha sem comando de build e use **public** como Output Directory, conforme vercel.json. Raiz do projeto: a pasta que contém package.json e api/.
3. Configure as variáveis de ambiente listadas em `.env.example` nas configurações do projeto. Não compartilhe tokens em chat, não os coloque no HTML e não faça commit de arquivos `.env` reais.
4. Defina `DASHBOARD_PASSWORD` com pelo menos 12 caracteres e `SESSION_SECRET` com pelo menos 32 caracteres aleatórios. Gere o segredo usando um gerenciador de senhas ou ferramenta estabelecida.
5. Defina `META_AD_ACCOUNT_ID` com o identificador da conta (com ou sem act_).
6. Configure `META_ACCESS_TOKEN` com acesso somente de leitura aos ativos necessários. O app precisa da permissão `ads_read`, e o usuário ou usuário de sistema precisa ter acesso à conta. Os requisitos de acesso e eventual revisão dependem da configuração do aplicativo e do negócio. Um token de teste não é uma configuração permanente; renovação e revogação precisam ser acompanhadas.
7. Configure `FEE_TIERS` após confirmar os preços atuais. Exemplo de formato (não é uma classificação confirmada): `{"toefl":"unknown","escrevente":"unknown","oficial":"unknown","inss":"unknown","prf":"unknown"}`. Valores: `low` para transações todas entre R$ 1 e R$ 20, `high` para todas fora dessa faixa, `unknown` para mistas ou desconhecidas. O painel usa BRL como referência das faixas; para outras moedas é necessário configurar conversão antes de interpretar essas taxas.
8. Faça o deploy e use **Acessar dados reais** com a senha deste dashboard.

As credenciais ficam nas funções do servidor. Os números reais só são retornados após autenticação. Sessões duram oito horas, em cookie HttpOnly e Secure na Vercel. Há limite básico de tentativas em memória por instância; para exposição pública com maior proteção, acrescente regra de rate limit persistente no firewall da hospedagem. Este é um painel para um único dono.

## Conferir com o Gerenciador

Antes de usar para decisões, compare um período encerrado e um produto por vez:

- Mesma conta, moeda, fuso e campanhas (o painel inclui campanhas com gasto mesmo sem compras).
- Mesmo tipo de compra: padrão `offsite_conversion.fb_pixel_purchase`. Se sua coluna usa outro evento, configure `META_PURCHASE_ACTION_TYPE`. O painel não soma os vários nomes de evento de compra, para evitar duplicação.
- O relatório usa as configurações de atribuição dos conjuntos (`use_unified_attribution_setting=true`). Compare com a mesma seleção no Gerenciador.
- Padrão de data de atribuição: `META_ACTION_REPORT_TIME=impression`. Se o Gerenciador estiver por data da conversão, ajuste para `conversion` e confira novamente.
- Confira primeiro investimento e valor de compras. Depois confira lucro antes das taxas. O lucro após taxas terá a dedução adicional solicitada.

O ROAS total é valor de compras total / gasto total. Não é uma média simples dos ROAS. CPA e ROAS sem denominador válido aparecem como “—”.

## Limite das taxas estimadas

A Meta retorna valores e quantidades atribuídos, não o extrato das transações. Com vendas de faixas diferentes, o total não informa quantas pagaram taxa fixa de R$ 1 ou de R$ 2. Nessas ofertas, mostramos os limites inferior e superior do lucro estimado. O gráfico mostra a linha inferior e a faixa correspondente.

Mesmo com uma faixa única, a taxa é uma estimativa: não reconcilia compras aprovadas no checkout, atribuição, reembolsos, outros custos, arredondamento por transação ou cobranças de bumps/upsells. Estes podem ser transações separadas ou itens da mesma transação. Para lucro financeiro exato, integrar o checkout por API/webhook, reconciliar por transação e calcular as taxas nos valores efetivamente cobrados. Não é correto deduzir a faixa de preço pelo ticket médio.

O intervalo de taxas pressupõe uma transação por compra atribuída e a mesma moeda BRL da tabela de taxas. A integração bloqueia os cálculos reais se a conta estiver em outra moeda.

## Limites operacionais

Consulta de até 366 dias, paginação completa até 80 páginas de 500 linhas e limite de 48 segundos para chamadas Meta. Se o limite for ultrapassado, a operação falha com mensagem e nunca mostra totais parciais como completos. Em contas maiores, implemente os relatórios assíncronos da Meta e armazenamento durável.

Em caso de falha de atualização, os números anteriores ficam visíveis com aviso de falha e a data da última consulta. A credencial da Meta nunca é enviada ao navegador. Não há criação, edição ou pausa de anúncios.

## Referências oficiais

- https://developers.facebook.com/docs/marketing-api/insights/
- https://developers.facebook.com/docs/marketing-api/reference/ad-account/insights/
- https://vercel.com/docs/environment-variables

## Estrutura

`public/`: interface e cálculos; `api/`: funções Vercel; `server/`: autenticação e conexão Meta; `tests/`: testes; `scripts/dev.mjs`: servidor local para prévia.
