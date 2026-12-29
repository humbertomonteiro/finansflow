"use client";

import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { IUser } from "@/domain/interfaces/user/IUser";
import { IAccount } from "@/domain/interfaces/account/IAccount";
import { ICategory } from "@/domain/interfaces/category/ICategory";
import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";
import { IGoal } from "@/domain/interfaces/goal/IGoal";
import { ICreditCard } from "@/domain/interfaces/creditcard/ICreditCard";
import { IInvestment } from "@/domain/interfaces/investment/IInvestment";

import { auth } from "@/infra/services/firebaseConfig";
import { onAuthStateChanged } from "firebase/auth";

import { TransactionRemovalScope } from "@/domain/enums/transaction/TransactionRemovalScope";

import { CardInvoiceResolver } from "@/utils/cardInvoices";
import { findOccurrence } from "@/domain/usecases/transaction/occurrences";
import { todayCivil } from "@/utils/civilDate";

export interface CcInvoiceAlert {
  cardId: string;
  cardName: string;
  cardColor: string;
  dueDate: Date;
  amount: number;
  status: "overdue" | "nearby";
}

import { UserRepositoryFirestore } from "@/infra/repositories/FirebaseUserRepository";
import { listAccountByUserController } from "@/controllers/account/ListAccountByUserController";
import { listCategoryController } from "@/controllers/category/ListCategoryController";
import { payerTransactionController } from "@/controllers/transaction/PayerTransactionController";
import { ListAllTransactionsController } from "@/controllers/transaction/ListAllTransactionsController";
import {
  editTransactionController,
  EditScope,
} from "@/controllers/transaction/EditTransactionController";
import { RemoveTransactionController } from "@/controllers/transaction/RemoveTransactionController";
import { RestoreTransactionController } from "@/controllers/transaction/RestoreTransactionController";
import type { TransactionUndoSnapshot } from "@/domain/usecases/transaction/RemoveTransactionUsecase";
import { useToast } from "@/app/contexts/ToastContext";
import { logoutController } from "@/controllers/user/LogoutController";
import { UpdateUserController } from "@/controllers/user/UpdateUserController";
import { updateAccountController } from "@/controllers/account/UpdateAccountController";
import { ListGoalsByUserController } from "@/controllers/goal/ListGoalsByUserController";
import { CreateGoalController } from "@/controllers/goal/CreateGoalController";
import { UpdateGoalController } from "@/controllers/goal/UpdateGoalController";
import { DeleteGoalController } from "@/controllers/goal/DeleteGoalController";
import { ListCreditCardsByUserController } from "@/controllers/creditcard/ListCreditCardsByUserController";
import { CreateCreditCardController } from "@/controllers/creditcard/CreateCreditCardController";
import { UpdateCreditCardController } from "@/controllers/creditcard/UpdateCreditCardController";
import { DeleteCreditCardController } from "@/controllers/creditcard/DeleteCreditCardController";
import { ListInvestmentsByUserController } from "@/controllers/investment/ListInvestmentsByUserController";
import { CreateInvestmentController } from "@/controllers/investment/CreateInvestmentController";
import { UpdateInvestmentController } from "@/controllers/investment/UpdateInvestmentController";
import { DeleteInvestmentController } from "@/controllers/investment/DeleteInvestmentController";

import { FilteredTransactionsListUsecase } from "@/domain/usecases/transaction/FilteredTransactionsListUsecase";
import { MetricsUsecase } from "@/domain/usecases/account/MetricsUsecase";
import { ProjectedBalanceUsecase } from "@/domain/usecases/account/ProjectedBalancedUsecase";
import {
  CategoryExpensesSummary,
  CalculateCategoryExpensesUsecase,
} from "@/domain/usecases/transaction/CalculateCategoryExpensesUsecase";

import { MetricsType } from "@/domain/usecases/account/MetricsUsecase";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import {
  AnnualMetricsUsecase,
  AnnualMetrics,
} from "@/domain/usecases/transaction/AnnualMetricsUsecase";

import { usePathname, useRouter } from "next/navigation";

const filteredTransactionsListUsecase = new FilteredTransactionsListUsecase();
const projectedBalanceUsecase = new ProjectedBalanceUsecase();

