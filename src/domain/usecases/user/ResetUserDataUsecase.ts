import { IRepository } from "../../interfaces/repository/repository";
import {
  IBatchWriter,
  StagedWrite,
  stageDelete,
  stageSave,
} from "../../interfaces/repository/IBatchWriter";
import { User } from "../../entities/user/User";
import { Account } from "../../entities/account/Account";
import { Transaction } from "../../entities/transaction/Transaction";
import { Category } from "../../entities/category/Category";
import { CreditCard } from "../../entities/creditcard/CreditCard";
import { Goal } from "../../entities/goal/Goal";
import { Investment } from "../../entities/investment/Investment";

/**
 * "Começar do zero" (Configurações): apaga TODOS os dados
 * financeiros do usuário e restaura o estado de cadastro.
 *
 * Escopo apagado (somente documentos com `userId == uid`):
 * transações (inclui fixas/recorrentes e parcelas), investimentos,
 * metas/orçamentos, cartões de crédito, categorias próprias e
 * contas. Categorias padrão do sistema (`default == true`, sem
 * dono) NÃO são tocadas.
 *
 * Preservado: login (Firebase Auth), perfil `users/{uid}`
 * (nome/e-mail) e tema. Ao final, recria a conta inicial "Conta"
 * com saldo 0 — o mesmo onboarding do cadastro — e limpa
 * `accountsIds`/`categoriesIds` do perfil para apontar só para ela.
 * Saldo derivado nasce zero porque não resta transação confirmada.
 *
 * Segurança/robustez:
 * - A exclusão roda em lotes de até {@link CHUNK} documentos; cada
 *   lote é atômico (writeBatch). Se um lote falhar, os anteriores
 *   já foram — rodar de novo retoma do que restou (idempotente:
 *   inventário é refeito a cada execução, apagar documento já
 *   apagado é no-op no Firestore).
 * - A conta inicial e o perfil só são gravados no lote final,
 *   depois de tudo apagado; se falhar antes, repetir o reset
 *   apaga inclusive uma conta inicial criada numa tentativa
 *   anterior e recria outra — nunca sobram duas.
 * - `exportBackup` serializa tudo antes, para download em JSON.
 */

export interface ResetInventory {
  transactions: number;
  investments: number;
  goals: number;
  creditCards: number;
  categories: number;
  accounts: number;
  total: number;
}

export interface ResetProgress {
  deleted: number;
  total: number;
}

export interface ResetBackup {
  app: "finans-flow";
  kind: "backup-antes-do-reset";
  version: 1;
  exportedAt: string;
  userId: string;
  counts: ResetInventory;
  data: {
    accounts: unknown[];
    transactions: unknown[];
    categories: unknown[];
    creditCards: unknown[];
    goals: unknown[];
    investments: unknown[];
  };
}

/** Documentos por lote (limite do writeBatch é 500). */
const CHUNK = 400;

interface OwnedDoc {
  id: string;
  userId?: string;
  default?: boolean;
}

export class ResetUserDataUsecase {
  constructor(
    private readonly userRepository: IRepository<User>,
    private readonly accountRepository: IRepository<Account>,
    private readonly transactionRepository: IRepository<Transaction>,
    private readonly categoryRepository: IRepository<Category>,
    private readonly creditCardRepository: IRepository<CreditCard>,
    private readonly goalRepository: IRepository<Goal>,
    private readonly investmentRepository: IRepository<Investment>,
    private readonly batch: IBatchWriter
  ) {}

  /** Coleções na ordem de exclusão: filhos antes dos pais. */
  private collections() {
    return [
      { key: "transactions", repo: this.transactionRepository },
      { key: "investments", repo: this.investmentRepository },
      { key: "goals", repo: this.goalRepository },
      { key: "creditCards", repo: this.creditCardRepository },
      { key: "categories", repo: this.categoryRepository },
      { key: "accounts", repo: this.accountRepository },
    ] as const;
  }

  /**
   * Documentos do usuário em uma coleção. Filtra de novo por
   * `userId` (e fora categorias padrão) mesmo com a query já
   * escopada: reset não pode apagar documento de outro dono nem
   * padrão do sistema se um repositório devolver a mais.
   */
  private async owned<T extends OwnedDoc>(
    repo: IRepository<T>,
    userId: string
  ): Promise<T[]> {
    if (!repo.findByUserId) {
      throw new Error(
        `Repositório ${repo.collectionName} sem findByUserId — reset abortado`
      );
    }
    const docs = await repo.findByUserId(userId);
    return docs.filter((d) => d.userId === userId && d.default !== true);
  }

