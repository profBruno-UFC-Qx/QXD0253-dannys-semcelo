# Critérios de aceite — Login com JWT

**História:** Como usuário cadastrado, quero fazer login e receber um token JWT.

## Checklist de conformidade

- [x] `POST /auth/login` aceita e-mail e senha e retorna `200` com um JWT quando as credenciais são válidas.
- [x] O token é assinado com HS256 usando `JWT_SECRET`; a aplicação exige segredo configurado com pelo menos 32 bytes.
- [x] O JWT identifica o usuário em `sub` e `id`, e inclui seu papel no claim `papel`.
- [x] O token contém `iat` e `exp`, com validade de 15 minutos.
- [x] E-mail é normalizado antes da busca; senha é comparada com o hash bcrypt persistido.
- [x] Credenciais incorretas, usuário desativado ou papel inválido resultam em `401`, sem emissão de token.
- [x] A resposta expõe somente dados públicos do usuário; nunca inclui hash/senha.
- [x] O middleware valida assinatura, algoritmo, expiração, claims obrigatórias e correspondência do papel com a conta ativa; falhas resultam em `401`.
- [x] O middleware de papel retorna `403` para usuário autenticado sem permissão e `401` sem autenticação.
- [x] Teste de integração HTTP exercita cadastro e login pela aplicação Express com persistência PostgreSQL isolada de teste.
- [x] Limitar falhas de autenticação a cinco tentativas por IP em 15 minutos e responder `429` ao exceder o limite.
- [x] Respostas de sucesso e erros de validação não contam como falha de autenticação.
- [ ] Em implantação atrás de proxy reverso, configurar e validar o proxy confiável para que o rate limit use o IP real sem confiar em cabeçalhos forjáveis.
- [ ] Antes de executar múltiplas réplicas, trocar o armazenamento em memória do rate limit por um armazenamento compartilhado.

## Cobertura automatizada existente

Execute `cd backend && pnpm test`.

- Controller: resposta `200` com token/dados públicos e `401` para credenciais inválidas.
- Serviço: normalização do e-mail, credenciais inválidas, conta desativada, papel inválido e chamada de emissão do token com ID/papel corretos.
- Token: assinatura verificável, algoritmo HS256, claims `sub`, `id`, `papel`, `iat`, `exp` e validade máxima de 15 minutos.
- Autenticação/autorização: token ausente, malformado, expirado, usuário inexistente/desativado, papel inválido/alterado, papel permitido, acesso negado (`403`) e usuário anônimo (`401`).
- Integração HTTP: cadastro e login real via Express/PostgreSQL isolado, claims do JWT, senha errada com `401`, bloqueio ao exceder o limite com `429` e limpeza do usuário de teste.

## Próximos passos

1. Manter a configuração de `JWT_SECRET` em todos os ambientes e nunca registrar ou versionar seu valor.
2. Manter `TEST_DATABASE_URL` apontando para banco descartável com nome terminado em `_test` ou `-test`; aplicar migrations antes de executar `pnpm test:integration`.
3. Antes da publicação atrás de proxy, configurar uma lista explícita de proxies confiáveis e validar que endereços `X-Forwarded-For` fornecidos pelo cliente não alteram a chave de rate limit.
4. Antes de escalar horizontalmente, configurar store compartilhado para o rate limit, evitando que reinicializações ou réplicas diferentes zerem/dividam o contador.