interface UserContextType {
  user: IUser | null;
  signed: boolean;
  setUser: (user: IUser | null) => void;
  accounts: IAccount[] | null;
  categories: ICategory[] | null;
  allTransactions: ITransaction[] | null;
  transactions: ITransaction[] | null;
  nearbyTransactions: ITransaction[] | null;
  overdueTransactions: ITransaction[] | null;
  paidTransactions: ITransaction[] | null;
  unpaidTransactions: ITransaction[] | null;
  addTransaction: (transaction: ITransaction) => void;
  filterTransactions: FiltersTransactios;
  setFilterTransactions: (filter: FiltersTransactios) => void;
  metrics: MetricsType | null;
  currentBalance: number;
  projectedBalance: number;
  monthlyMetrics: AnnualMetrics | null;
  dataCategoryExpenses: CategoryExpensesSummary | null;
  month: number;
  year: number;
  setMonth: (month: number) => void;
  setYear: (year: number) => void;
  payTransaction: (
    transactionId: string,
    paidAccountId?: string,
    overrideYear?: number,
    overrideMonth?: number
  ) => Promise<void>;
  editTransaction: (
    transactionId: string,
    newTransaction: Partial<ITransaction>
  ) => Promise<void>;
  removeTransaction: (
    transactionId: string,
    scope: TransactionRemovalScope,
    year?: number,
    month?: number
  ) => Promise<string>;
  updateTransaction: (updatedTransaction: ITransaction) => void;
  loading: boolean;
  /**
   * true depois do primeiro estado definitivo do Firebase Auth.
   * As guardas de rota só podem redirecionar para /login com isto
   * true — antes, a sessão ainda está sendo restaurada (F5).
   */
  isAuthReady: boolean;
  dataError: string | null;
  retryDataLoad: () => Promise<void>;
  logout: () => Promise<void>;
  updateUser: (userData: Partial<IUser>) => Promise<void>;
  /** Recarrega contas do servidor e devolve a lista fresca. */
  refreshAccounts: () => Promise<IAccount[] | null>;
  /** Recarrega transações do servidor e devolve a lista fresca. */
  refreshTransactions: () => Promise<ITransaction[] | null>;
  refreshCategories: () => Promise<void>;
  updateAccount: (
    accountId: string,
    props: { name?: string; balance?: number }
  ) => Promise<void>;
  goals: IGoal[] | null;
  addGoal: (categoryId: string, monthlyLimit: number) => Promise<void>;
  updateGoal: (goalId: string, monthlyLimit: number) => Promise<void>;
  deleteGoal: (goalId: string) => Promise<void>;
  creditCards: ICreditCard[] | null;
  addCreditCard: (props: {
    name: string;
    creditLimit: number;
    closingDay: number;
    dueDay: number;
    color: string;
  }) => Promise<void>;
  updateCreditCard: (
    cardId: string,
    props: Partial<Omit<ICreditCard, "id" | "userId">>
  ) => Promise<void>;
  deleteCreditCard: (cardId: string) => Promise<void>;
  refreshCreditCards: () => Promise<void>;
  refreshGoals: () => Promise<void>;
  refreshInvestments: () => Promise<void>;
  /** Fonte única da regra de fatura (ciclos, saldos, ciclo pagável). */
  cardInvoices: CardInvoiceResolver;
  ccInvoiceAlerts: CcInvoiceAlert[];
  investments: IInvestment[] | null;
  addInvestment: (
    transactionId: string,
    assetName: string,
    interestRate: number
  ) => Promise<void>;
  updateInvestment: (
    investmentId: string,
    props: { assetName?: string; interestRate?: number }
  ) => Promise<void>;
  deleteInvestment: (investmentId: string) => Promise<void>;
}

export const UserContext = createContext<UserContextType>({
  user: null,
  signed: false,
  setUser: () => {},
  accounts: null,
  categories: null,
  allTransactions: null,
  transactions: null,
  nearbyTransactions: null,
  overdueTransactions: null,
  paidTransactions: null,
  unpaidTransactions: null,
  addTransaction: () => {},
  filterTransactions: "all",
  setFilterTransactions: () => {},
  metrics: null,
  currentBalance: 0,
  projectedBalance: 0,
  monthlyMetrics: null,
  dataCategoryExpenses: null,
  month: 0,
  year: 0,
  setMonth: () => {},
  setYear: () => {},
  payTransaction: async () => {},
  editTransaction: async () => {},
  removeTransaction: async () => "x",
  updateTransaction: () => {},
  loading: true,
  isAuthReady: false,
  dataError: null,
  retryDataLoad: async () => {},
  logout: async () => {},
  updateUser: async () => {},
  refreshAccounts: async () => null,
  refreshTransactions: async () => null,
  refreshCategories: async () => {},
  updateAccount: async () => {},
  goals: null,
  addGoal: async () => {},
  updateGoal: async () => {},
  deleteGoal: async () => {},
  creditCards: null,
  addCreditCard: async () => {},
  updateCreditCard: async () => {},
  deleteCreditCard: async () => {},
  refreshCreditCards: async () => {},
  refreshGoals: async () => {},
  refreshInvestments: async () => {},
  cardInvoices: new CardInvoiceResolver([], []),
  ccInvoiceAlerts: [],
  investments: null,
  addInvestment: async () => {},
  updateInvestment: async () => {},
  deleteInvestment: async () => {},
});

type FiltersTransactios = "all" | "paid" | "unpaid" | "nearby" | "overdue";

