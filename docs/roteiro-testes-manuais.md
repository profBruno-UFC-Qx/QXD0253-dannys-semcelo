# Homologação manual — Conecta Sertão

Análise do código em 05/12/2026. Este roteiro descreve a implementação atual, não as telas HTML de referência em `docs/projeto-conecta-sertao-aps`. Marque cada caso como aprovado, reprovado ou bloqueado, registrando captura da tela, perfil, URL, ID do registro e resultado observado. Execute na ordem abaixo em banco descartável; as alterações dos testes acumulam-se.

## 1. Preparação e seed

Requisitos: Node >=22.12, pnpm, PostgreSQL acessível e migrations aplicadas. Configure `backend/.env` conforme `.env.example`, com `DATABASE_URL` apontando para banco exclusivo de homologação, `JWT_SECRET` válido e `FRONTEND_URL=http://localhost:5173`. O seed exige apenas `DATABASE_URL`; para iniciar a API, gere um segredo de pelo menos 32 bytes com `openssl rand -base64 32` e coloque o resultado em `JWT_SECRET` no arquivo `.env`. Para testar links sem envio real, deixe `RESEND_API_KEY` ausente: as mensagens ficam em `/tmp/conecta-sertao-emails.log` ou no arquivo indicado por `DEV_EMAIL_FILE`. Não use dados reais.

Na raiz, pode iniciar apenas o PostgreSQL com `docker compose up -d db` (porta padrão 5433). Crie/configure um banco separado para esta execução. Dentro de `backend`:

```bash
pnpm install --frozen-lockfile
pnpm db:deploy
pnpm build
SEED_TEST_DATA=1 pnpm db:seed:manual
pnpm dev
```

Em outro terminal, dentro de `frontend`:

```bash
pnpm install --frozen-lockfile
pnpm dev
```

Abra `http://localhost:5173`; confirme `/health` e `/health/db` na API (porta 3000). O frontend usa seu proxy para a API; confira `vite.config.ts` se alterar portas.

O seed novo é separado do `db:seed` anterior: não exige bootstrap do administrador, não limpa tabelas e não redefine senhas existentes. É atômico, serializado por lock e uma segunda execução preserva o lote. O marcador é `admin@teste.example`: uma conta preexistente com esse e-mail também impede a carga. Se outro e-mail reservado já existir, a transação inteira falha. Para restaurar o cenário inicial, recrie apenas o banco descartável e reaplique migrations/seed; não exclua volumes compartilhados. Datas são relativas ao dia civil de Fortaleza no momento da carga; depois de 60 dias, prepare novo banco para repetir campanhas ativas. O comando recusa `NODE_ENV=production` e exige `SEED_TEST_DATA=1`.

### Contas fictícias

Senha de todas: `Sertao@Teste2026!`. Domínio reservado `.example`; use os logs locais para links.

| E-mail | Papel/cenário |
|---|---|
| admin@teste.example | Administrador, campanhas e catálogo |
| voluntario@teste.example | Operação de coletas e estoque |
| ana@teste.example | Doadora com endereço, 21 agendamentos |
| bruno@teste.example | Outro doador com endereço, 7 agendamentos |
| sem-endereco@teste.example | Doadora sem endereço nem histórico |
| inativo@teste.example | Doador desativado; login recusado |

### Inventário inicial e resultados calculáveis

Categorias têm sufixo `[QA]`, campanhas prefixo `[QA]` e coletas observações `[QA-01]` a `[QA-28]`. Há 27 campanhas (22 públicas inicialmente: excluem-se dois rascunhos, uma encerrada, uma futura e uma vencida), sete itens ativos, um inativo e 28 pares doação/agendamento. Não há tokens de recuperação, e-mails pendentes ou registros de idempotência artificiais: são gerados pelo uso real. Auditorias devem nascer das operações administrativas do roteiro.

| Item [QA] | Saldo | Mínimo | Classificação |
|---|---:|---:|---|
| Arroz | 42 | 100 | Crítico |
| Feijão | 72 | 100 | Baixo |
| Óleo | 35 | 20 | OK |
| Sabonete | 0 | ausente | Sem mínimo |
| Creme dental | 0 | 20 | Crítico |
| Caderno | 10 | 10 | OK |
| Lápis | 0 | ausente | Sem mínimo |

