# Revisão de segurança do Rated.gg

| # | Cenário | Estado e ação |
|---|---|---|
| 1 | Login por cabeçalho | As rotas privadas usam a sessão Passport e requireOwner. A cache de idempotência agora só funciona após autenticação e é isolada por sessão. |
| 2 | Exposição de .git | O Docker exclui .git e a produção serve dist. Pedidos a caminhos ocultos recebem 404. |
| 3 | Supabase Storage | A aplicação não usa a API de Storage nos fluxos revistos. Confirmar no painel os buckets públicos e as políticas de storage.objects. |
| 4 | Preço no checkout | Sem checkout no código revisto. Se for adicionado, aceitar apenas um identificador de produto e calcular o preço no servidor. |
| 5 | Palavras-passe no login | A autenticação usa Steam. O Rated.gg não recebe a palavra-passe Steam. |
| 6 | Apagar a base de dados | Existem migrations de RLS e revogação de permissões de cliente. Confirmar que foram aplicadas e que os backups podem ser restaurados. A chave de serviço exige proteção porque tem permissões elevadas. |
| 7 | Scripts de CDN | Analytics externos ficam desativados por defeito. ENABLE_EXTERNAL_ANALYTICS=true restaura os scripts e as origens correspondentes na CSP, voltando a confiar nesses fornecedores. |
| 8 | Abuso de SMS | Sem integração de SMS no código revisto. |
| 9 | Chatbot revela instruções | Os relatórios de IA têm proteção de titular e tratamento de entrada não confiável. Não tratar a configuração do prompt como segredo nem colocar credenciais no contexto. Filtros de texto não garantem que instruções nunca sejam reveladas. |
| 10 | JWT forjado | O login do site usa sessões Passport. Verificar no Supabase se existem integrações com JWT próprio e manter as chaves de sessão e de serviço independentes e protegidas. |
| 11 | Desconto reutilizado | Sem cupões no código revisto. Se forem adicionados, aplicar limites de utilização com uma operação atómica na base de dados. |
| 12 | Registar com o email de outra pessoa | O login usa a identidade Steam, sem registo por email. |
| 13 | Subdomínio abandonado | Inventariar DNS, domínios personalizados no Render e serviços antigos. Remover registos que apontem para recursos desativados. |
| 14 | Chaves da cloud | A chave de serviço é carregada no backend. Confirmar o armazenamento de segredos no Render e GitHub e rever as permissões e os logs dos fornecedores. |
| 15 | Leitura de ficheiros | A produção serve dist e bloqueia caminhos ocultos. A validação de caminhos existente resolve e verifica a raiz permitida. O vetor específico descrito como «com d» ficou por identificar. |
| 16 | Desvio do link de recuperação | Sem recuperação por email no código revisto. O retorno do Steam é construído com APP_URL. |
| 17 | Source maps públicos | Vite não gera mapas de produção e pedidos a ficheiros .map são bloqueados pelo servidor. |
| 18 | Frame invisível | CSP frame-ancestors 'none' e X-Frame-Options: DENY já existem. |
| 19 | Phishing de utilizadores | Os fluxos de login revistos encaminham para a Steam e o retorno usa APP_URL. Rever links e mensagens de utilizadores e manter um canal para denúncias. |
| 20 | Enumeração de emails | Não foi encontrado login ou pesquisa por email. Se entrar autenticação por email, uniformizar as respostas de registo, recuperação e login. |

A revisão do repositório não confirma o estado efetivo do DNS, Storage, chaves ou backups. Nenhuma verificação implicou alterações nesses serviços.
