# Modelo relacional — Conecta Sertão

Modelo lógico proposto a partir do diagrama de classes, do relatório, da proposta da disciplina e dos diagramas de sequência. O schema Prisma implementa atualmente usuário, endereço e a primeira versão de campanha; os demais modelos e relações descritos aqui continuam planejados.

```mermaid
erDiagram
    USUARIO {
        uuid id PK
        varchar nome
        varchar email UK
        varchar senha_hash
        varchar telefone
        varchar papel
        boolean notificacoes_ativas
        uuid endereco_id FK
        timestamp criado_em
        timestamp desativado_em
    }

    ENDERECO {
        uuid id PK
        varchar logradouro
        varchar numero
        varchar complemento
        varchar bairro
        varchar cidade
        varchar uf
        varchar cep
        varchar ponto_referencia
        decimal latitude
        decimal longitude
    }

    RECUPERACAO_SENHA {
        uuid id PK
        uuid usuario_id FK
        varchar token_hash UK
        timestamp expira_em
        timestamp usado_em
    }

    CATEGORIA {
        uuid id PK
        varchar nome UK
        decimal estoque_minimo
    }

    INTERESSE_DOADOR {
        uuid usuario_id PK,FK
        uuid categoria_id PK,FK
    }

    ITEM {
        uuid id PK
        uuid categoria_id FK
        varchar nome
        varchar unidade_medida
        decimal estoque_minimo
        boolean aceito
        boolean ativo
    }

    CAMPANHA {
        uuid id PK
        uuid administrador_id FK
        varchar titulo
        text descricao
        varchar foto_url
        date inicio_em
        date encerra_em
        varchar status
        text motivo_encerramento
        timestamp criado_em
    }

    CAMPANHA_ITEM {
        uuid id PK
        uuid campanha_id FK
        uuid item_id FK
        decimal quantidade_meta
        boolean urgente
    }

    DOACAO {
        uuid id PK
        uuid doador_id FK
        uuid campanha_id FK
        varchar status
        timestamp criada_em
        timestamp efetivada_em
        varchar comprovante_codigo UK
        varchar comprovante_url
    }

    DOACAO_ITEM {
        uuid id PK
        uuid doacao_id FK
        uuid item_id FK
        decimal quantidade_prevista
        decimal quantidade_recebida
    }

    AGENDAMENTO {
        uuid id PK
        uuid doacao_id FK,UK
        uuid endereco_id FK
        uuid voluntario_id FK
        varchar modalidade
        timestamp janela_inicio
        timestamp janela_fim
        varchar status
        text observacoes
        timestamp criado_em
    }

    FAMILIA_ASSISTIDA {
        uuid id PK
        uuid endereco_id FK
        uuid validada_por_id FK
        varchar nome_representante
        varchar status
        timestamp validada_em
        timestamp desativada_em
    }

    MEMBRO_FAMILIA {
        uuid id PK
        uuid familia_id FK
        varchar nome
        date data_nascimento
        varchar parentesco
    }

    DISTRIBUICAO {
        uuid id PK
        uuid familia_id FK
        uuid responsavel_id FK
        timestamp programada_em
        timestamp realizada_em
        varchar status
        text observacoes
    }

    DISTRIBUICAO_ITEM {
        uuid id PK
        uuid distribuicao_id FK
        uuid item_id FK
        decimal quantidade
    }

    MOVIMENTACAO_ESTOQUE {
        uuid id PK
        uuid item_id FK
        uuid responsavel_id FK
        uuid doacao_item_id FK
        uuid distribuicao_item_id FK
        varchar tipo
        decimal quantidade
        timestamp ocorrida_em
        text observacao
    }

    NECESSIDADE_URGENTE {
        uuid id PK
        uuid item_id FK
        uuid registrada_por_id FK
        decimal quantidade_necessaria
        varchar grau_urgencia
        text justificativa
        varchar status
        timestamp publicada_em
        timestamp encerrada_em
    }

    ALERTA_ESTOQUE {
        uuid id PK
        uuid item_id FK
        uuid categoria_id FK
        decimal saldo_observado
        decimal limite_aplicado
        varchar status
        timestamp criado_em
        timestamp resolvido_em
    }

    VEICULO {
        uuid id PK
        varchar identificacao UK
        varchar descricao
        boolean ativo
    }

    ROTA {
        uuid id PK
        uuid motorista_id FK
        uuid veiculo_id FK
        uuid criada_por_id FK
        date data_rota
        varchar status
        decimal distancia_estimada_km
        int duracao_estimada_min
        timestamp publicada_em
    }

    PARADA_ROTA {
        uuid id PK
        uuid rota_id FK
        uuid agendamento_id FK
        uuid distribuicao_id FK
        int ordem
        timestamp chegada_prevista
        timestamp concluida_em
        varchar status
    }

    DISPOSITIVO_PUSH {
        uuid id PK
        uuid usuario_id FK
        varchar token_push UK
        varchar plataforma
        boolean ativo
        timestamp atualizado_em
    }

    NOTIFICACAO {
        uuid id PK
        uuid criada_por_id FK
        uuid necessidade_id FK
        uuid alerta_id FK
        varchar tipo
        varchar titulo
        text mensagem
        varchar destino_url
        timestamp criada_em
    }

    NOTIFICACAO_DESTINATARIO {
        uuid id PK
        uuid notificacao_id FK
        uuid usuario_id FK
        varchar canal
        varchar status
        int tentativas
        timestamp proxima_tentativa_em
        timestamp enviada_em
        timestamp lida_em
        text erro_envio
    }

    AUDITORIA {
        uuid id PK
        uuid usuario_id FK
        varchar entidade
        uuid entidade_id
        varchar acao
        timestamp ocorrida_em
        jsonb dados_anteriores
        jsonb dados_novos
    }

    ENDERECO o|--o{ USUARIO : endereco_residencial
    USUARIO ||--o{ RECUPERACAO_SENHA : solicita
    USUARIO ||--o{ INTERESSE_DOADOR : declara
    CATEGORIA ||--o{ INTERESSE_DOADOR : atrai
    CATEGORIA ||--o{ ITEM : classifica
    USUARIO ||--o{ CAMPANHA : administra
    CAMPANHA ||--o{ CAMPANHA_ITEM : estabelece
    ITEM ||--o{ CAMPANHA_ITEM : possui_meta
    USUARIO ||--o{ DOACAO : realiza
    CAMPANHA o|--o{ DOACAO : recebe
    DOACAO ||--|{ DOACAO_ITEM : contem
    ITEM ||--o{ DOACAO_ITEM : doado_como
    DOACAO ||--o| AGENDAMENTO : pode_agendar
    ENDERECO o|--o{ AGENDAMENTO : local_de_coleta
    USUARIO o|--o{ AGENDAMENTO : responsavel_pela_coleta
    ENDERECO ||--o{ FAMILIA_ASSISTIDA : residencia
    USUARIO o|--o{ FAMILIA_ASSISTIDA : valida
    FAMILIA_ASSISTIDA ||--o{ MEMBRO_FAMILIA : composta_por
    FAMILIA_ASSISTIDA ||--o{ DISTRIBUICAO : recebe
    USUARIO o|--o{ DISTRIBUICAO : executa
    DISTRIBUICAO ||--|{ DISTRIBUICAO_ITEM : contem
    ITEM ||--o{ DISTRIBUICAO_ITEM : distribuido_como
    ITEM ||--o{ MOVIMENTACAO_ESTOQUE : movimentado
    USUARIO ||--o{ MOVIMENTACAO_ESTOQUE : registra
    DOACAO_ITEM o|--o{ MOVIMENTACAO_ESTOQUE : origina_entrada
    DISTRIBUICAO_ITEM o|--o{ MOVIMENTACAO_ESTOQUE : origina_saida
    ITEM ||--o{ NECESSIDADE_URGENTE : requerido
    USUARIO ||--o{ NECESSIDADE_URGENTE : publica
    ITEM o|--o{ ALERTA_ESTOQUE : alerta_item
    CATEGORIA o|--o{ ALERTA_ESTOQUE : alerta_categoria
    USUARIO ||--o{ ROTA : cria
    USUARIO ||--o{ ROTA : dirige
    VEICULO ||--o{ ROTA : utilizado
    ROTA ||--o{ PARADA_ROTA : contem
    AGENDAMENTO o|--o| PARADA_ROTA : parada_coleta
    DISTRIBUICAO o|--o| PARADA_ROTA : parada_entrega
    USUARIO ||--o{ DISPOSITIVO_PUSH : registra
    USUARIO o|--o{ NOTIFICACAO : cria
    NECESSIDADE_URGENTE o|--o{ NOTIFICACAO : motiva
    ALERTA_ESTOQUE o|--o{ NOTIFICACAO : motiva
    NOTIFICACAO ||--o{ NOTIFICACAO_DESTINATARIO : entrega
    USUARIO ||--o{ NOTIFICACAO_DESTINATARIO : recebe
    USUARIO o|--o{ AUDITORIA : executa
```