Quatro coletas concluídas receberam 8 kg de arroz e 8 kg de feijão cada, ante previsão de 10 kg de cada. Uma pertence à campanha encerrada, três à Cesta do Sertão. Portanto, na Cesta, cada meta de 100 tem recebimento 24 e progresso 24%; na encerrada, 8 e 8%. Saldos iniciais mais essas entradas menos uma saída de 5 L de óleo fecham o estoque. Não confunda saldo global com arrecadação de campanha.

## 2. Mapa real de telas e acesso

| Caminho | Tela | Acesso |
|---|---|---|
| `/` | Mural, categorias e paginação | Público |
| `/campanhas/:id` | Detalhe, metas, impacto e compartilhamento | Campanhas públicas |
| `/sobre` | Sobre a ONG | Público |
| `/login` | Entrar e cadastrar doador | Público |
| `/esqueci-senha` | Solicitar recuperação | Público |
| `/redefinir-senha?token=…` | Trocar senha pelo link | Público, token necessário |
| `/confirmar-email?token=…` | Confirmar novo e-mail pelo link | Público, token necessário |
| `/perfil` | Nome, e-mail, contato, endereço e preferências | Autenticado |
| `/campanhas/:id/agendar` | Formulário e confirmação da coleta | Doador |
| `/historico` | Histórico, cancelamento e comprovante | Doador |
| `/agendamentos`, `/admin/agendamentos` | Gestão, detalhes e conferência | Administrador/voluntário |
| `/estoque` | Inventário, movimentação e diálogos de catálogo | Administrador/voluntário; gestão de itens só administrador |
| `/admin` | Campanhas, formulário de metas e catálogo | Administrador |
| `/403` | Acesso negado | Tela de bloqueio |

## 3. Visita pública e autenticação

| Caso | Ações manuais | Resultado esperado |
|---|---|---|
| PUB-01 | Sem login, abrir `/`, selecionar Higiene [QA], depois Educação [QA] e Todas | Campanhas correspondentes; troca de categoria redefine página; mural não expõe rascunhos, encerradas, futuras ou vencidas |
| PUB-02 | Em Todas, percorrer páginas, abrir Cesta do Sertão, voltar | Paginação utilizável; detalhe mostra descrição, unidades e 24% por meta; retorno mantém contexto previsto pela navegação |
| PUB-03 | Abrir Higiene Solidária, compartilhar; abrir `/campanhas/00000000-0000-4000-8000-000000000000` | Metas zeradas; compartilhamento nativo ou cópia conforme navegador; inexistente exibe indisponibilidade e retorno |
| PUB-04 | Conferir capas ausentes e abrir `/sobre` | Fallback de imagem sem quebrar card; Sobre exibe conteúdo institucional completo do Instituto Conecta Sertão, fluxo da plataforma, indicadores públicos (ou fallback) e ações de navegação |
| AUT-01 | `/login`, alternar para cadastro; enviar vazio, e-mail inválido, senha fraca, confirmação diferente | Validações identificam erros; nenhuma conta criada |
| AUT-02 | Cadastrar `nova@teste.example`, nome Nova Doadora, senha padrão; tentar cadastrar novamente | Primeiro cadastro permite entrar como DOADOR; duplicado rejeitado; não existe escolha de papel privilegiado |
| AUT-03 | Entrar com Ana; recarregar página; sair | Sessão restaurada quando válida; saída remove acesso privado |
| AUT-04 | Tentar senha errada uma vez e conta inativa; depois credencial válida | Falhas não autenticam; mensagem não expõe senha; válida autentica |
| AUT-05 | Sem sessão, acessar histórico por URL; depois entrar | Redirecionamento ao login e retorno seguro ao destino permitido |

Não acumule cinco falhas de login antes dos demais testes: o limitador por IP pode bloquear a sessão de homologação por 15 minutos.

## 4. Perfil e conta