  private async loadAll(userId: string) {
    const entries = await Promise.all(
      this.collections().map(async ({ key, repo }) => ({
        key,
        repo,
        docs: await this.owned(repo as IRepository<OwnedDoc>, userId),
      }))
    );
    return entries;
  }

  async inventory(userId: string): Promise<ResetInventory> {
    const entries = await this.loadAll(userId);
    const counts = Object.fromEntries(
      entries.map((e) => [e.key, e.docs.length])
    ) as Record<string, number>;
    return {
      transactions: counts.transactions ?? 0,
      investments: counts.investments ?? 0,
      goals: counts.goals ?? 0,
      creditCards: counts.creditCards ?? 0,
      categories: counts.categories ?? 0,
      accounts: counts.accounts ?? 0,
      total: entries.reduce((sum, e) => sum + e.docs.length, 0),
    };
  }

  /** Backup JSON de tudo que o reset apaga (antes de apagar). */
  async exportBackup(userId: string): Promise<ResetBackup> {
    const entries = await this.loadAll(userId);
    const byKey = new Map(entries.map((e) => [e.key, e]));
    const serialize = (key: string): unknown[] => {
      const entry = byKey.get(key as never);
      if (!entry) return [];
      return entry.docs.map((doc) =>
        toJsonSafe(
          (entry.repo as IRepository<OwnedDoc>).serialize(doc as never)
        )
      );
    };
    const counts = await this.inventory(userId);
    return {
      app: "finans-flow",
      kind: "backup-antes-do-reset",
      version: 1,
      exportedAt: new Date().toISOString(),
      userId,
      counts,
      data: {
        accounts: serialize("accounts"),
        transactions: serialize("transactions"),
        categories: serialize("categories"),
        creditCards: serialize("creditCards"),
        goals: serialize("goals"),
        investments: serialize("investments"),
      },
    };
  }

  /**
   * Apaga tudo e restaura o onboarding. Retorna o inventário do
   * que foi apagado. `onProgress` recebe (apagados, total) a cada
   * lote confirmado.
   */
  async execute(
    userId: string,
    onProgress?: (progress: ResetProgress) => void
  ): Promise<ResetInventory> {
    const found = await this.userRepository.findById(userId);
    if (!found) throw new Error("Perfil não encontrado — reset abortado");
    const user = User.fromData(found);

    const entries = await this.loadAll(userId);
    const total = entries.reduce((sum, e) => sum + e.docs.length, 0);
    const counts: ResetInventory = {
      transactions: 0,
      investments: 0,
      goals: 0,
      creditCards: 0,
      categories: 0,
      accounts: 0,
      total,
    };
    for (const entry of entries) {
      counts[entry.key] = entry.docs.length;
    }

    const deletes: StagedWrite[] = entries.flatMap((entry) =>
      entry.docs.map((doc) =>
        stageDelete(entry.repo as IRepository<OwnedDoc>, doc.id)
      )
    );

    let deleted = 0;
    onProgress?.({ deleted, total });
    for (let i = 0; i < deletes.length; i += CHUNK) {
      const chunk = deletes.slice(i, i + CHUNK);
      await this.batch.commit(chunk);
      deleted += chunk.length;
      onProgress?.({ deleted, total });
    }

    // Onboarding restaurado: conta inicial "Conta" saldo 0 (igual
    // ao cadastro) + perfil apontando só para ela. Login, nome,
    // e-mail e tema não são tocados.
    const account = Account.create({
      userId,
      name: "Conta",
      balance: 0,
      transactionsIds: [],
      updatedAt: new Date(),
    });
    const updatedUser = user.update({
      accountsIds: [account.id],
      categoriesIds: [],
    });
    await this.batch.commit([
      stageSave(this.accountRepository, account),
      stageSave(this.userRepository, updatedUser),
    ]);

    return counts;
  }
}

/** Converte Date/Timestamp do Firestore para texto ISO no JSON. */
function toJsonSafe(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(toJsonSafe);
  if (value && typeof value === "object") {
    const maybeTimestamp = value as {
      toDate?: unknown;
      seconds?: unknown;
      nanoseconds?: unknown;
    };
    if (typeof maybeTimestamp.toDate === "function") {
      return (maybeTimestamp.toDate as () => Date)().toISOString();
    }
    if (
      typeof maybeTimestamp.seconds === "number" &&
      typeof maybeTimestamp.nanoseconds === "number"
    ) {
      return new Date(maybeTimestamp.seconds * 1000).toISOString();
    }
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [
        k,
        toJsonSafe(v),
      ])
    );
  }
  return value;
}
