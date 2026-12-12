# 💸 FinansFlow

> Controle financeiro pessoal moderno — gerencie receitas, despesas, metas e performance com uma interface limpa e responsiva.

![Next.js](https://img.shields.io/badge/Next.js-15-black?logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-5-blue?logo=typescript)
![Firebase](https://img.shields.io/badge/Firebase-Firestore-orange?logo=firebase)
![Tailwind CSS](https://img.shields.io/badge/TailwindCSS-4-38bdf8?logo=tailwindcss)

---

## 📋 Índice

- [Sobre](#sobre)
- [Funcionalidades](#funcionalidades)
- [Tecnologias](#tecnologias)
- [Arquitetura](#arquitetura)
- [Instalação](#instalação)
- [Variáveis de Ambiente](#variáveis-de-ambiente)
- [Estrutura de Pastas](#estrutura-de-pastas)
- [Páginas](#páginas)
- [Roadmap](#roadmap)

---

## Sobre

FinansFlow é uma aplicação web de finanças pessoais construída com **Next.js 15**, **TypeScript** e **Firebase**. Permite que o usuário registre receitas e despesas, acompanhe métricas mensais, visualize gráficos de desempenho e defina metas de gastos por categoria.

O projeto segue os princípios de **Clean Architecture**: entidades de domínio, casos de uso, controllers e repositórios são separados e independentes da camada de UI.

---

## Funcionalidades

### ✅ Implementadas

| Funcionalidade | Descrição |
|---|---|
| Autenticação | Login, registro e recuperação de senha via Firebase Auth |
| Cartões de crédito | Até 2 cartões, com fatura por ciclo, pagamento e alertas de vencimento |
| Transferências | Entre contas, com reversão ao remover |
| Quitação de parcelamento | Quita as parcelas restantes com valor negociado |
| Investimentos | Acompanhamento com taxa de juros e gráfico de evolução |
| Busca global | Pesquisa rápida de transações |
| Notificações | Alertas no app (vencimentos e metas) |
| Tema claro/escuro | Alternância de tema |
| Ajuste manual de saldo | Correção do saldo de uma conta em Configurações |
| Transações simples | Receita ou despesa avulsa |
| Transações parceladas | Divide automaticamente em N parcelas mensais |
| Transações fixas | Recorrência mensal sem data final |
| Marcar como pago/recebido | Atualiza saldo atual em tempo real |
| Editar transação | Altera descrição, valor e categoria |
| Remover transação | Com escopo: apenas esta, desta em diante, ou todas |
| Dashboard | Cards de saldo, receitas, despesas, balanço e projeção |
| Gráfico anual | Evolução mensal de receitas/despesas/balanço |
| Gráfico por categoria | Pizza com distribuição de gastos |
| Performance | Análise detalhada com status e recomendações |
| Filtros de transações | Todas, receitas, despesas, pagas, não pagas |
| Busca por nome | Campo de pesquisa nas transações |
| Configurações | Gerenciamento de contas e categorias |
| Metas | Limite de gasto mensal por categoria com barra de progresso |
| Navegação por mês | Setas para avançar/recuar no período |

---

## Tecnologias

- **[Next.js 15](https://nextjs.org/)** — Framework React com App Router
- **[TypeScript](https://www.typescriptlang.org/)** — Tipagem estática
- **[Firebase](https://firebase.google.com/)** — Autenticação (Auth) + Banco de dados (Firestore)
- **[Tailwind CSS 4](https://tailwindcss.com/)** — Estilização utilitária
- **[Chart.js](https://www.chartjs.org/)** (+ react-chartjs-2) — Gráficos
- **[Vitest](https://vitest.dev/)** — Testes automatizados
- **[date-fns](https://date-fns.org/)** — Manipulação de datas
- **[react-icons](https://react-icons.github.io/react-icons/)** — Ícones

---

## Arquitetura

O projeto utiliza **Clean Architecture** adaptada para frontend:

```
src/
├── domain/           # Núcleo da aplicação (independente de framework)
│   ├── entities/     # Entidades com regras de negócio (User, Account, Transaction, Category, Goal, CreditCard, Investment)
│   ├── usecases/     # Casos de uso (CreateTransaction, MetricsUsecase...)
│   ├── interfaces/   # Contratos (ITransaction, IAccount...)
│   └── enums/        # Enumerações (TransactionKind, TransactionTypes...)
│
├── infra/            # Implementações externas
│   ├── repositories/ # Firebase (Firestore)
│   └── services/     # Configuração do Firebase
│
├── controllers/      # Orquestram usecases + repositórios
│
├── app/              # Camada de UI (Next.js App Router)
│   ├── (auth)/       # Páginas públicas (login, registro)
│   ├── (pages)/      # Páginas protegidas (dashboard, transactions...)
│   ├── components/   # Componentes React reutilizáveis
│   ├── contexts/     # UserContext — estado global
│   └── hooks/        # useUser
│
├── constants/        # Categorias padrão
├── errors/           # Classes de erro por domínio
└── utils/            # Utilitários (generateUID, dateUtils, regras de fatura de cartão)
```

### Fluxo de dados

```
UI Component
  → Controller (orquestra)
    → UseCase (regra de negócio)
      → Repository (Firebase/InMemory)
  ← Controller retorna entidade tipada
← Context atualiza estado global
```

---

## Instalação

### Pré-requisitos

- Node.js >= 20
- npm, yarn ou pnpm
- Projeto Firebase configurado (Firestore + Authentication)

### Passos

```bash
# 1. Clone o repositório
git clone https://github.com/humbertomonteiro/finansflow.git
cd finansflow

# 2. Instale as dependências
npm install

# 3. Configure as variáveis de ambiente (veja a seção abaixo)
cp .env.example .env.local

# 4. Execute em modo desenvolvimento
npm run dev
```

Acesse [http://localhost:3000](http://localhost:3000).

### Scripts

```bash
npm run dev        # desenvolvimento
npm test           # testes automatizados (Vitest)
npm run typecheck  # verificação de tipos (tsc)
npm run lint       # ESLint
npm run build      # build de produção
```

Os mesmos comandos rodam no CI (`.github/workflows/ci.yml`) a cada push e pull request.

---

## Variáveis de Ambiente

Crie um arquivo `.env.local` na raiz do projeto com as credenciais do seu projeto Firebase:

```env
NEXT_PUBLIC_FIREBASE_API_KEY=sua_api_key
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=seu_projeto.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=seu_projeto_id
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=seu_projeto.appspot.com
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=seu_sender_id
NEXT_PUBLIC_FIREBASE_APP_ID=seu_app_id
NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID=seu_measurement_id  # opcional
```

> ⚠️ Nunca comite o `.env.local` no repositório. Ele já está no `.gitignore`.

---

## Estrutura de Pastas

```
finansflow/
├── src/
│   ├── app/
│   │   ├── (auth)/
│   │   │   ├── login/page.tsx
│   │   │   └── register/page.tsx
│   │   ├── (pages)/
│   │   │   ├── dashboard/page.tsx
│   │   │   ├── transactions/page.tsx
│   │   │   ├── performance/page.tsx
│   │   │   ├── goals/page.tsx
│   │   │   ├── credit-cards/page.tsx
│   │   │   ├── settings/page.tsx
│   │   │   └── layout.tsx
│   │   ├── components/
│   │   │   ├── shared/
│   │   │   └── template/
│   │   ├── contexts/UserContext.tsx
│   │   ├── hooks/useUser.tsx
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── constants/
│   ├── controllers/
│   ├── domain/
│   ├── errors/
│   ├── infra/
│   └── utils/
├── scripts/                # Manutenção (ex.: limpeza de hashes legados)
├── .github/workflows/      # CI
├── middleware.ts
├── next.config.ts
├── eslint.config.mjs
├── vitest.config.mts
├── .env.example
├── package.json
└── tsconfig.json
```

---

## Páginas

### `/dashboard`
Visão geral do mês: saldo atual, receitas, despesas, balanço e projeção acumulada. Inclui gráfico anual e listas de transações próximas e atrasadas.

### `/transactions`
Lista completa de transações do mês com filtros (todas, receitas, despesas, pagas, não pagas) e busca por nome.

### `/performance`
Análise detalhada: porcentagem de despesas sobre receitas, resumo por categoria com gráfico de pizza, e gráfico de linha anual.

### `/goals`
Defina limites mensais de gasto por categoria. Barras de progresso mostram visualmente quanto já foi consumido de cada meta. Alertas automáticos ao atingir 80% ou ultrapassar o limite.

### `/credit-cards`
Gerencie até 2 cartões de crédito: limite, dias de fechamento e vencimento, fatura do ciclo atual, pagamento de fatura e alertas de vencimento.

### `/settings`
- **Contas**: crie (até 3) e remova contas bancárias
- **Categorias**: crie (até 25) e remova categorias personalizadas
- **Perfil**: edite seu nome de exibição
- **Saldo**: ajuste manual do saldo e diagnóstico de saldo
- **Sair**: logout seguro

---

## Roadmap

- [x] Ajuste manual de saldo de conta
- [x] Recuperação de senha
- [x] Testes automatizados e CI
- [ ] Exportar transações como CSV/PDF
- [ ] Importar extrato (CSV/OFX)
- [ ] Tela de "Começar do zero" (reset de dados)
- [ ] Exclusão de conta e dos dados (LGPD)
- [ ] Regras do Firestore versionadas e UID como chave de propriedade
- [ ] Suporte a múltiplas moedas
- [ ] Notificações push/e-mail de vencimento
- [ ] PWA (Progressive Web App) — instalável no celular

---

## Segurança

A senha do usuário é gerenciada apenas pelo **Firebase Auth** — nenhum hash de senha é gravado no Firestore. Versões antigas gravavam um hash bcrypt no documento do usuário; para remover esses campos legados do banco, rode o script de manutenção (dry-run por padrão):

```bash
npm install --no-save firebase-admin
GOOGLE_APPLICATION_CREDENTIALS=/caminho/service-account.json node scripts/remove-password-fields.mjs
```

---

## Licença

Este projeto está licenciado sob a [licença MIT](LICENSE).

---

Feito com ❤️ por [Humberto Monteiro](https://github.com/humbertomonteiro)