| Caso | Ações | Resultado esperado |
|---|---|---|
| PER-01 | Ana → `/perfil`: salvar nome `Ana QA`, telefone, complemento e ponto de referência; recarregar | Dados persistem; nome atualizado na interface |
| PER-02 | Desligar/ligar endereço; testar CEP incompleto e UF inválida; salvar endereço válido | Validação impede dados inválidos; endereço opcional funciona; coletas anteriores preservam snapshot |
| PER-03 | Alternar notificações e opções disponíveis; salvar e recarregar | Preferências persistem; não implica envio automatizado de notícias |
| PER-04 | Alterar e-mail com senha errada, depois senha correta para `ana.nova@teste.example` | Primeira rejeitada; segunda informa pendência e mantém e-mail atual |
| PER-05 | Copiar link do log local; abrir confirmação; repetir link e testar token inválido | Primeira confirma; novo e-mail passa a valer; reutilização/inválido falha. Continuar usando o novo e-mail da Ana |
| PER-06 | Esqueci senha: enviar e-mail existente e desconhecido | Resposta genérica equivalente; link só para conta existente |
| PER-07 | Link do log → redefinir para `Sertao@Nova2026!`; testar senha fraca antes; repetir link após sucesso | Senha forte aceita uma vez; antiga falha, nova funciona; sessões anteriores revogadas |
| PER-08 | Abrir redefinição/confirmação sem token ou com token adulterado | Erro compreensível e navegação de recuperação; sem alteração de conta |

Faça recuperação e troca de e-mail por último caso deseje manter as credenciais da tabela durante toda a demonstração. Token expirado exige aguardar 30 minutos ou cenário controlado de banco; não é necessário fabricar tokens no seed.

## 5. Agendar e acompanhar como doador

| Caso | Ações | Resultado esperado |
|---|---|---|
| DOA-01 | Ana → Cesta → Quero Doar / Agendar Coleta; selecionar arroz 10 e feijão 5, endereço do perfil, amanhã, manhã, observação `E2E manual` | Formulário mostra os dados; confirmação exibe itens, endereço, data/turno e status pendente; anotar ID |
| DOA-02 | Abrir histórico pelo botão da confirmação; filtrar Pendente, Confirmado, Em rota, Entregue, Cancelado e Todos; navegar páginas | 21 fixtures da Ana mais novas; Bruno nunca aparece; Entregue corresponde a COLETADO, ainda sem efetivação |
| DOA-03 | Cancelar um pendente QA, recarregar | Cancelado persiste e não aumenta estoque nem progresso; não há botão de cancelamento em estados avançados |
| DOA-04 | Em Todos, localizar concluído → Ver Comprovante → fechar | Modal com ID, campanha, data/status e itens; cancelado/recusado sem comprovante |
| DOA-05 | Entrar como sem-endereco; tentar endereço de perfil no agendamento; escolher Novo endereço, preencher dados fictícios válidos, amanhã à tarde | Ausência de endereço tratada; endereço novo permite concluir; histórico antes da primeira criação estava vazio |
| DOA-06 | Nova solicitação: remover todos os itens, duplicar arroz, quantidade 0/negativa/4 casas, ontem, data após prazo | Validação impede envio ou API rejeita sem criar doação parcial; restaurar dados válidos entre tentativas |
| DOA-07 | Entrar como Bruno e consultar histórico | Apenas os sete registros próprios e novas solicitações de Bruno |

Anote ID e saldos antes do DOA-01 para o próximo fluxo. A edição/reagendamento do doador existe na API, mas não há formulário correspondente no histórico atual.

## 6. Operação integrada da coleta

Executar como voluntário em `/agendamentos`. Usar o ID do DOA-01, sem cancelá-lo.

1. Buscar `E2E manual` pode não encontrar: a busca implementada cobre doador, endereço, telefone e campanha. Localize por Ana/campanha e confira ID em Detalhes. Confira endereço, referência, observações e quantidades previstas.
2. Filtrar campanha e Pendente, limpar filtros e navegar páginas; os 28 fixtures permitem testar paginação. Conferir alias `/admin/agendamentos`.
3. Mudar PENDENTE → CONFIRMADO → EM_ROTA → COLETADO. A cada passo recarregar e conferir histórico da Ana em outra sessão. Até aqui, saldo e progresso permanecem iguais.
4. Abrir CONCLUIDO: aparece Conferir recebimento. Testar valores negativos e todos zero; devem falhar. Informar arroz 8 e feijão 4. Concluir e recarregar.
5. Confirmar: status CONCLUIDO; doação efetivada; estoque acrescido exatamente de 8 e 4; meta da Cesta acrescida nas mesmas quantidades; comprovante habilitado para Ana. Se nada mais alterou a Cesta, recebimentos passam de 24/24 para 32/28.
6. Tentar repetir conclusão por requisição ou duplo clique: sem duplicar entradas. Estados finais não oferecem nova transição na tela.
7. Com fixtures independentes, testar PENDENTE → RECUSADO e CONFIRMADO → CANCELADO. Ver histórico correspondente; saldos/metas inalterados.
8. Repetir uma transição com administrador para confirmar a mesma permissão operacional.