export const UserProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<IUser | null>(null);
  const [month, setMonth] = useState<number>(new Date().getMonth() + 1);
  const [year, setYear] = useState<number>(new Date().getFullYear());
  const [accounts, setAccounts] = useState<IAccount[] | null>(null);
  const [categories, setCategories] = useState<ICategory[] | null>(null);
  const [allTransactions, setAllTransactions] = useState<ITransaction[] | null>(
    null
  );
  const [transactions, setTransactions] = useState<ITransaction[] | null>(null);
  const [nearbyTransactions, setNearbyTransactions] = useState<
    ITransaction[] | null
  >(null);
  const [overdueTransactions, setOverdueTransactions] = useState<
    ITransaction[] | null
  >(null);
  const [paidTransactions, setPaidTransactions] = useState<
    ITransaction[] | null
  >(null);
  const [unpaidTransactions, setUnpaidTransactions] = useState<
    ITransaction[] | null
  >(null);
  const [filterTransactions, setFilterTransactions] =
    useState<FiltersTransactios>("all");
  const [metrics, setMetrics] = useState<MetricsType | null>(null);
  const [currentBalance, setCurrentBalance] = useState(0);
  const [projectedBalance, setProjectedBalance] = useState<number>(0);
  const [monthlyMetrics, setMonthlyMetrics] = useState<AnnualMetrics | null>(
    null
  );
  const [dataCategoryExpenses, setDataCategoryExpenses] =
    useState<CategoryExpensesSummary | null>(null);
  const [goals, setGoals] = useState<IGoal[] | null>(null);
  const [investments, setInvestments] = useState<IInvestment[] | null>(null);
  const [creditCards, setCreditCards] = useState<ICreditCard[] | null>(null);
  const [ccInvoiceAlerts, setCcInvoiceAlerts] = useState<CcInvoiceAlert[]>([]);
  // Começa true: até o primeiro onAuthStateChanged, a sessão está
  // sendo restaurada e nenhuma guarda pode concluir "deslogado".
  const [loading, setLoading] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const toast = useToast();
  // Fila de toggles: pagar/desmarcar roda um por vez neste cliente.
  // Sem ela, "resolver todos" disparava toggles em paralelo que
  // liam o mesmo saldo e se sobrescreviam (saldo errado). O servidor
  // também decide em transação atômica; a fila mantém o cache local
  // (contas/saldo total) coerente com a ordem das respostas.
  const payQueueRef = useRef<Promise<unknown>>(Promise.resolve());

  const cardInvoices = useMemo(
    () => new CardInvoiceResolver(creditCards ?? [], allTransactions ?? []),
    [creditCards, allTransactions]
  );

  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setLoading(true);

      try {
        if (firebaseUser) {
          let resolved: IUser | null = null;

          if (typeof window !== "undefined") {
            const cached = localStorage.getItem("user-finan-flow");
            if (cached) {
              const parsed = JSON.parse(cached) as IUser;
              // Sessão por UID (S3): o cache só vale para o próprio uid.
              if (parsed.id === firebaseUser.uid) {
                resolved = parsed;
              } else {
                localStorage.removeItem("user-finan-flow");
              }
            }
          }

          if (!resolved) {
            const repo = new UserRepositoryFirestore();
            const fetched = await repo.findById(firebaseUser.uid);
            if (fetched) {
              resolved = fetched.toJSON();
              if (typeof window !== "undefined") {
                localStorage.setItem("user-finan-flow", JSON.stringify(resolved));
              }
            }
          }

          setUser(resolved);
          setDataError(null);
        } else {
          setUser(null);
          if (typeof window !== "undefined") {
            localStorage.removeItem("user-finan-flow");
          }
        }
      } catch (error) {
        console.error("Error restoring session:", error);
        setDataError("Não foi possível carregar sua sessão. Tente novamente.");
      }
      setIsAuthReady(true);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    // Rotas públicas não exigem sessão: sem esta isenção, a guarda
    // redirecionava /register e / para /login e o cadastro ficava
    // inalcançável para quem não está logado.
    const publicPaths = ["/", "/login", "/register"];
    if (isAuthReady && !user && !publicPaths.includes(pathname)) {
      router.push("/login");
    }
  }, [isAuthReady, user, pathname, router]);



  // Saldo projetado = saldo atual + todos os payments não pagos com vencimento ≤ mês navegado.
  // Responde à navegação de mês: navegar para o futuro acumula os próximos pendentes.
  // useEffect(() => {
  //   if (!allTransactions) {
  //     setProjectedBalance(currentBalance);
  //     return;
  //   }

  //   const sign = (t: ITransaction) =>
  //     t.type === TransactionTypes.DEPOSIT ? 1 : -1;

  //   let pending = 0;

  //   for (const t of allTransactions) {
  //     if (t.type === TransactionTypes.TRANSFER) continue;

  //     if (t.kind === TransactionKind.SIMPLE) {
  //       for (const p of t.paymentHistory) {
  //         if (p.isPaid) continue;
  //         const d = new Date(p.dueDate);
  //         if (
  //           d.getFullYear() < year ||
  //           (d.getFullYear() === year && d.getMonth() + 1 <= month)
  //         ) {
  //           pending += sign(t) * p.amount;
  //         }
  //       }
  //     } else if (t.kind === TransactionKind.INSTALLMENT) {
  //       const excl = t.recurrence?.excludedInstallments ?? [];
  //       t.paymentHistory.forEach((p, idx) => {
  //         if (excl.includes(idx + 1)) return;
  //         if (p.isPaid) return;
  //         const d = new Date(p.dueDate);
  //         if (
  //           d.getFullYear() < year ||
  //           (d.getFullYear() === year && d.getMonth() + 1 <= month)
  //         ) {
  //           pending += sign(t) * p.amount;
  //         }
  //       });
  //     } else if (t.kind === TransactionKind.FIXED) {
  //       const startDate = new Date(t.dueDate);
  //       const endDate = t.recurrence?.endDate
  //         ? new Date(t.recurrence.endDate)
  //         : null;
  //       const excl = (t.recurrence?.excludedFixeds ?? []) as Array<{
  //         year: number;
  //         month: number;
  //       }>;

  //       let y = startDate.getFullYear();
  //       let m = startDate.getMonth() + 1;

  //       while (y < year || (y === year && m <= month)) {
  //         const occ = new Date(y, m - 1, startDate.getDate());
  //         if (endDate && occ > endDate) break;

  //         const isExcluded = excl.some((ef) => ef.year === y && ef.month === m);
  //         if (!isExcluded) {
  //           const payRecord = t.paymentHistory.find((p) => {
  //             const d = new Date(p.dueDate);
  //             return d.getFullYear() === y && d.getMonth() + 1 === m;
  //           });
  //           if (!(payRecord?.isPaid ?? false)) {
  //             pending += sign(t) * (payRecord?.amount ?? t.amount);
  //           }
  //         }

  //         m++;
  //         if (m > 12) {
  //           m = 1;
  //           y++;
  //         }
  //       }
  //     }
  //   }

  //   // setProjectedBalance(currentBalance + pending);
  //   const dateToday = new Date();

  //   let metricsFutureBalance = metrics?.futureBalance ?? 0;
  //   let metricsRevenuesPaid = metrics?.revenuesPaid ?? 0;
  //   let newBalance = metrics?.futureBalance ?? 0;

  //   setProjectedBalance(
  //     currentBalance + metricsFutureBalance - metricsRevenuesPaid
  //   );
  // }, [allTransactions, currentBalance, year, month, metrics]);
  useEffect(() => {
    let cancelled = false;

    (async () => {
      const result = await projectedBalanceUsecase.execute(
        allTransactions,
        currentBalance,
        year,
        month,
        cardInvoices
      );
      if (!cancelled) setProjectedBalance(result);
    })();

    return () => {
      cancelled = true;
    };
  }, [allTransactions, currentBalance, year, month, cardInvoices]);

  // Alertas de fatura: fonte única é o CardInvoiceResolver (B9/B22).
  useEffect(() => {
    if (!creditCards || !allTransactions) {
      setCcInvoiceAlerts([]);
      return;
    }

    const today = todayCivil();
    const alerts: CcInvoiceAlert[] = [];

    for (const card of creditCards) {
      const cycle = cardInvoices.getPayableCycle(card.id);
      if (!cycle || cycle.remaining <= 0) continue;
      const days = Math.round(
        (cycle.dueDate.getTime() - today.getTime()) / 86_400_000
      );
      if (days < 0) {
        alerts.push({
          cardId: card.id,
          cardName: card.name,
          cardColor: card.color,
          dueDate: cycle.dueDate,
          amount: cycle.remaining,
          status: "overdue",
        });
      } else if (days <= 5) {
        alerts.push({
          cardId: card.id,
          cardName: card.name,
          cardColor: card.color,
          dueDate: cycle.dueDate,
          amount: cycle.remaining,
          status: "nearby",
        });
      }
    }

    setCcInvoiceAlerts(alerts);
  }, [allTransactions, creditCards, cardInvoices]);

  const logout = async () => {
    setLoading(true);
    try {
      await logoutController();
      setUser(null);
      if (typeof window !== "undefined") {
        localStorage.removeItem("user-finan-flow");
      }
      router.push("/login");
    } catch (error) {
      console.error("Logout error:", error);
      throw new Error("Erro ao fazer logout");
    } finally {
      setLoading(false);
    }
  };

  const updateUser = async (
    userData: Partial<IUser & { password: string }>
  ) => {
    if (!user) {
      throw new Error("Nenhum usuário logado");
    }
    setLoading(true);
    try {
      const updatedUser = await UpdateUserController(user.id, {
        name: userData.name,
      });
      setUser(updatedUser);
      if (typeof window !== "undefined") {
        localStorage.setItem("user-finan-flow", JSON.stringify(updatedUser));
      }
    } catch (error) {
      console.error("Error updating user:", error);
      throw new Error("Falha ao atualizar usuário: " + error);
    } finally {
      setLoading(false);
    }
  };

  const fetchAccounts = useCallback(async (): Promise<IAccount[] | null> => {
    if (!user) return null;
    try {
      const accounts = await listAccountByUserController(user.id);
      const totalBalance = accounts.reduce(
        (sum, account) => sum + account.balance,
        0
      );
      setCurrentBalance(totalBalance);
      setAccounts(accounts);
      return accounts;
    } catch (error) {
      console.error("Error fetching accounts:", error);
      return null;
    }
  }, [user]);

  // Exposto publicamente para que Settings possa recarregar após criar/remover conta
  const refreshAccounts = async () => fetchAccounts();

  const refreshTransactions = async () => fetchAllTransactions();

  // Exposto publicamente para que Settings possa recarregar após criar/remover categoria
  const refreshCategories = async () => {
    await fetchCategories();
  };

  const fetchAllTransactions = useCallback(async (): Promise<
    ITransaction[] | null
  > => {
    if (!user) return null;
    try {
      const transactions = await ListAllTransactionsController(
        (accounts ?? []).map((a) => a.id),
        (creditCards ?? []).map((c) => c.id)
      );
      setAllTransactions(transactions);
      setDataError(null);
      return transactions;
    } catch (error) {
      console.error("Error fetching all transactions:", error);
      setDataError("Não foi possível carregar suas transações.");
      return null;
    }
  }, [user, accounts, creditCards]);

  const fetchCategories = useCallback(async () => {
    if (user) {
      try {
        const categories = await listCategoryController(user.id);
        setCategories(categories);
      } catch (error) {
        console.error("Error fetching categories:", error);
      }
    }
  }, [user]);

  const fetchGoals = useCallback(async () => {
    if (user) {
      try {
        const data = await ListGoalsByUserController(user.id);
        setGoals(data);
      } catch (error) {
        console.error("Error fetching goals:", error);
      }
    }
  }, [user]);

  const fetchCreditCards = useCallback(async () => {
    if (user) {
      try {
        const data = await ListCreditCardsByUserController(user.id);
        setCreditCards(data);
      } catch (error) {
        console.error("Error fetching credit cards:", error);
      }
    }
  }, [user]);

  const refreshCreditCards = async () => {
    await fetchCreditCards();
  };

  const refreshGoals = async () => {
    await fetchGoals();
  };

  const addCreditCard = async (props: {
    name: string;
    creditLimit: number;
    closingDay: number;
    dueDay: number;
    color: string;
  }) => {
    if (!user) throw new Error("Nenhum usuário logado");
    const newCard = await CreateCreditCardController(user.id, props);
    setCreditCards((prev) => (prev ? [...prev, newCard] : [newCard]));
  };

  const updateCreditCard = async (
    cardId: string,
    props: Partial<Omit<ICreditCard, "id" | "userId">>
  ) => {
    const updated = await UpdateCreditCardController(cardId, props);
    setCreditCards((prev) =>
      prev ? prev.map((c) => (c.id === cardId ? updated : c)) : [updated]
    );
  };

  const deleteCreditCard = async (cardId: string) => {
    const card = creditCards?.find((c) => c.id === cardId);
    try {
      await DeleteCreditCardController(cardId);
      setCreditCards((prev) =>
        prev ? prev.filter((c) => c.id !== cardId) : []
      );
      toast.success(
        card ? `Cartão "${card.name}" apagado.` : "Cartão apagado."
      );
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível apagar o cartão. Tente novamente."
      );
      throw error;
    }
  };

  const addGoal = async (categoryId: string, monthlyLimit: number) => {
    if (!user) throw new Error("Nenhum usuário logado");
    const newGoal = await CreateGoalController(
      user.id,
      categoryId,
      monthlyLimit
    );
    setGoals((prev) => (prev ? [...prev, newGoal] : [newGoal]));
  };

  const updateGoal = async (goalId: string, monthlyLimit: number) => {
    const updated = await UpdateGoalController(goalId, monthlyLimit);
    setGoals((prev) =>
      prev ? prev.map((g) => (g.id === goalId ? updated : g)) : [updated]
    );
  };

  const deleteGoal = async (goalId: string) => {
    try {
      await DeleteGoalController(goalId);
      setGoals((prev) => (prev ? prev.filter((g) => g.id !== goalId) : []));
      toast.success("Meta apagada.");
    } catch (error) {
      toast.error("Não foi possível apagar a meta. Tente novamente.");
      throw error;
    }
  };

  const fetchInvestments = useCallback(async () => {
    if (user) {
      try {
        const data = await ListInvestmentsByUserController(user.id);
        setInvestments(data);
      } catch (error) {
        console.error("Error fetching investments:", error);
      }
    }
  }, [user]);

  const refreshInvestments = async () => {
    await fetchInvestments();
  };

  const addInvestment = async (
    transactionId: string,
    assetName: string,
    interestRate: number
  ) => {
    if (!user) throw new Error("Nenhum usuário logado");
    const newInvestment = await CreateInvestmentController(
      user.id,
      transactionId,
      assetName,
      interestRate
    );
    setInvestments((prev) =>
      prev ? [...prev, newInvestment] : [newInvestment]
    );
  };

  const updateInvestment = async (
    investmentId: string,
    props: { assetName?: string; interestRate?: number }
  ) => {
    const updated = await UpdateInvestmentController(investmentId, props);
    setInvestments((prev) =>
      prev ? prev.map((i) => (i.id === investmentId ? updated : i)) : [updated]
    );
  };

  const deleteInvestment = async (investmentId: string) => {
    try {
      await DeleteInvestmentController(investmentId);
      setInvestments((prev) =>
        prev ? prev.filter((i) => i.id !== investmentId) : []
      );
      toast.success("Classificação de investimento removida.");
    } catch (error) {
      toast.error(
        "Não foi possível remover a classificação. Tente novamente."
      );
      throw error;
    }
  };

  const fetchTransactions = useCallback(async () => {
    if (allTransactions) {
      const transactions = await filteredTransactionsListUsecase.execute(
        allTransactions,
        "all",
        year,
        month
      );
      const nearbyTransaction = await filteredTransactionsListUsecase.execute(
        allTransactions,
        "nearby",
        year,
        month
      );
      const overdueTransaction = await filteredTransactionsListUsecase.execute(
        allTransactions,
        "overdue"
      );
      const paidTransaction = await filteredTransactionsListUsecase.execute(
        allTransactions,
        "paid",
        year,
        month
      );
      const unpaidTransaction = await filteredTransactionsListUsecase.execute(
        allTransactions,
        "unpaid",
        year,
        month
      );

      setTransactions(transactions);
      // Transações de CC não são obrigações diretas — excluir de nearby/overdue
      setNearbyTransactions(nearbyTransaction.filter((t) => !t.creditCardId));
      setOverdueTransactions(overdueTransaction.filter((t) => !t.creditCardId));
      setPaidTransactions(paidTransaction);
      setUnpaidTransactions(unpaidTransaction);

      if (categories) {
        const dataCategoryExpense =
          new CalculateCategoryExpensesUsecase().execute(
            allTransactions,
            categories,
            year,
            month,
            cardInvoices
          );
        setDataCategoryExpenses(dataCategoryExpense);
      }
    }
  }, [allTransactions, year, month, categories, cardInvoices]);

  const fetchMetrics = useCallback(async () => {
    if (user) {
      try {
        const metrics = await new MetricsUsecase().execute(
          allTransactions,
          accounts,
          month,
          year,
          cardInvoices
        );
        setMetrics(metrics);
      } catch (error) {
        console.error("Error fetching metrics:", error);
      }
    }
  }, [user, allTransactions, accounts, month, year, cardInvoices]);

  const fetchAnnualMetrics = useCallback(async () => {
    if (user && allTransactions) {
      try {
        setLoading(true);
        const annualData = await new AnnualMetricsUsecase().execute(
          allTransactions,
          year,
          cardInvoices
        );
        setMonthlyMetrics(annualData);
      } catch (error) {
        console.error("Error fetching annual metrics:", error);
      } finally {
        setLoading(false);
      }
    }
  }, [user, allTransactions, year, cardInvoices]);

  // Efeitos de carga de dados: declarados depois dos fetchers
  // memoizados para que as dependências sejam completas sem
  // referências a variáveis ainda não declaradas.
  useEffect(() => {
    if (user) {
      fetchAccounts();
      fetchCategories();
      fetchGoals();
      fetchInvestments();
      fetchCreditCards();
    }
  }, [user, fetchAccounts, fetchCategories, fetchGoals, fetchInvestments, fetchCreditCards]);

  useEffect(() => {
    if (accounts) {
      fetchAllTransactions();
    }
  }, [accounts, fetchAllTransactions]);

  useEffect(() => {
    if (allTransactions) {
      fetchTransactions();
    }
  }, [allTransactions, filterTransactions, fetchTransactions]);

  useEffect(() => {
    if (allTransactions) {
      fetchMetrics();
    }
  }, [allTransactions, fetchMetrics]);

  useEffect(() => {
    if (allTransactions && year) {
      fetchAnnualMetrics();
    }
  }, [allTransactions, year, fetchAnnualMetrics]);

  const updateTransaction = (updatedTransaction: ITransaction) => {
    setAllTransactions((prevTransactions) => {
      if (!prevTransactions) return null;
      return prevTransactions.map((t) =>
        t.id === updatedTransaction.id ? updatedTransaction : t
      );
    });
  };

  const payTransaction = (
    transactionId: string,
    paidAccountId?: string,
    overrideYear?: number,
    overrideMonth?: number
  ): Promise<void> => {
    const run = async () => {
      const effectiveYear = overrideYear ?? year;
      const effectiveMonth = overrideMonth ?? month;
      try {
        if (!user || currentBalance === null) return;
        const localTx = allTransactions?.find((t) => t.id === transactionId);
        const localOccurrence = localTx
          ? findOccurrence(localTx, effectiveYear, effectiveMonth)
          : null;
        const targetPaid = localOccurrence ? !localOccurrence.isPaid : undefined;
        const updatedTransaction = await payerTransactionController(
          transactionId,
          effectiveYear,
          effectiveMonth,
          paidAccountId,
          targetPaid
        );
        if (!updatedTransaction) return;

        updateTransaction(updatedTransaction);

        if (updatedTransaction.type === TransactionTypes.TRANSFER) {
          // Transferência entre contas próprias: saldo total não muda,
          // mas os saldos individuais mudam — recarrega do Firestore
          await fetchAccounts();
          return;
        }

        // Compra no cartão não mexe em saldo bancário: nada a ajustar
        // no cache (antes o total local era mexido mesmo assim).
        if (updatedTransaction.creditCardId) return;

        const paymentRecord = updatedTransaction.paymentHistory.find(
          (payment) =>
            payment.dueDate.getUTCFullYear() === effectiveYear &&
            payment.dueDate.getUTCMonth() + 1 === effectiveMonth
        );
        if (!paymentRecord) {
          await fetchAccounts();
          return;
        }

        // Só ajusta o cache se o estado realmente mudou. Toggle
        // idempotente (já estava no estado desejado) não pode somar
        // de novo no saldo local.
        const changed = localOccurrence
          ? paymentRecord.isPaid !== localOccurrence.isPaid
          : null;
        if (changed === false) return;
        if (changed === null) {
          await fetchAccounts();
          return;
        }

        const accountToAdjust = paymentRecord.isPaid
          ? (paymentRecord.paidAccountId ?? updatedTransaction.accountId)
          : (localOccurrence?.entry.paidAccountId ??
            updatedTransaction.accountId);
        const signed =
          updatedTransaction.type === TransactionTypes.DEPOSIT
            ? paymentRecord.amount
            : updatedTransaction.type === TransactionTypes.WITHDRAW
              ? -paymentRecord.amount
              : 0;
        const delta = paymentRecord.isPaid ? signed : -signed;
        if (!accountToAdjust || delta === 0) {
          await fetchAccounts();
          return;
        }
        // Mantém contas e saldo total em sincronia com o servidor:
        // o diagnóstico usa `accounts`, que antes ficava velho após
        // cada toggle e mostrava diferença falsa.
        setAccounts((prev) => {
          if (!prev) return prev;
          const next = prev.map((a) =>
            a.id === accountToAdjust
              ? { ...a, balance: Math.round((a.balance + delta) * 100) / 100 }
              : a
          );
          setCurrentBalance(next.reduce((sum, a) => sum + a.balance, 0));
          return next;
        });
      } catch (error) {
        console.error("PayTransaction error:", error);
      }
    };
    const result = payQueueRef.current.then(run, run);
    payQueueRef.current = result.catch(() => undefined);
    return result;
  };

  const editTransaction = async (
    transactionId: string,
    newTransaction: Partial<ITransaction>
  ): Promise<void> => {
    setLoading(true);
    try {
      const updatedTransaction = await editTransactionController(
        transactionId,
        newTransaction,
        EditScope.ALL
      );

      setAllTransactions((prevTransactions) => {
        if (!prevTransactions) return null;
        return prevTransactions.map((t) =>
          t.id === updatedTransaction.id ? updatedTransaction : t
        );
      });
      // Editar valor/conta de pagamento feito move saldo: o cache de
      // contas precisa acompanhar, senão o diagnóstico diverge.
      await fetchAccounts();
    } catch (error) {
      console.error("Failed to edit transaction:", error);
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const restoreTransaction = async (snapshot: TransactionUndoSnapshot) => {
    await RestoreTransactionController(snapshot);
    // Recarrega do servidor: transação, saldos e investimentos
    // voltam exatamente como estavam antes da exclusão.
    await fetchAllTransactions();
    await fetchAccounts();
    if (snapshot.deletedInvestments.length > 0) {
      await fetchInvestments();
    }
  };

  const removeTransaction = async (
    transactionId: string,
    scope: TransactionRemovalScope = TransactionRemovalScope.ALL
  ): Promise<string> => {
    const removedTx = allTransactions?.find((t) => t.id === transactionId);
    setLoading(true);
    try {
      const { message, balanceUpdate, needsAccountRefresh, undo } =
        await RemoveTransactionController(transactionId, scope, year, month);

      if (scope === TransactionRemovalScope.ALL) {
        setAllTransactions((prevTransactions) =>
          prevTransactions
            ? prevTransactions.filter((t) => t.id !== transactionId)
            : null
        );
        // A etiqueta de investimento vinculada sai no mesmo commit
        // atômico da remoção (snapshot em `undo.deletedInvestments`).
        if (undo && undo.deletedInvestments.length > 0) {
          const deletedIds = new Set(undo.deletedInvestments.map((i) => i.id));
          setInvestments((prev) =>
            prev ? prev.filter((i) => !deletedIds.has(i.id)) : []
          );
        }
      } else {
        // Escopos parciais alteram exclusões/endDate no servidor:
        // recarrega a lista em vez de recalcular datas localmente.
        await fetchAllTransactions();
      }

      if (needsAccountRefresh) {
        await fetchAccounts();
      } else {
        setCurrentBalance(balanceUpdate);
      }

      if (undo) {
        const description = removedTx?.description || "Transação";
        const scopeLabel =
          scope === TransactionRemovalScope.CURRENT_MONTH
            ? `Ocorrência de "${description}" apagada.`
            : scope === TransactionRemovalScope.FROM_MONTH_ONWARD
              ? `"${description}" apagada deste mês em diante.`
              : `"${description}" apagada.`;
        toast.undo(scopeLabel, async () => {
          try {
            await restoreTransaction(undo);
            toast.success(`"${description}" restaurada.`);
          } catch (error) {
            console.error("Failed to restore transaction:", error);
            toast.error(
              "Não foi possível desfazer a exclusão. Tente novamente."
            );
          }
        });
      }

      return message;
    } catch (error) {
      console.error("Failed to remove transaction:", error);
      toast.error("Não foi possível apagar a transação. Tente novamente.");
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const addTransaction = async (newTransaction: ITransaction) => {
    setAllTransactions((prevTransactions) => {
      const updatedTransactions = prevTransactions
        ? [...prevTransactions, newTransaction]
        : [newTransaction];
      return updatedTransactions;
    });
  };

  const updateAccount = async (
    accountId: string,
    props: { name?: string; balance?: number }
  ) => {
    if (!user) throw new Error("Nenhum usuário logado");
    setLoading(true);
    try {
      const updated = await updateAccountController(accountId, user.id, props);
      // Atualiza o estado local sem novo fetch ao Firebase
      setAccounts((prev) => {
        if (!prev) return prev;
        const next = prev.map((a) => (a.id === updated.id ? updated : a));
        const total = next.reduce((sum, a) => sum + a.balance, 0);
        setCurrentBalance(total);
        return next;
      });
      // Ajuste de saldo gera lançamento pago no servidor; sem
      // recarregar as transações, o diagnóstico calculava sem ele.
      if (props.balance !== undefined) {
        await fetchAllTransactions();
      }
    } catch (error) {
      console.error("Error updating account:", error);
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const retryDataLoad = async () => {
    setDataError(null);
    await Promise.all([
      fetchAccounts(),
      fetchCategories(),
      fetchGoals(),
      fetchInvestments(),
      fetchCreditCards(),
    ]);
    await fetchAllTransactions();
  };

  const contextValue = useMemo<UserContextType>(
    () => ({
        user,
        signed: !!user,
        setUser,
        accounts,
        categories,
        allTransactions,
        transactions,
        nearbyTransactions,
        overdueTransactions,
        paidTransactions,
        unpaidTransactions,
        addTransaction,
        filterTransactions,
        setFilterTransactions,
        metrics,
        currentBalance,
        projectedBalance,
        monthlyMetrics,
        dataCategoryExpenses,
        month,
        year,
        setMonth,
        setYear,
        payTransaction,
        editTransaction,
        removeTransaction,
        updateTransaction,
        loading,
        isAuthReady,
        dataError,
        retryDataLoad,
        logout,
        updateUser,
        refreshAccounts,
        refreshTransactions,
        refreshCategories,
        updateAccount,
        goals,
        addGoal,
        updateGoal,
        deleteGoal,
        creditCards,
        addCreditCard,
        updateCreditCard,
        deleteCreditCard,
        refreshCreditCards,
        refreshGoals,
        refreshInvestments,
        cardInvoices,
        ccInvoiceAlerts,
        investments,
        addInvestment,
        updateInvestment,
        deleteInvestment,
    }),
    // Os handlers capturam apenas os estados listados; qualquer
    // mudança neles recalcula o valor (B25).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      user, accounts, categories, allTransactions, transactions,
      nearbyTransactions, overdueTransactions, paidTransactions,
      unpaidTransactions, filterTransactions, metrics, currentBalance,
      projectedBalance, monthlyMetrics, dataCategoryExpenses, month,
      year, loading, isAuthReady, dataError, goals, creditCards, cardInvoices,
      ccInvoiceAlerts, investments,
    ]
  );

  return (
    <UserContext.Provider value={contextValue}>
      {dataError && (
        <div
          role="alert"
          style={{
            display: "flex",
            gap: "12px",
            alignItems: "center",
            justifyContent: "center",
            padding: "10px 16px",
            background: "#7f1d1d",
            color: "#fff",
            fontSize: "14px",
          }}
        >
          <span>{dataError}</span>
          <button
            type="button"
            onClick={() => void retryDataLoad()}
            style={{
              border: "1px solid #fff",
              borderRadius: "var(--radius-control)",
              padding: "4px 12px",
              background: "transparent",
              color: "#fff",
              cursor: "pointer",
            }}
          >
            Tentar novamente
          </button>
        </div>
      )}
      {children}
    </UserContext.Provider>
  );
};