## Decisões e restrições de implementação

- `USUARIO.papel` representa `ADMINISTRADOR`, `VOLUNTARIO` ou `DOADOR`. As subclasses do diagrama de classes são papéis de acesso, pois não têm dados próprios. As FKs de responsável, motorista, doador e administrador exigem a conferência do papel pela aplicação.
- `ITEM` é o catálogo independente de campanha e doação. `CAMPANHA_ITEM` resolve a relação N:N e guarda a meta por item (`UNIQUE(campanha_id, item_id)`). `DOACAO_ITEM` registra intenção e recebimento (`UNIQUE(doacao_id, item_id)`). Assim o estoque pode existir mesmo sem campanha ou doação vinculada.
- `DOACAO.campanha_id` é opcional, conforme o fluxo de coleta sem campanha. `AGENDAMENTO.doacao_id` é obrigatório e único; a campanha do agendamento é obtida pela doação. O endereço escolhido no agendamento deve ser copiado para um registro próprio, preservando o histórico caso o endereço residencial mude.
- `AGENDAMENTO.endereco_id` é obrigatório na modalidade `COLETA` e pode ser nulo na modalidade `ENTREGA_DIRETA`. Campanhas e rotas podem ser criadas como rascunho antes de terem itens ou paradas; a publicação exige pelo menos um registro associado.
- O saldo por item é a soma das `ENTRADA` menos as `SAIDA` em `MOVIMENTACAO_ESTOQUE`. As quantidades recebidas em `DOACAO_ITEM` e o progresso da campanha devem refletir somente doações efetivadas/entradas confirmadas, nunca uma simples intenção ou agendamento. Atualização de recebimento e entrada ocorre na mesma transação.
- `MOVIMENTACAO_ESTOQUE` aceita origem em `DOACAO_ITEM` para entrada e em `DISTRIBUICAO_ITEM` para saída; ajustes manuais podem não ter origem. Para entrada/saída comum, conferir tipo e origem e impedir saída superior ao saldo numa transação com bloqueio de concorrência.
- O limiar de `ITEM.estoque_minimo` cobre o mínimo do diagrama de classes; `CATEGORIA.estoque_minimo` cobre o requisito RF13 para o saldo agregado dos itens da categoria. Em `ALERTA_ESTOQUE`, exatamente um entre `item_id` e `categoria_id` deve estar preenchido.
- Em `PARADA_ROTA`, exatamente um entre `agendamento_id` e `distribuicao_id` deve estar preenchido. Aplicar `UNIQUE(rota_id, ordem)` e impedir que uma coleta/entrega ativa pertença a duas rotas. Motorista e veículo devem estar disponíveis na data.
- `NOTIFICACAO_DESTINATARIO` mantém o estado por usuário e canal (`PUSH`, `EMAIL` ou `INTERNA`), com tentativas de reenvio. `INTERESSE_DOADOR` e `ENDERECO.bairro` permitem segmentação. Dispositivos e preferências devem ser conferidos antes do disparo.
- Aplicar `CHECK` para quantidades e limites não negativos, datas coerentes, latitude/longitude válidas e códigos permitidos de papel, modalidade e status. Campos opcionais nos vínculos são identificados acima; os demais relacionamentos exigem FK não nula quando a operação for concluída.
- `FAMILIA_ASSISTIDA` contém dados sensíveis: limitar acesso ao administrador e criptografar os campos pertinentes em repouso. `AUDITORIA` registra operações críticas. Comprovantes PDF, fotos e exportações de relatórios ficam em armazenamento de arquivos; no banco ficam referências e dados de origem. Relatórios e indicadores são consultas sobre doações, movimentações e distribuições.
- `MEMBRO_FAMILIA` registra a composição familiar; a quantidade de integrantes é calculada a partir dos membros. O representante pode ser registrado como membro, sem duplicar seu cadastro de composição.