Transições reais: PENDENTE → CONFIRMADO/CANCELADO/RECUSADO; CONFIRMADO → EM_ROTA/CANCELADO/RECUSADO; EM_ROTA → COLETADO/CANCELADO/RECUSADO; COLETADO → CONCLUIDO. CONCLUIDO, CANCELADO e RECUSADO são finais. A conclusão exige todos os itens conferidos e ao menos um recebimento positivo; previsão não é quantidade recebida.

## 7. Estoque e catálogo

| Caso | Ações | Resultado esperado |
|---|---|---|
| EST-01 | Voluntário → `/estoque`, buscar por nome, categoria e UUID; alternar categorias | Somente itens ativos; tabela inicial permite conferir todos os níveis; busca sem resultado mostra vazio |
| EST-02 | Nova movimentação → entrada de 1,250 kg de arroz, data de hoje, observação QA; confirmar; recarregar | Saldo aumenta 1,250; mensagem de impacto quando aplicável; meta da campanha não aumenta por entrada avulsa |
| EST-03 | Saída de 2 L de óleo, destinação fictícia; depois tentar saída maior que saldo | Primeira subtrai exatamente 2; segunda bloqueada sem saldo negativo |
| EST-04 | Formulário: sem item, quantidade zero/negativa/4 casas, data inválida; cancelar e voltar | Sem movimentação inválida; retorno ao inventário; vírgula decimal normalizada quando aceita pelo formulário |
| EST-05 | Admin → estoque, editar nome/unidade/categoria/mínimo de Lápis; salvar, recarregar | Alterações persistem; classificação recalculada |
| EST-06 | Admin → catálogo no painel: criar categoria `Roupas QA manual`, duplicá-la; criar item `Cobertor QA manual`, unidade unidade | Categoria duplicada rejeitada; novo item aparece na seleção de metas e inventário |
| EST-07 | Admin → nova movimentação, usar cadastro de item quando disponível | Item cadastrado pode ser usado na movimentação; voluntário não recebe controles administrativos |
| EST-08 | Desativar Cobertor sem saldo nem vínculo ativo; tentar desativar Arroz | Primeiro deixa listagens ativas; Arroz bloqueado por saldo/vínculo; histórico preservado |

Para testar paginação de inventário, cadastrar mais de 20 itens ativos pela interface; o seed mantém catálogo pequeno e significativo. A tela não apresenta um extrato completo de movimentos: conferência histórica exige banco/API, não procurar tela inexistente.

## 8. Campanhas como administrador

1. Em `/admin`, alternar filtros/status/busca disponíveis, percorrer páginas; encontrar os dois rascunhos, encerrada, futura e vencida. Conferir contadores conforme filtros da tela.
2. Nova campanha `Campanha QA manual`: tentar título/descrição vazios, fim anterior ao início, URL de imagem inválida, meta zero ou item repetido. Corrigir, adicionar arroz meta 50, salvar rascunho. Não deve aparecer no mural.
3. Reabrir, editar descrição, imagem URL válida e metas; cancelar uma edição e conferir que não foi salva. Salvar edição válida; recarregar e conferir persistência.
4. Salvar e Publicar Campanha com início hoje, fim +30 dias e meta válida. Conferir no mural e detalhe; agendamento passa a ser possível.
5. No formulário, abrir catálogo e cadastrar item com meta vinculada conforme controles disponíveis; conferir meta após salvar. Não remover meta da Cesta com recebimentos: deve ser bloqueado.
6. Abrir a mesma campanha em duas abas, salvar mudança em uma e tentar salvar versão anterior na outra. Conflito deve preservar primeira edição e exigir atualização dos dados (controle por versão/If-Match).
7. Encerrar campanha criada, preenchendo motivo se solicitado. Sai do mural; edição posterior bloqueada. Estado ENCERRADA é final.
8. Excluir `[QA] Rascunho para excluir`: cancelar confirmação primeiro, confirmar depois; registro desaparece. Tentar excluir Cesta com doações: conflito, histórico preservado. A exclusão não é um meio de apagar doações.

