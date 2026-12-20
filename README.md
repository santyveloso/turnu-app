<div align="center">

# Turnu

**Parceiro de estudo para alunos de Enfermagem.**
Transforma as sebentas de cada UC em sessões curtas, revisão espaçada e um plano até ao exame, sempre com a fonte citada.

![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind-4-06B6D4?logo=tailwindcss&logoColor=white)
![Postgres](https://img.shields.io/badge/Postgres-16_+_pgvector-4169E1?logo=postgresql&logoColor=white)
</div>

---

## Índice

- [O que faz](#o-que-faz)
- [Como funciona](#como-funciona)
- [Stack](#stack)
- [Começar em local](#começar-em-local)
- [Configuração](#configuração)
- [Scripts](#scripts)
- [Estrutura do projeto](#estrutura-do-projeto)
- [Dados e privacidade](#dados-e-privacidade)
- [Antes de alunos reais](#antes-de-alunos-reais)

---

## O que faz

| Área | Rota | O que faz |
|---|---|---|
| **Hoje** | `/` | Revisão do dia e a sessão seguinte do caminho. Sessões de 5 minutos, com perguntas novas a cada repetição. |
| **Plano** | `/plano` | O aluno escolhe a matéria de cada frequência; plano dia a dia que se reajusta com os resultados. Na véspera, simulado. |
| **Sebentas** | `/materiais` | Upload de PDF; tópicos extraídos automaticamente. Privadas por defeito, partilháveis com a UC. |
| **Tutor** | `/tutor` | Perguntas sobre a matéria, respondidas só com base nas sebentas e com citação da página. Adapta-se aos pontos fracos do aluno. |
| **Simulados** | `/simulados` | Âmbito da frequência, tempo limite, escolha múltipla e desenvolvimento. Os erros entram na revisão. |
| **Progresso** | `/progresso` | Domínio por tópico, regularidade semanal e se o aluno chega a tempo da frequência. |
| **Resumos** | `/resumos` | Resumos com fontes, editáveis, exportáveis em `.md` ou PDF. |
| **Cartas** | `/cartas` | Baralhos com repetição espaçada e exportação para o Anki. |
| **Cálculos** | `/calculos` | Treino de doses, perfusões e gotas/min, corrigido por código (não pela IA). |
| **Casos clínicos** | `/casos` | Planos de cuidados com linguagem CIPE. |
| **Ensino clínico** | `/ensino-clinico` | Guias de procedimento para preparar o turno. |
| **Admin** | `/admin` | Uso, retenção, falhas de IA e problemas reportados pelos alunos. |

### Regras de aprendizagem

| Conceito | Regra |
|---|---|
| **Correção** | Cada sessão é guardada e corrigida no servidor. Se a IA falhar, a resposta fica "por corrigir" e não conta. |
| **Dominado** | Duas sessões seguidas com ≥ 80%, em dias diferentes e com perguntas diferentes. |
| **Revisão** | Repetição espaçada sobre os erros das sessões e dos simulados. |

---

## Como funciona

```mermaid
flowchart LR
    A[Aluno] --> B[App Turnu]
    B --> D[(Base de dados)]
    B --> F[IA]
```

1. O aluno carrega as sebentas em PDF. A app divide-as em excertos e guarda-os na base de dados.
2. Quando o aluno pergunta algo ou faz uma sessão, a app procura os excertos certos e envia-os à IA com a pergunta.
3. A IA responde só com base nesses excertos e a app mostra de que página veio a resposta.
4. Cada aluno tem um limite diário de pedidos à IA, para controlar custos.

---

## Stack

| Camada | Tecnologia |
|---|---|
| Framework | Next.js 16 (App Router) · React 19 · TypeScript |
| UI | Tailwind CSS 4 · Lucide |
| Base de dados | Postgres 16 · pgvector · Drizzle ORM |
| IA | OpenAI SDK · Anthropic SDK |
| Embeddings | transformers.js (`multilingual-e5-small`) |
| PDF | unpdf |
| Email | Resend |

---

## Começar em local

**Requisitos:** Node 24 e Postgres 16 com a extensão pgvector.

```bash
createdb turnu
npm install
cp .env.example .env.local
npm run db:setup   # cria ou atualiza o esquema (idempotente)
npm run dev
```

Abre <http://localhost:3000> e carrega em **Entrar em modo demo** para usar um perfil de teste sem preencher o registo.

> [!NOTE]
> Na primeira ingestão de uma sebenta é descarregado o modelo de embeddings (~120 MB).

---

## Configuração

Todas as variáveis estão documentadas em [`.env.example`](.env.example).

| Variável | Obrigatória | Descrição |
|---|:---:|---|
| `DATABASE_URL` | ✅ | Ligação ao Postgres. |
| `TURNU_PROVIDER` | Produção | `openai` ou `anthropic`. Em local, por defeito, usa o Codex CLI. |
| `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` | Produção | Chave do fornecedor escolhido. |
| `TURNU_MODEL` | — | Modelo a usar (por defeito `gpt-6-luna` com OpenAI). |
| `TURNU_DAILY_AI_LIMIT` | — | Pedidos à IA por aluno por dia. Por defeito `150`. |
| `TURNU_APP_URL` | Produção | Endereço público, usado nos links de login. No Render, se faltar, usa o `RENDER_EXTERNAL_URL`. |
| `SMTP_USER` · `SMTP_PASS` | Produção | Envio dos links de login por SMTP (Gmail por defeito: o email e uma palavra-passe de app). `SMTP_HOST` e `SMTP_PORT` mudam o servidor. |
| `RESEND_API_KEY` · `MAIL_FROM` | — | Alternativa ao SMTP (tem prioridade se existir). `MAIL_FROM` também serve de remetente no SMTP. Sem nenhum dos dois, em local o link aparece no ecrã. |
| `TURNU_ADMINS` | — | Emails com acesso a `/admin`, separados por vírgulas. |
| `TURNU_TEST_PHASE` | — | `1` liga a fase de testes: botão de feedback, banner e registo de cliques com consentimento e a entrada de admin por `npm run admin:link`. |
| `SUPABASE_URL` · `SUPABASE_SERVICE_ROLE_KEY` | Produção | Ficheiros (sebentas originais e capturas) num bucket privado do Supabase Storage. Sem elas, vão para o disco. |
| `SUPABASE_BUCKET` | — | Nome do bucket. Por defeito `turnu`. |
| `TURNU_STORAGE_DIR` | — | Pasta dos ficheiros quando não há Supabase. Por defeito `./storage`. |
| `TURNU_MIN_SIM` | — | Limiar de relevância da pesquisa. Por defeito `0.83`. |

---

## Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` | Servidor de desenvolvimento. |
| `npm run build` · `npm start` | Build e servidor de produção. |
| `npm run db:setup` | Aplica `db/init.sql` à base de dados. |
| `npm run check:isolation` | Prova com dois alunos de teste que um não vê nada do outro. |
| `npm run admin:link` | Link de entrada de admin, de uso único, para a fase de testes (`-- --prod <url>` para produção). |
| `npm run storage:setup` | Cria o bucket privado no Supabase e testa escrever, ler e apagar. |
| `npm run typecheck` | Verificação de tipos. |
| `npm run lint` | ESLint. |

---

## Estrutura do projeto

```text
turnu/
├── db/init.sql          # esquema da base de dados (fonte de verdade)
├── scripts/           # isolamento entre alunos, admin, storage
├── public/              # imagens estáticas
└── src/
    ├── app/
    │   ├── (app)/       # ecrãs autenticados: Hoje, Plano, Tutor, Simulados…
    │   ├── api/         # Tutor em streaming, exportação de cartas, documentos
    │   ├── entrar/      # login e onboarding
    │   └── sessao/      # sessões de estudo
    ├── components/      # UI partilhada
    ├── db/              # cliente e esquema Drizzle
    └── lib/             # domínio: pesquisa, ingestão, plano, revisão, IA, quotas
```

---

## Dados e privacidade

| Dado | Onde fica |
|---|---|
| Perfil do aluno (nome, email, ano, objetivos) | Postgres |
| Sebentas | PDF em armazenamento de ficheiros; texto e vetores no Postgres |
| Progresso, sessões, conversas do Tutor | Postgres |
| Enviado ao fornecedor de IA | A pergunta, excertos relevantes das sebentas e o histórico recente da conversa. Nunca o nome nem o email. |

---

## Deploy

O `render.yaml` é um Blueprint do Render: serviço Node em Frankfurt, plano free, build com `npm ci && npm run build` (descarrega também o modelo de embeddings), health check em `/api/health` e deploy automático a cada push para `main`.

1. No Render: New → Blueprint → este repositório.
2. Preencher os segredos que o Render pede (os `sync: false`): `DATABASE_URL` (Supabase, Session pooler), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `TURNU_ADMINS` e, quando existirem, `OPENAI_API_KEY`, `SMTP_USER` e `SMTP_PASS`. Sem `OPENAI_API_KEY`, a app diz que a IA ainda não está ativa em vez de dar erro.
3. A base de dados: `DATABASE_URL=… npm run db:setup` uma vez (o `init.sql` é idempotente).

Memória: o modelo de embeddings local ocupa perto de 700 MB, por isso o plano free (512 MB) não chega para a app a funcionar a sério.

---

## Antes de alunos reais

- [ ] Alojamento na UE: Postgres gerido com pgvector (Supabase, Frankfurt) e app num container Node.
- [ ] PDFs em object storage em vez de disco local.
- [ ] Chave de API do fornecedor de IA, com DPA assinado.
- [ ] Envio de emails configurado (Resend).
- [ ] RGPD: consentimento, política de privacidade, apagar conta e exportar dados, retenção das conversas.
- [ ] Aviso no Tutor para não introduzir dados reais de doentes.
- [ ] Uma UC validada com sebentas reais e alunos.
