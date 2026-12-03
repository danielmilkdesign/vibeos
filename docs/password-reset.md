# recuperação de senha

Na tela de login, **Esqueceu a senha?** abre a solicitação por e-mail. O link expira em 30 minutos e permite uma única troca. A solicitação não encerra sessões; concluir a troca invalida as sessões anteriores. O token em claro fica apenas no e-mail, no fragmento da URL e no formulário de confirmação; o banco guarda só seu SHA-256.

## ativação

1. Em uma branch de teste do Neon, aplique `prisma/sql/20261201_password_reset.sql` pelo SQL Editor. O projeto usa a tabela `public."User"`. Não rode `prisma db push` no banco de produção para aplicar esta alteração.
2. No Resend, verifique o domínio remetente, desative rastreamento de cliques para esses links e crie uma chave com permissão de envio. Configure `RESEND_API_KEY` como segredo no Vercel, `PASSWORD_RESET_FROM` com o remetente verificado e `PASSWORD_RESET_ORIGIN` com a origem HTTPS exata da aplicação, sem barra final. Use a origem correspondente ao ambiente testado.
3. Valide a entrega real e a troca completa com uma conta de teste, incluindo reuso do link e tentativa com a senha antiga. Para produção, aplique o mesmo SQL no banco correto **antes** do deploy: o cliente Prisma gerado passa a esperar as colunas. Sem configuração do remetente, o endpoint de solicitação responde 503.
4. Verifique as duas colunas e o índice único após a migração. Se necessário, reverta o deploy; as colunas opcionais podem permanecer, sem afetar a versão anterior.

## validação local

`npm test` e `npm run build`. Nos testes do fluxo, o provedor de e-mail é simulado; isso não comprova entrega real.