Não há pausa de campanha implementada. Estados são RASCUNHO → ATIVA/ENCERRADA e ATIVA → ENCERRADA. Publicação requer metas válidas; o período também controla a visibilidade pública.

## 9. Permissões, falhas e qualidade visual

| Caso | Procedimento | Resultado esperado |
|---|---|---|
| SEG-01 | Cada perfil abre URLs da matriz diretamente | Sem sessão exige login; papel indevido vê 403; DOADOR não acessa estoque/admin/gestão; voluntário não acessa admin; administrador não agenda como doador |
| SEG-02 | Sair e usar Voltar/recarregar em tela privada | Não recuperar acesso a operações privadas |
| RES-01 | DevTools → Network → Offline em mural/detalhe/perfil/histórico/gestão/estoque; recarregar e restaurar conexão | Erro/carregamento tratado, Tentar novamente recupera onde existe, sem apresentar sucesso falso |
| RES-02 | Rede lenta; alternar filtros rapidamente e clicar Salvar duas vezes | Resultado final corresponde ao filtro atual; controles de envio evitam duplicidade |
| VIS-01 | Repetir navegação principal em 360px e desktop, teclado Tab/Enter/Esc, abrir/fechar diálogos | Campos/botões legíveis, sem corte impeditivo; foco e mensagens acessíveis; ações móveis utilizáveis |

## 10. Funcionalidades de API sem cobertura completa pela tela

Use DevTools/cliente HTTP com token obtido em `/auth/login`. Nunca considere botão oculto como prova da autorização da API.

| Caso complementar | Requisição/ação | Resultado esperado |
|---|---|---|
| API-01 | Sem Bearer e com Bearer de papel incorreto nas rotas privadas | 401 e 403, respectivamente |
| API-02 | Bruno tenta PATCH/DELETE `/api/agendamentos/:id` de Ana | Negado; nenhum dado modificado |
| API-03 | Ana PATCH de agendamento próprio pendente/confirmado, campos conforme `types/schedule.ts`; tentar após EM_ROTA | Edita quando permitido; estado avançado bloqueia. A API permite cancelar confirmado, embora a tela só ofereça pendente |
| API-04 | Repetir POST `/api/agendamentos` e POST `/api/itens/:id/movimentacao` com mesmo `Idempotency-Key` e mesmo corpo; depois corpo diferente | Mesma chave/corpo não duplica efeito; reutilização conflitante rejeitada |
| API-05 | PATCH de status tentando saltar PENDENTE → CONCLUIDO ou repetir conclusão | Conflito; não aumenta estoque nem metas |
| API-06 | Conferência com item faltando, repetido, alheio ou todos recebidos zero | Rejeitada atomicamente; estado, saldo e recebimentos preservados |
| API-07 | PUT/PATCH de campanha com If-Match desatualizado; GET com paginação/filtros inválidos | Conflito de versão ou erro de validação sem corrupção |
| API-08 | Categoria duplicada, item inativo em meta/agendamento, data além da campanha | Rejeição pelas regras de catálogo/domínio |
| API-09 | Login com falhas acima do limite, somente no fim da execução | 429; registrar headers de rate limit e aguardar janela antes de novo login |

Corpos e nomes exatos: `backend/src/controllers`, `backend/src/types` e serviços correspondentes são a referência executável; `docs/api-contract.yaml` pode conter divergências. `/health` e `/health/db` são endpoints operacionais, não telas.

## 11. Achados da análise e limites da entrega

- O recebimento implementado no repositório de agendamentos efetiva a doação, grava quantidades reais, movimenta saldo e permite calcular progresso. O README do backend ainda afirma que esse fluxo falta: está desatualizado.
- Não há telas para gerir usuários/papéis, auditorias, outbox, nem edição de agendamento pelo doador. Bootstrap de administrador é comando operacional; cadastro público só gera DOADOR. O seed fornece voluntário para permitir testar esse perfil sem inventar uma tela administrativa.
- Histórico oferece filtro “Entregue” para COLETADO; CONCLUIDO e RECUSADO aparecem em Todos, mas não têm filtros próprios. Gestão também não oferece filtro exclusivo de CONCLUIDO. Isso merece revisão de consistência da interface.
- Comprovante usa o resumo de quantidades previstas, embora a conferência registre recebidas diferentes. Nos fixtures, previsto 10 e recebido 8 permitem observar essa limitação. Não aprovar comprovante como prova das quantidades reais sem avaliar esse comportamento.
- Datas de coleta e campanha usam data civil de Fortaleza; testar próximo da meia-noite se a apresentação ocorrer nessa faixa. Seed usa a mesma função de domínio.
- Ausência de upload de arquivo: imagem da campanha usa URL. Preferência de notificação persistida não demonstra sistema completo de notificações proativas.
- Este documento é análise estática e roteiro de execução: a existência de um cenário não significa que a interface já foi homologada em navegador.

## 12. Registro da execução

| Caso | Perfil | ID/URL | Esperado x observado | Evidência | Status |
|---|---|---|---|---|---|
| Ex.: DOA-01 | Ana | preencher | preencher | captura/log | pendente |

Priorize para apresentação: PUB-01/02 → AUT-03 → DOA-01 → operação completa da seção 6 → DOA-04 → EST-01/03 → criação/publicação da seção 8 → SEG-01. Faça alterações de conta depois. Aprovação geral exige não só visitas às telas, mas também consistência do histórico, saldo e metas após a conclusão e após cancelamentos.

## 13. Reconciliação opcional no banco de homologação

Depois da carga e dos fluxos, estas consultas de leitura ajudam a conferir efeitos sem depender da apresentação visual:

```sql
-- Deve retornar zero linhas: saldo materializado divergente das movimentações.
SELECT i.nome, i.quantidade_atual,
       COALESCE(SUM(CASE WHEN m.tipo = 'ENTRADA' THEN m.quantidade
                         ELSE -m.quantidade END), 0) AS saldo_calculado
FROM item i
LEFT JOIN movimentacao_estoque m ON m.item_id = i.id
WHERE i.nome LIKE '%[QA]%'
GROUP BY i.id
HAVING i.quantidade_atual <> COALESCE(SUM(
  CASE WHEN m.tipo = 'ENTRADA' THEN m.quantidade ELSE -m.quantidade END), 0);

-- Recebimento real por campanha: apenas doações efetivadas contam.
SELECT c.titulo, i.nome, SUM(di.quantidade_recebida) AS recebido
FROM campanha c
JOIN doacao d ON d.campanha_id = c.id AND d.status = 'EFETIVADA'
JOIN doacao_item di ON di.doacao_id = d.id
JOIN item i ON i.id = di.item_id
WHERE c.titulo LIKE '[QA]%'
GROUP BY c.titulo, i.nome
ORDER BY c.titulo, i.nome;

-- Deve retornar zero linhas para fixtures com estados inconsistentes.
SELECT a.id, a.status, d.status AS status_doacao
FROM agendamento a JOIN doacao d ON d.id = a.doacao_id
WHERE a.observacoes LIKE '[QA-%'
  AND ((a.status = 'CONCLUIDO' AND d.status <> 'EFETIVADA')
    OR (a.status IN ('CANCELADO', 'RECUSADO') AND d.status <> 'CANCELADA')
    OR (a.status IN ('PENDENTE', 'CONFIRMADO', 'EM_ROTA', 'COLETADO')
        AND d.status <> 'PENDENTE'));
```

O seed não faz limpeza, recuperação ou reparo de lote alterado pelo testador. Se for interrompido antes do commit, a transação reverte tudo; se completar, repetir o comando não repõe registros removidos manualmente.

## 14. Verificação realizada na preparação desta entrega

- `pnpm build` no backend: aprovado, incluindo geração do Prisma Client e compilação do novo seed.
- `pnpm test` no backend: comando finalizado com sucesso. Os testes de integração dependentes de `TEST_DATABASE_URL` não foram habilitados; esse resultado não comprova integração com PostgreSQL.
- `pnpm test` no frontend: 20 arquivos e 132 testes aprovados.
- A execução do seed em banco não foi validada neste ambiente: acesso ao socket do Docker negado e tentativa de instância PostgreSQL temporária impedida pela restrição de sockets TCP. Nenhum banco da aplicação foi alterado.
- Os fluxos manuais deste roteiro ainda devem ser executados em navegador. Compilação e testes automatizados não substituem essa homologação.
