"use client";

import { Title } from "../../components/shared/Title";
import { EmptyState, LoadingState } from "@/app/components/shared/PageStates";
import { BoxUser } from "@/app/components/shared/BoxUser";
import { ConfirmDialog } from "@/app/components/shared/ConfirmDialog";

import {
  MdOutlineAccountBalance,
  MdOutlineCategory,
  MdOutlineBalance,
  MdOutlineReplay,
  MdAdd,
  MdDelete,
  MdCheck,
} from "react-icons/md";
import { IoExitOutline } from "react-icons/io5";
import { BsCreditCard2Front } from "react-icons/bs";
import { FiAlertCircle, FiCreditCard, FiDollarSign, FiLoader, FiActivity } from "react-icons/fi";
import {
  BalanceDiagnosticUsecase,
  AccountDiagnostic,
} from "@/domain/usecases/account/BalanceDiagnosticUsecase";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useUser } from "@/app/hooks/useUser";
import { IAccount } from "@/domain/interfaces/account/IAccount";
import { ICategory } from "@/domain/interfaces/category/ICategory";

import { createAccountController } from "@/controllers/account/CreateAccountController";
import { removeAccountController } from "@/controllers/account/RemoveAccountController";
import { CreateCategoryController } from "@/controllers/category/CreateCategoryController";
import { removeCategoryController } from "@/controllers/category/RemoveCategoryController";
import {
  formatSignedMoneyInput,
  maskMoneyInput,
  maskSignedMoneyInput,
  parseMoneyInput,
  parseSignedMoneyInput,
} from "@/utils/money";
import { reconcileAccountBalanceController } from "@/controllers/account/ReconcileAccountBalanceController";
import {
  exportResetBackupController,
  resetInventoryController,
  resetUserDataController,
} from "@/controllers/user/ResetUserDataController";
import type {
  ResetInventory,
  ResetProgress,
} from "@/domain/usecases/user/ResetUserDataUsecase";

type ActivePanel =
  | null
  | "accounts"
  | "credit-cards"
  | "categories"
  | "balance"
  | "reset"
  | "diagnostic";

export default function Settings() {
  const {
    user,
    logout,
    loading,
    isAuthReady,
    accounts,
    categories,
    allTransactions,
    refreshAccounts,
    refreshTransactions,
    refreshCategories,
    updateAccount,
    creditCards,
    addCreditCard,
    deleteCreditCard,
    refreshCreditCards,
    refreshGoals,
    refreshInvestments,
  } = useUser();
  const router = useRouter();
  const [activePanel, setActivePanel] = useState<ActivePanel>(null);

  // --- Contas ---
  const [newAccountName, setNewAccountName] = useState("");
  const [newAccountBalance, setNewAccountBalance] = useState("");
  const [accountError, setAccountError] = useState<string | null>(null);
  const [accountLoading, setAccountLoading] = useState(false);
  const [accountSuccess, setAccountSuccess] = useState<string | null>(null);

  // --- Categorias ---
  const [newCategoryName, setNewCategoryName] = useState("");
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [categoryLoading, setCategoryLoading] = useState(false);
  const [categorySuccess, setCategorySuccess] = useState<string | null>(null);

  // --- Cartões de Crédito ---
  const [newCardName, setNewCardName] = useState("");
  const [newCardLimit, setNewCardLimit] = useState("");
  const [newCardClosingDay, setNewCardClosingDay] = useState("");
  const [newCardDueDay, setNewCardDueDay] = useState("");
  const [newCardColor, setNewCardColor] = useState("#7c3aed");
  const [cardError, setCardError] = useState<string | null>(null);
  const [cardLoading, setCardLoading] = useState(false);
  const [cardSuccess, setCardSuccess] = useState<string | null>(null);

  // --- Diagnóstico de Saldo ---
  const [diagnosticData, setDiagnosticData] = useState<
    AccountDiagnostic[] | null
  >(null);
  const [diagnosticLoading, setDiagnosticLoading] = useState(false);
  const [diagnosticError, setDiagnosticError] = useState<string | null>(null);
  const [diagnosticSuccess, setDiagnosticSuccess] = useState<string | null>(
    null
  );
  const [pendingReconcile, setPendingReconcile] = useState<{
    diagnostic: AccountDiagnostic;
    mode: "cache" | "ledger";
    targetBalance?: number;
  } | null>(null);
  const [realBalanceInput, setRealBalanceInput] = useState<
    Record<string, string>
  >({});
  const [reconcileLoading, setReconcileLoading] = useState(false);

  // --- Começar do zero ---
  const [resetInventory, setResetInventory] =
    useState<ResetInventory | null>(null);
  const [resetLoading, setResetLoading] = useState(false);
  const [resetBackupLoading, setResetBackupLoading] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState("");
  const [resetPending, setResetPending] = useState(false);
  const [resetProgress, setResetProgress] = useState<ResetProgress | null>(
    null
  );
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetSuccess, setResetSuccess] = useState<string | null>(null);

  const loadResetInventory = async () => {
    setResetError(null);
    try {
      setResetInventory(await resetInventoryController());
    } catch (error) {
      setResetError(
        error instanceof Error
          ? error.message
          : "Não foi possível contar seus dados."
      );
    }
  };

  const downloadResetBackup = async () => {
    setResetBackupLoading(true);
    setResetError(null);
    try {
      const backup = await exportResetBackupController();
      const blob = new Blob([JSON.stringify(backup, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `finans-flow-backup-${new Date()
        .toISOString()
        .slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      setResetError(
        error instanceof Error
          ? error.message
          : "Não foi possível gerar o backup."
      );
    } finally {
      setResetBackupLoading(false);
    }
  };

  const confirmReset = async () => {
    setResetLoading(true);
    setResetError(null);
    setResetSuccess(null);
    setResetProgress(null);
    try {
      const counts = await resetUserDataController((progress) =>
        setResetProgress(progress)
      );
      setResetPending(false);
      setResetConfirmText("");
      setDiagnosticData(null);
      // Cache local limpo: recarrega tudo do servidor (tema e
      // login ficam). Saldo nasce zero, derivado de nenhuma
      // transação confirmada.
      await Promise.all([
        refreshAccounts(),
        refreshTransactions(),
        refreshCategories(),
        refreshCreditCards(),
        refreshGoals(),
        refreshInvestments(),
      ]);
      setResetSuccess(
        `Pronto: ${counts.total} ${
          counts.total === 1 ? "item apagado" : "itens apagados"
        }. Conta inicial recriada com saldo zero.`
      );
      await loadResetInventory();
    } catch (error) {
      setResetPending(false);
      setResetError(
        error instanceof Error
          ? `${error.message} Parte dos dados pode já ter sido apagada — toque em apagar de novo para retomar de onde parou.`
          : "Não foi possível apagar. Toque em apagar de novo para retomar."
      );
      await loadResetInventory();
    } finally {
      setResetLoading(false);
      setResetProgress(null);
    }
  };

  // --- Ajustar Saldo ---
  const [balanceAccountId, setBalanceAccountId] = useState("");
  const [newBalance, setNewBalance] = useState("");
  const [renameName, setRenameName] = useState("");
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const [balanceLoading, setBalanceLoading] = useState(false);
  const [balanceSuccess, setBalanceSuccess] = useState<string | null>(null);

  // Diagnóstico sempre com leitura fresca do servidor: antes ele
  // usava contas/transações do cache local (que o toggle não
  // atualizava) e "Recalcular" repetia os mesmos dados velhos,
  // mostrando diferença falsa.
  const runDiagnostic = async (preserveSuccess = false) => {
    setDiagnosticLoading(true);
    setDiagnosticError(null);
    if (!preserveSuccess) setDiagnosticSuccess(null);
    try {
      const freshAccounts = (await refreshAccounts()) ?? accounts;
      const freshTransactions =
        (await refreshTransactions()) ?? allTransactions;
      if (!freshAccounts || !freshTransactions) {
        setDiagnosticData(null);
        return;
      }
      setDiagnosticData(
        new BalanceDiagnosticUsecase().execute(
          freshAccounts,
          freshTransactions
        )
      );
    } catch (error) {
      setDiagnosticError(
        error instanceof Error
          ? error.message
          : "Não foi possível recalcular o diagnóstico."
      );
    } finally {
      setDiagnosticLoading(false);
    }
  };

  const confirmReconcile = async (
    diagnostic: AccountDiagnostic,
    mode: "cache" | "ledger",
    targetBalance?: number
  ) => {
    setReconcileLoading(true);
    setDiagnosticError(null);
    setDiagnosticSuccess(null);
    try {
      await reconcileAccountBalanceController(
        diagnostic.accountId,
        diagnostic.storedBalance,
        mode,
        targetBalance
      );
      setPendingReconcile(null);
      setDiagnosticSuccess(
        mode === "ledger"
          ? `Reconciliação registrada em "${diagnostic.accountName}": o saldo real foi mantido e o diagnóstico fechou.`
          : `Saldo de "${diagnostic.accountName}" corrigido para o valor das transações confirmadas.`
      );
      await refreshTransactions();
      await runDiagnostic(true);
    } catch (error) {
      setPendingReconcile(null);
      setDiagnosticError(
        error instanceof Error
          ? error.message
          : "Não foi possível corrigir o saldo."
      );
    } finally {
      setReconcileLoading(false);
    }
  };

  // Preenche o nome atual ao selecionar a conta
  useEffect(() => {
    if (balanceAccountId) {
      const acc = accounts?.find((a) => a.id === balanceAccountId);
      setRenameName(acc?.name ?? "");
      setNewBalance(acc ? formatSignedMoneyInput(acc.balance) : "");
    }
  }, [balanceAccountId, accounts]);

  useEffect(() => {
    // Só redireciona depois do primeiro estado definitivo do Auth:
    // no F5, `user` ainda é null enquanto a sessão é restaurada.
    if (isAuthReady && !user) {
      router.push("/login");
    }
  }, [user, isAuthReady, router]);

  const handleLogout = async () => {
    try {
      await logout();
      router.push("/login");
    } catch (error) {
      console.error("Erro ao fazer logout:", error);
    }
  };

  const togglePanel = (panel: ActivePanel) => {
    setActivePanel((prev) => (prev === panel ? null : panel));
    if (panel === "reset" && activePanel !== "reset") {
      setResetConfirmText("");
      setResetSuccess(null);
      void loadResetInventory();
    }
    setAccountError(null);
    setAccountSuccess(null);
    setCategoryError(null);
    setCategorySuccess(null);
    setBalanceError(null);
    setBalanceSuccess(null);
    setCardError(null);
    setCardSuccess(null);
  };

  // ────────────────────────────────────────────
  // CONTAS
  // ────────────────────────────────────────────
  const handleCreateAccount = async () => {
    setAccountError(null);
    setAccountSuccess(null);

    if (!newAccountName.trim() || newAccountName.trim().length < 3) {
      setAccountError("Nome deve ter ao menos 3 caracteres.");
      return;
    }
    const balance = newAccountBalance
      ? parseSignedMoneyInput(newAccountBalance)
      : 0;
    if (isNaN(balance)) {
      setAccountError("Informe um saldo inicial válido (pode ser negativo).");
      return;
    }
    if (!user) return;

    setAccountLoading(true);
    try {
      await createAccountController(user.id, {
        name: newAccountName.trim(),
        balance,
      });
      await refreshAccounts();
      await refreshTransactions();
      setNewAccountName("");
      setNewAccountBalance("");
      setAccountSuccess(`Conta "${newAccountName.trim()}" criada com sucesso!`);
    } catch (error) {
      const msg = (error instanceof Error ? error.message : undefined)?.includes("3 accounts")
        ? "Limite de 3 contas atingido."
        : "Erro ao criar conta. Tente novamente.";
      setAccountError(msg);
    } finally {
      setAccountLoading(false);
    }
  };

  const [pendingRemoval, setPendingRemoval] = useState<
    | { kind: "account"; account: IAccount; linked: number }
    | { kind: "card"; cardId: string; cardName: string; purchases: number }
    | { kind: "category"; category: ICategory; linked: number }
    | null
  >(null);

  const handleRemoveAccount = (account: IAccount) => {
    const linked = (allTransactions ?? []).filter(
      (t) => t.accountId === account.id || t.targetAccountId === account.id
    ).length;
    setPendingRemoval({ kind: "account", account, linked });
  };

  const confirmRemoveAccount = async (account: IAccount) => {
    setAccountLoading(true);
    setAccountError(null);
    try {
      await removeAccountController(account.id, user?.id);
      await refreshAccounts();
      setAccountSuccess(`Conta "${account.name}" removida.`);
      setPendingRemoval(null);
    } catch (error) {
      setAccountError(
        error instanceof Error
          ? error.message
          : "Erro ao remover conta."
      );
    } finally {
      setAccountLoading(false);
    }
  };

  // ────────────────────────────────────────────
  // CARTÕES DE CRÉDITO
  // ────────────────────────────────────────────
  const CARD_COLORS = [
    { hex: "#7c3aed", label: "Roxo" },
    { hex: "#2563eb", label: "Azul" },
    { hex: "#16a34a", label: "Verde" },
    { hex: "#dc2626", label: "Vermelho" },
    { hex: "#d97706", label: "Âmbar" },
    { hex: "#0e7490", label: "Ciano" },
  ];

  const handleCreateCreditCard = async () => {
    setCardError(null);
    setCardSuccess(null);

    if (!newCardName.trim() || newCardName.trim().length < 3) {
      setCardError("Nome deve ter ao menos 3 caracteres.");
      return;
    }
    const limit = parseMoneyInput(newCardLimit);
    if (isNaN(limit) || limit <= 0) {
      setCardError("Informe um limite válido maior que zero.");
      return;
    }
    const closingDay = Number(newCardClosingDay);
    if (!closingDay || closingDay < 1 || closingDay > 28) {
      setCardError("Dia de fechamento deve ser entre 1 e 28.");
      return;
    }
    const dueDay = Number(newCardDueDay);
    if (!dueDay || dueDay < 1 || dueDay > 28) {
      setCardError("Dia de vencimento deve ser entre 1 e 28.");
      return;
    }
    if (!user) return;

    setCardLoading(true);
    try {
      await addCreditCard({
        name: newCardName.trim(),
        creditLimit: limit,
        closingDay,
        dueDay,
        color: newCardColor,
      });
      setNewCardName("");
      setNewCardLimit("");
      setNewCardClosingDay("");
      setNewCardDueDay("");
      setNewCardColor("#7c3aed");
      setCardSuccess(`Cartão "${newCardName.trim()}" criado!`);
    } catch (error) {
      const msg = (error instanceof Error ? error.message : undefined)?.includes("2 cartões")
        ? "Limite de 2 cartões atingido."
        : (error instanceof Error ? error.message : undefined) ?? "Erro ao criar cartão.";
      setCardError(msg);
    } finally {
      setCardLoading(false);
    }
  };

  const handleRemoveCreditCard = (cardId: string, cardName: string) => {
    const purchases = (allTransactions ?? []).filter(
      (t) => t.creditCardId === cardId
    ).length;
    setPendingRemoval({ kind: "card", cardId, cardName, purchases });
  };

  const confirmRemoveCreditCard = async (cardId: string, cardName: string) => {
    setCardLoading(true);
    setCardError(null);
    try {
      await deleteCreditCard(cardId);
      setCardSuccess(`Cartão "${cardName}" removido.`);
      setPendingRemoval(null);
    } catch (error) {
      setCardError(
        error instanceof Error ? error.message : "Erro ao remover cartão."
      );
    } finally {
      setCardLoading(false);
    }
  };

  // ────────────────────────────────────────────
  // AJUSTAR SALDO / RENOMEAR CONTA
  // ────────────────────────────────────────────
  const handleUpdateBalance = async () => {
    setBalanceError(null);
    setBalanceSuccess(null);

    if (!balanceAccountId) {
      setBalanceError("Selecione uma conta.");
      return;
    }

    const balance = parseSignedMoneyInput(newBalance);
    if (isNaN(balance)) {
      setBalanceError("Informe um saldo válido (pode ser negativo).");
      return;
    }

    const trimmedName = renameName.trim();
    if (trimmedName.length < 3) {
      setBalanceError("Nome deve ter ao menos 3 caracteres.");
      return;
    }

    setBalanceLoading(true);
    try {
      await updateAccount(balanceAccountId, {
        balance,
        name: trimmedName,
      });
      setBalanceSuccess("Conta atualizada com sucesso!");
      // Limpa seleção após salvar
      setBalanceAccountId("");
      setNewBalance("");
      setRenameName("");
    } catch (error) {
      setBalanceError((error instanceof Error ? error.message : undefined) ?? "Erro ao atualizar conta.");
    } finally {
      setBalanceLoading(false);
    }
  };

  // ────────────────────────────────────────────
  // CATEGORIAS
  // ────────────────────────────────────────────
  const handleCreateCategory = async () => {
    setCategoryError(null);
    setCategorySuccess(null);

    if (!newCategoryName.trim() || newCategoryName.trim().length < 2) {
      setCategoryError("Nome deve ter ao menos 2 caracteres.");
      return;
    }
    if (!user) return;

    setCategoryLoading(true);
    try {
      // Agora passa userId como primeiro argumento — categoria fica vinculada ao user
      await CreateCategoryController(user.id, {
        name: newCategoryName.trim(),
        description: newCategoryName.trim(),
      });
      await refreshCategories();
      setCategorySuccess(`Categoria "${newCategoryName.trim()}" criada!`);
      setNewCategoryName("");
    } catch (error) {
      const msg = (error instanceof Error ? error.message : undefined)?.includes("25 categories")
        ? "Limite de 25 categorias personalizadas atingido."
        : "Erro ao criar categoria.";
      setCategoryError(msg);
    } finally {
      setCategoryLoading(false);
    }
  };

  const handleRemoveCategory = (category: ICategory) => {
    const linked = (allTransactions ?? []).filter(
      (t) => t.categoryId === category.id
    ).length;
    setPendingRemoval({ kind: "category", category, linked });
  };

  const confirmRemoveCategory = async (category: ICategory) => {
    setCategoryLoading(true);
    setCategoryError(null);
    try {
      await removeCategoryController(category.id, user?.id);
      await refreshCategories();
      setCategorySuccess(`Categoria "${category.name}" removida.`);
      setPendingRemoval(null);
    } catch (error) {
      setCategoryError(
        error instanceof Error
          ? error.message
          : "Erro ao remover categoria."
      );
    } finally {
      setCategoryLoading(false);
    }
  };

  if (loading) {
    return <LoadingState label="Carregando configurações…" />;
  }

  if (!user) return null;

  // Categorias criadas pelo usuário (não são as padrão de id numérico simples)
  const userCreatedCategories =
    categories?.filter((c) => isNaN(Number(c.id))) ?? [];

  return (
    <div className="flex flex-col gap-6">
      <Title navigateMonth={false}>Configurações</Title>

      <BoxUser />

      <ul
        className="flex flex-col py-2 px-2 rounded-xl"
        style={{
          background: "var(--bg-surface)",
          border: "1px solid var(--border-subtle)",
          boxShadow: "var(--shadow-card)",
        }}
      >
        {/* ── CONTAS ── */}
        <li>
          <button
            onClick={() => togglePanel("accounts")}
            aria-expanded={activePanel === "accounts"}
            aria-controls="settings-panel-accounts"
            className="w-full flex items-center justify-between gap-4 p-4 transition-all cursor-pointer hover:rounded-md"
            style={{
              borderBottom: "1px solid var(--border-subtle)",
            }}
          >
            <span className="flex items-center gap-4">
              <MdOutlineAccountBalance className="h-5 w-5" />
              Contas
            </span>
            <span className="text-[13px]" style={{ color: "var(--text-muted)" }}>
              {accounts?.length ?? 0}/3
            </span>
          </button>

          {activePanel === "accounts" && (
            <div
              id="settings-panel-accounts"
              className="rounded-xl mx-2 my-2 p-4 flex flex-col gap-4"
              style={{ background: "var(--bg-surface)" }}
            >
              {/* Lista de contas */}
              <div className="flex flex-col gap-2">
                {accounts && accounts.length > 0 ? (
                  accounts.map((account) => (
                    <div
                      key={account.id}
                      className="flex items-center justify-between rounded-md px-4 py-3"
                      style={{ background: "var(--bg-overlay)" }}
                    >
                      <div>
                        <p
                          className="font-medium"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {account.name}
                        </p>
                        <p
                          className="text-[13px]"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          Saldo:{" "}
                          {account.balance.toLocaleString("pt-BR", {
                            style: "currency",
                            currency: "BRL",
                          })}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label={`Remover conta ${account.name}`}
                        onClick={() => handleRemoveAccount(account)}
                        disabled={accountLoading}
                        className="h-11 w-11 rounded-md bg-red-900/50 hover:bg-red-700 flex items-center justify-center text-white transition-colors cursor-pointer"
                      >
                        <MdDelete className="h-4 w-4" aria-hidden />
                      </button>
                    </div>
                  ))
                ) : (
                  <EmptyState
                    compact
                    icon={<FiDollarSign className="h-5 w-5" style={{ color: "var(--accent-light)" }} />}
                    title="Nenhuma conta cadastrada"
                    description="Crie sua primeira conta no formulário abaixo."
                  />
                )}
              </div>

              {/* Criar nova conta */}
              {(accounts?.length ?? 0) < 3 && (
                <div
                  className="flex flex-col gap-2 pt-4"
                  style={{ borderTop: "1px solid var(--border-default)" }}
                >
                  <p
                    className="text-sm font-medium"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Nova conta
                  </p>
                  <div>
                    <label htmlFor="settings-account-name" className="block text-[13px] mb-1" style={{ color: "var(--text-secondary)" }}>Nome da conta</label>
                    <input
                      id="settings-account-name"
                      aria-invalid={!!accountError}
                      aria-describedby={accountError ? "settings-account-error" : undefined}
                      className="input"
                      type="text"
                      placeholder="Nome da conta (ex: Nubank, Carteira)"
                      value={newAccountName}
                      onChange={(e) => setNewAccountName(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="settings-account-balance" className="block text-[13px] mb-1" style={{ color: "var(--text-secondary)" }}>Saldo inicial (R$)</label>
                    <input
                      id="settings-account-balance"
                      inputMode="numeric"
                      aria-invalid={!!accountError}
                      aria-describedby={accountError ? "settings-account-error" : undefined}
                      className="input"
                      type="text"
                      placeholder="0,00"
                      value={newAccountBalance}
                      onChange={(e) => setNewAccountBalance(maskSignedMoneyInput(e.target.value))}
                    />
                  </div>
                  {accountError && (
                    <p id="settings-account-error" role="alert" className="text-[13px] flex items-center gap-1" style={{ color: "var(--red)" }}>
                      <FiAlertCircle className="h-3 w-3" aria-hidden /> {accountError}
                    </p>
                  )}
                  {accountSuccess && (
                    <p role="status" className="text-[13px] flex items-center gap-1" style={{ color: "var(--green)" }}>
                      <MdCheck className="h-3 w-3" aria-hidden /> {accountSuccess}
                    </p>
                  )}
                  <button
                    onClick={handleCreateAccount}
                    disabled={accountLoading}
                    className="button text-white font-semibold disabled:opacity-50"
                    style={{ background: "var(--accent)" }}
                  >
                    {accountLoading ? (
                      <span className="flex items-center gap-2">
                        <FiLoader className="h-4 w-4 animate-spin" />
                        Criando...
                      </span>
                    ) : (
                      <span className="flex items-center gap-2">
                        <MdAdd /> Criar Conta
                      </span>
                    )}
                  </button>
                </div>
              )}
              {(accounts?.length ?? 0) >= 3 && (
                <p
                  className="text-[13px] text-center"
                  style={{ color: "var(--yellow)" }}
                >
                  Limite de 3 contas atingido.
                </p>
              )}
            </div>
          )}
        </li>

        {/* ── CARTÕES DE CRÉDITO ── */}
        <li>
          <button
            onClick={() => togglePanel("credit-cards")}
            aria-expanded={activePanel === "credit-cards"}
            aria-controls="settings-panel-credit-cards"
            className="w-full flex items-center justify-between gap-4 p-4 transition-all cursor-pointer hover:rounded-md"
            style={{ borderBottom: "1px solid var(--border-subtle)" }}
          >
            <span className="flex items-center gap-4">
              <BsCreditCard2Front className="h-5 w-5" />
              Cartões de Crédito
            </span>
            <span className="text-[13px]">{creditCards?.length ?? 0}/2</span>
          </button>

          {activePanel === "credit-cards" && (
            <div
              id="settings-panel-credit-cards"
              className="rounded-xl mx-2 my-2 p-4 flex flex-col gap-4"
              style={{ background: "var(--bg-surface)" }}
            >
              {/* Lista de cartões */}
              <div className="flex flex-col gap-2">
                {creditCards && creditCards.length > 0 ? (
                  creditCards.map((card) => (
                    <div
                      key={card.id}
                      className="flex items-center justify-between rounded-md px-4 py-3"
                      style={{ background: "var(--bg-overlay)" }}
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className="w-8 h-8 rounded-md flex items-center justify-center shrink-0"
                          style={{
                            background: card.color + "33",
                            border: `1px solid ${card.color}66`,
                          }}
                        >
                          <BsCreditCard2Front
                            className="h-4 w-4"
                            style={{ color: card.color }}
                          />
                        </div>
                        <div>
                          <p
                            className="font-medium text-sm"
                            style={{ color: "var(--text-secondary)" }}
                          >
                            {card.name}
                          </p>
                          <p
                            className="text-[13px]"
                            style={{ color: "var(--text-muted)" }}
                          >
                            Limite:{" "}
                            {card.creditLimit.toLocaleString("pt-BR", {
                              style: "currency",
                              currency: "BRL",
                            })}
                            {" · "}Fecha dia {card.closingDay}
                            {" · "}Vence dia {card.dueDay}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={`Remover cartão ${card.name}`}
                        onClick={() =>
                          handleRemoveCreditCard(card.id, card.name)
                        }
                        disabled={cardLoading}
                        className="h-11 w-11 rounded-md bg-red-900/50 hover:bg-red-700 flex items-center justify-center text-white transition-colors cursor-pointer"
                      >
                        <MdDelete className="h-4 w-4" aria-hidden />
                      </button>
                    </div>
                  ))
                ) : (
                  <EmptyState
                    compact
                    icon={<FiCreditCard className="h-5 w-5" style={{ color: "var(--accent-light)" }} />}
                    title="Nenhum cartão cadastrado"
                    description="Adicione um cartão no formulário abaixo."
                  />
                )}
              </div>

              {/* Criar novo cartão */}
              {(creditCards?.length ?? 0) < 2 && (
                <div
                  className="flex flex-col gap-2 pt-4"
                  style={{ borderTop: "1px solid var(--border-default)" }}
                >
                  <p className="text-gray-400 text-sm font-medium">
                    Novo cartão
                  </p>
                  <div>
                    <label htmlFor="settings-card-name" className="block text-[13px] mb-1" style={{ color: "var(--text-secondary)" }}>Nome do cartão</label>
                    <input
                      id="settings-card-name"
                      aria-invalid={!!cardError}
                      aria-describedby={cardError ? "settings-card-error" : undefined}
                      className="input"
                      type="text"
                      placeholder="Nome do cartão (ex: Nubank, Inter)"
                      value={newCardName}
                      onChange={(e) => setNewCardName(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="settings-card-limit" className="block text-[13px] mb-1" style={{ color: "var(--text-secondary)" }}>Limite de crédito (R$)</label>
                    <input
                      id="settings-card-limit"
                      inputMode="numeric"
                      aria-invalid={!!cardError}
                      aria-describedby={cardError ? "settings-card-error" : undefined}
                      className="input"
                      type="text"
                      placeholder="0,00"
                      value={newCardLimit}
                      onChange={(e) => setNewCardLimit(maskMoneyInput(e.target.value))}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="settings-card-closing" className="block text-[13px] mb-1" style={{ color: "var(--text-secondary)" }}>
                        Dia de fechamento
                      </label>
                      <input
                        id="settings-card-closing"
                        aria-invalid={!!cardError}
                        aria-describedby={cardError ? "settings-card-error" : undefined}
                        className="input"
                        type="number"
                        min={1}
                        max={28}
                        placeholder="Ex: 5"
                        value={newCardClosingDay}
                        onChange={(e) => setNewCardClosingDay(e.target.value)}
                      />
                    </div>
                    <div>
                      <label htmlFor="settings-card-due" className="block text-[13px] mb-1" style={{ color: "var(--text-secondary)" }}>
                        Dia de vencimento
                      </label>
                      <input
                        id="settings-card-due"
                        aria-invalid={!!cardError}
                        aria-describedby={cardError ? "settings-card-error" : undefined}
                        className="input"
                        type="number"
                        min={1}
                        max={28}
                        placeholder="Ex: 25"
                        value={newCardDueDay}
                        onChange={(e) => setNewCardDueDay(e.target.value)}
                      />
                    </div>
                  </div>
                  <div>
                    <p id="settings-card-color-label" className="block text-[13px] mb-1" style={{ color: "var(--text-secondary)" }}>Cor do cartão</p>
                    <div role="radiogroup" aria-labelledby="settings-card-color-label" className="flex gap-1 flex-wrap">
                      {CARD_COLORS.map((c) => (
                        <button
                          key={c.hex}
                          type="button"
                          role="radio"
                          aria-checked={newCardColor === c.hex}
                          aria-label={`Cor ${c.label}`}
                          title={c.label}
                          onClick={() => setNewCardColor(c.hex)}
                          className="w-10 h-10 rounded-md flex items-center justify-center transition-all"
                        >
                          <span
                            aria-hidden
                            className="w-7 h-7 rounded-md"
                            style={{
                              background: c.hex,
                              outline:
                                newCardColor === c.hex
                                  ? `2px solid white`
                                  : "none",
                              outlineOffset: "2px",
                            }}
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                  {cardError && (
                    <p id="settings-card-error" role="alert" className="text-[13px] flex items-center gap-1" style={{ color: "var(--red)" }}>
                      <FiAlertCircle className="h-3 w-3" aria-hidden /> {cardError}
                    </p>
                  )}
                  {cardSuccess && (
                    <p role="status" className="text-[13px] flex items-center gap-1" style={{ color: "var(--green)" }}>
                      <MdCheck className="h-3 w-3" aria-hidden /> {cardSuccess}
                    </p>
                  )}
                  <button
                    onClick={handleCreateCreditCard}
                    disabled={cardLoading}
                    className="button text-white font-semibold disabled:opacity-50"
                    style={{ background: "var(--accent)" }}
                  >
                    {cardLoading ? (
                      <span className="flex items-center gap-2">
                        <FiLoader className="h-4 w-4 animate-spin" /> Criando...
                      </span>
                    ) : (
                      <span className="flex items-center gap-2">
                        <MdAdd /> Criar Cartão
                      </span>
                    )}
                  </button>
                </div>
              )}
              {(creditCards?.length ?? 0) >= 2 && (
                <p className="text-yellow-600 text-[13px] text-center">
                  Limite de 2 cartões atingido.
                </p>
              )}
            </div>
          )}
        </li>

        {/* ── CATEGORIAS ── */}
        <li>
          <button
            onClick={() => togglePanel("categories")}
            aria-expanded={activePanel === "categories"}
            aria-controls="settings-panel-categories"
            className="w-full flex items-center justify-between gap-4 p-4 transition-all cursor-pointer hover:rounded-md"
            style={{ borderBottom: "1px solid var(--border-subtle)" }}
          >
            <span className="flex items-center gap-4">
              <MdOutlineCategory className="h-5 w-5" />
              Categorias
            </span>
            <span className="text-[13px] ">
              {userCreatedCategories.length}/25 personalizadas
            </span>
          </button>

          {activePanel === "categories" && (
            <div
              id="settings-panel-categories"
              className="rounded-xl mx-2 my-2 p-4 flex flex-col gap-4"
              style={{ background: "var(--bg-surface)" }}
            >
              {/* Categorias personalizadas */}
              {userCreatedCategories.length > 0 && (
                <div>
                  <div className="flex flex-col gap-2">
                    {userCreatedCategories.map((cat) => (
                      <div
                        key={cat.id}
                        className="flex items-center justify-between rounded-md px-4 py-2"
                        style={{ background: "var(--bg-overlay)" }}
                      >
                        <span
                          className="text-sm"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          {cat.name}
                        </span>
                        <button
                          type="button"
                          aria-label={`Remover categoria ${cat.name}`}
                          onClick={() => handleRemoveCategory(cat)}
                          disabled={categoryLoading}
                          className="h-11 w-11 rounded-md bg-red-900/50 hover:bg-red-700 flex items-center justify-center text-white transition-colors cursor-pointer"
                        >
                          <MdDelete className="h-3 w-3" aria-hidden />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Nova categoria */}
              {userCreatedCategories.length < 25 && (
                <div className="flex flex-col gap-2 pt-4">
                  <p
                    className="text-sm font-medium pt-4"
                    style={{
                      color: "var(--text-secondary)",
                      borderTop: "1px solid var(--border-default)",
                    }}
                  >
                    Nova categoria
                  </p>
                  <div>
                    <label htmlFor="settings-category-name" className="block text-[13px] mb-1" style={{ color: "var(--text-secondary)" }}>Nome da categoria</label>
                    <input
                      id="settings-category-name"
                      aria-invalid={!!categoryError}
                      aria-describedby={categoryError ? "settings-category-error" : undefined}
                      className="input"
                      type="text"
                      placeholder="Ex: Viagens, Pets, Academia..."
                      value={newCategoryName}
                      onChange={(e) => setNewCategoryName(e.target.value)}
                    />
                  </div>
                  {categoryError && (
                    <p id="settings-category-error" role="alert" className="text-[13px] flex items-center gap-1" style={{ color: "var(--red)" }}>
                      <FiAlertCircle className="h-3 w-3" aria-hidden /> {categoryError}
                    </p>
                  )}
                  {categorySuccess && (
                    <p role="status" className="text-[13px] flex items-center gap-1" style={{ color: "var(--green)" }}>
                      <MdCheck className="h-3 w-3" aria-hidden /> {categorySuccess}
                    </p>
                  )}
                  <button
                    onClick={handleCreateCategory}
                    disabled={categoryLoading}
                    className="button text-white font-semibold disabled:opacity-50"
                    style={{ background: "var(--accent)" }}
                  >
                    {categoryLoading ? (
                      <span className="flex items-center gap-2">
                        <FiLoader className="h-4 w-4 animate-spin" />
                        Criando...
                      </span>
                    ) : (
                      <span className="flex items-center gap-2">
                        <MdAdd /> Criar Categoria
                      </span>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
        </li>

        {/* ── AJUSTAR SALDO ── */}
        <li>
          <button
            onClick={() => togglePanel("balance")}
            aria-expanded={activePanel === "balance"}
            aria-controls="settings-panel-balance"
            className="w-full flex items-center gap-4 p-4 transition-all cursor-pointer hover:rounded-md"
            style={{ borderBottom: "1px solid var(--border-subtle)" }}
          >
            <MdOutlineBalance className="h-5 w-5" />
            Ajustar Saldo
          </button>

          {activePanel === "balance" && (
            <div
              id="settings-panel-balance"
              className="rounded-xl mx-2 my-2 p-4 flex flex-col gap-3"
              style={{ background: "var(--bg-surface)" }}
            >
              <p className="text-sm" style={{ color: "var(--text-muted)" }}>
                Selecione a conta para editar o nome e/ou corrigir o saldo
                manualmente.
              </p>

              {/* Seletor de conta */}
              <div>
                <label htmlFor="settings-balance-account" className="block text-[13px] mb-1" style={{ color: "var(--text-secondary)" }}>
                  Conta
                </label>
                <select
                  id="settings-balance-account"
                  aria-invalid={!!balanceError}
                  aria-describedby={balanceError ? "settings-balance-error" : undefined}
                  className="input"
                  value={balanceAccountId}
                  onChange={(e) => {
                    setBalanceAccountId(e.target.value);
                    setBalanceError(null);
                    setBalanceSuccess(null);
                  }}
                >
                  <option value="">Selecione uma conta</option>
                  {accounts?.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} —{" "}
                      {acc.balance.toLocaleString("pt-BR", {
                        style: "currency",
                        currency: "BRL",
                      })}
                    </option>
                  ))}
                </select>
              </div>

              {balanceAccountId && (
                <>
                  <div>
                    <label htmlFor="settings-balance-name" className="block text-[13px] mb-1" style={{ color: "var(--text-secondary)" }}>
                      Nome da conta
                    </label>
                    <input
                      id="settings-balance-name"
                      aria-invalid={!!balanceError}
                      aria-describedby={balanceError ? "settings-balance-error" : undefined}
                      className="input"
                      type="text"
                      value={renameName}
                      onChange={(e) => setRenameName(e.target.value)}
                      placeholder="Nome da conta"
                    />
                  </div>
                  <div>
                    <label htmlFor="settings-balance-value" className="block text-[13px] mb-1" style={{ color: "var(--text-secondary)" }}>
                      Saldo atual (R$)
                    </label>
                    <input
                      id="settings-balance-value"
                      inputMode="numeric"
                      aria-invalid={!!balanceError}
                      aria-describedby={balanceError ? "settings-balance-error" : undefined}
                      className="input"
                      type="text"
                      value={newBalance}
                      onChange={(e) => setNewBalance(maskSignedMoneyInput(e.target.value))}
                      placeholder="0,00"
                    />
                  </div>
                </>
              )}

              {balanceError && (
                <p id="settings-balance-error" role="alert" className="text-[13px] flex items-center gap-1" style={{ color: "var(--red)" }}>
                  <FiAlertCircle className="h-3 w-3" aria-hidden /> {balanceError}
                </p>
              )}
              {balanceSuccess && (
                <p role="status" className="text-[13px] flex items-center gap-1" style={{ color: "var(--green)" }}>
                  <MdCheck className="h-3 w-3" aria-hidden /> {balanceSuccess}
                </p>
              )}

              <button
                onClick={handleUpdateBalance}
                disabled={balanceLoading || !balanceAccountId}
                className="button  text-white font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
                style={{ background: "var(--accent)" }}
              >
                {balanceLoading ? (
                  <span className="flex items-center gap-2">
                    <FiLoader className="h-4 w-4 animate-spin" />
                    Salvando...
                  </span>
                ) : (
                  "Salvar alterações"
                )}
              </button>

              <p className="text-[13px]" style={{ color: "var(--yellow)" }}>
                O ajuste de saldo gera um lançamento pago de
                &quot;Ajuste de saldo&quot;, então o diagnóstico continua
                fechando com as transações.
              </p>
            </div>
          )}
        </li>

        {/* ── DIAGNÓSTICO DE SALDO ── */}
        <li>
          <button
            onClick={() => {
              togglePanel("diagnostic");
              if (activePanel !== "diagnostic") runDiagnostic();
            }}
            aria-expanded={activePanel === "diagnostic"}
            aria-controls="settings-panel-diagnostic"
            className="w-full flex items-center gap-4 p-4 transition-all cursor-pointer hover:rounded-md"
            style={{
              borderBottom: "1px solid var(--border-subtle)",
            }}
          >
            <FiActivity className="h-5 w-5" />
            Diagnóstico de Saldo
          </button>

          {activePanel === "diagnostic" && (
            <div
              id="settings-panel-diagnostic"
              className="rounded-xl mx-2 mb-2 p-4 flex flex-col gap-4"
              style={{ background: "var(--bg-surface)" }}
            >
              <p className="text-sm" style={{ color: "var(--text-muted)" }}>
                Compara o saldo armazenado de cada conta com o saldo
                calculado pelas transações confirmadas (recebidas/pagas).
                Havendo diferença, você escolhe qual valor é o real: o
                calculado corrige o saldo armazenado; o armazenado cria
                um lançamento de reconciliação e mantém o saldo.
              </p>

              {diagnosticLoading && (
                <p role="status" className="text-[13px] flex items-center gap-1" style={{ color: "var(--text-muted)" }}>
                  <FiLoader className="h-3 w-3 animate-spin" aria-hidden />
                  Recalculando com dados do servidor...
                </p>
              )}
              {diagnosticError && (
                <p role="alert" className="text-[13px] flex items-center gap-1" style={{ color: "var(--red)" }}>
                  <FiAlertCircle className="h-3 w-3" aria-hidden /> {diagnosticError}
                </p>
              )}
              {diagnosticSuccess && (
                <p role="status" className="text-[13px] flex items-center gap-1" style={{ color: "var(--green)" }}>
                  <MdCheck className="h-3 w-3" aria-hidden /> {diagnosticSuccess}
                </p>
              )}

              {diagnosticData ? (
                <div className="flex flex-col gap-3">
                  {diagnosticData.map((d) => {
                    const fmt = (v: number) =>
                      v.toLocaleString("pt-BR", {
                        style: "currency",
                        currency: "BRL",
                      });
                    const isOk = Math.abs(d.difference) < 0.01;
                    const diffColor = isOk
                      ? "text-green-400"
                      : d.difference > 0
                      ? "text-yellow-400"
                      : "text-red-400";
                    return (
                      <div
                        key={d.accountId}
                        className="rounded-xl p-4 flex flex-col gap-2"
                        style={{ background: "var(--bg-surface)" }}
                      >
                        <p
                          className="font-semibold text-sm"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          {d.accountName}
                        </p>
                        <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[13px]">
                          <div>
                            <p
                              className="uppercase tracking-wide text-[13px]"
                              style={{ color: "var(--text-muted)" }}
                            >
                              Saldo armazenado
                            </p>
                            <p style={{ color: "var(--text-secondary)" }}>
                              {fmt(d.storedBalance)}
                            </p>
                          </div>
                          <div>
                            <p
                              className="uppercase tracking-wide text-[13px]"
                              style={{ color: "var(--text-muted)" }}
                            >
                              Calculado pelas transações
                            </p>
                            <p style={{ color: "var(--text-secondary)" }}>
                              {fmt(d.calculatedBalance)}
                            </p>
                          </div>
                          <div className="col-span-2">
                            <p
                              className="uppercase tracking-wide text-[13px]"
                              style={{ color: "var(--text-muted)" }}
                            >
                              Diferença
                            </p>
                            <p className={`font-semibold ${diffColor}`}>
                              {isOk
                                ? "Sem diferença — tudo certo"
                                : `${d.difference > 0 ? "+" : ""}${fmt(
                                    d.difference
                                  )} (saldo armazenado divergiu das transações)`}
                            </p>
                          </div>
                        </div>
                        {d.systemPaidCount > 0 && (
                          <p
                            className="text-[13px]"
                            style={{ color: "var(--yellow)" }}
                          >
                            Inclui {d.systemPaidCount} lançamento(s) de
                            sistema já resolvido(s) (ajuste/saldo
                            inicial/reconciliação) somando{" "}
                            {fmt(d.systemPaidNet)}. Eles explicam o saldo
                            e aparecem na lista como &quot;Sistema&quot;.
                          </p>
                        )}
                        {!isOk && (
                          <div className="flex flex-col gap-2">
                            <button
                              onClick={() =>
                                setPendingReconcile({
                                  diagnostic: d,
                                  mode: "ledger",
                                })
                              }
                              disabled={reconcileLoading || diagnosticLoading}
                              className="button text-sm cursor-pointer min-h-[44px]"
                              style={{
                                background: "var(--accent)",
                                color: "#fff",
                              }}
                            >
                              Meu saldo real é {fmt(d.storedBalance)} —
                              registrar reconciliação de{" "}
                              {d.difference > 0 ? "+" : ""}
                              {fmt(d.difference)}
                            </button>
                            <button
                              onClick={() =>
                                setPendingReconcile({
                                  diagnostic: d,
                                  mode: "cache",
                                })
                              }
                              disabled={reconcileLoading || diagnosticLoading}
                              className="button text-sm cursor-pointer min-h-[44px]"
                              style={{
                                background: "var(--bg-overlay)",
                                color: "var(--text-secondary)",
                              }}
                            >
                              O calculado está certo — corrigir saldo para{" "}
                              {fmt(d.calculatedBalance)}
                            </button>
                            <div className="flex gap-2">
                              <input
                                aria-label={`Saldo real de ${d.accountName}`}
                                className="input flex-1"
                                inputMode="numeric"
                                placeholder="Saldo real (ex.: 0,00)"
                                value={realBalanceInput[d.accountId] ?? ""}
                                onChange={(e) =>
                                  setRealBalanceInput((prev) => ({
                                    ...prev,
                                    [d.accountId]: maskSignedMoneyInput(
                                      e.target.value
                                    ),
                                  }))
                                }
                              />
                              <button
                                onClick={() => {
                                  const target = parseSignedMoneyInput(
                                    realBalanceInput[d.accountId] ?? ""
                                  );
                                  if (Number.isNaN(target)) return;
                                  setPendingReconcile({
                                    diagnostic: d,
                                    mode: "ledger",
                                    targetBalance: target,
                                  });
                                }}
                                disabled={reconcileLoading || diagnosticLoading}
                                className="button text-sm cursor-pointer min-h-[44px]"
                                style={{
                                  background: "var(--bg-overlay)",
                                  color: "var(--text-secondary)",
                                }}
                              >
                                Reconciliar para este saldo
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  <button
                    onClick={() => runDiagnostic()}
                    disabled={diagnosticLoading}
                    className="button text-sm cursor-pointer min-h-[44px]"
                    style={{
                      background: "var(--accent)",
                      color: "#fff",
                    }}
                  >
                    Recalcular
                  </button>
                </div>
              ) : (
                <EmptyState
                  compact
                  icon={
                    <FiActivity
                      className="h-5 w-5"
                      style={{ color: "var(--accent-light)" }}
                    />
                  }
                  title="Nenhum dado disponível"
                  description="Cadastre contas e transações para ver o diagnóstico."
                />
              )}
            </div>
          )}
        </li>

        {/* ── RECOMEÇAR ── */}
        <li>
          <button
            onClick={() => togglePanel("reset")}
            aria-expanded={activePanel === "reset"}
            aria-controls="settings-panel-reset"
            className="w-full flex items-center gap-4 p-4 transition-all cursor-pointer hover:rounded-md"
            style={{ borderBottom: "1px solid var(--border-subtle)" }}
          >
            <MdOutlineReplay className="h-5 w-5" />
            Começar do zero
          </button>
          {activePanel === "reset" && (
            <div id="settings-panel-reset" className="rounded-xl mx-2 mb-2 p-4">
              <p className="text-red-400 text-sm mb-3">
                Zona de perigo: apaga <strong>todos</strong> os seus dados
                financeiros e recomeça como no cadastro. É irreversível —
                baixe o backup antes.
              </p>
              <ul
                className="text-sm mb-3 space-y-1"
                style={{ color: "var(--text-secondary)" }}
              >
                <li>
                  Transações (fixas, parcelas e avulsas):{" "}
                  {resetInventory ? resetInventory.transactions : "…"}
                </li>
                <li>Contas: {resetInventory ? resetInventory.accounts : "…"}</li>
                <li>
                  Cartões de crédito:{" "}
                  {resetInventory ? resetInventory.creditCards : "…"}
                </li>
                <li>
                  Categorias suas:{" "}
                  {resetInventory ? resetInventory.categories : "…"}
                </li>
                <li>
                  Metas/orçamentos: {resetInventory ? resetInventory.goals : "…"}
                </li>
                <li>
                  Investimentos:{" "}
                  {resetInventory ? resetInventory.investments : "…"}
                </li>
              </ul>
              <p
                className="text-sm mb-3"
                style={{ color: "var(--text-muted)" }}
              >
                Ficam: seu login, nome, e-mail, tema e as categorias padrão
                do sistema. Depois, uma conta inicial &quot;Conta&quot; é
                recriada com saldo zero.
              </p>
              <button
                onClick={downloadResetBackup}
                disabled={resetBackupLoading || resetLoading}
                className="button text-sm cursor-pointer min-h-[44px] w-full mb-3"
                style={{ background: "var(--accent)", color: "#fff" }}
              >
                {resetBackupLoading
                  ? "Gerando backup…"
                  : "Baixar backup em JSON"}
              </button>
              <label
                className="block text-sm mb-2"
                style={{ color: "var(--text-secondary)" }}
                htmlFor="reset-confirm-text"
              >
                Digite <strong>APAGAR</strong> para liberar:
              </label>
              <input
                id="reset-confirm-text"
                value={resetConfirmText}
                onChange={(e) => setResetConfirmText(e.target.value)}
                disabled={resetLoading}
                autoComplete="off"
                className="w-full rounded-md p-3 mb-3 min-h-[44px]"
                style={{
                  background: "var(--bg-surface)",
                  border: "1px solid var(--border-subtle)",
                  color: "var(--text-primary)",
                }}
                placeholder="APAGAR"
              />
              {resetProgress && (
                <p
                  className="text-sm mb-3"
                  style={{ color: "var(--text-secondary)" }}
                  role="status"
                >
                  Apagando… {resetProgress.deleted} de {resetProgress.total}
                </p>
              )}
              {resetError && (
                <p className="text-red-400 text-sm mb-3" role="alert">
                  {resetError}
                </p>
              )}
              {resetSuccess && (
                <p className="text-sm mb-3" role="status">
                  {resetSuccess}
                </p>
              )}
              <button
                onClick={() => setResetPending(true)}
                disabled={resetConfirmText !== "APAGAR" || resetLoading}
                className="button text-white w-full min-h-[44px] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
                style={{ background: "var(--red)" }}
              >
                {resetLoading ? "Apagando…" : "Apagar tudo e começar do zero"}
              </button>
            </div>
          )}
        </li>

        {/* ── SAIR ── */}
        <li>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex gap-4 p-4 hover:bg-red-900 hover:text-gray-200 transition-all cursor-pointer hover:rounded-md"
          >
            <span className="flex items-center gap-4">
              <IoExitOutline className="h-5 w-5" aria-hidden />
              {loading ? "Carregando..." : "Sair"}
            </span>
          </button>
        </li>
      </ul>

      {pendingReconcile && (
        <ConfirmDialog
          title={
            pendingReconcile.mode === "ledger"
              ? `Manter o saldo real de "${pendingReconcile.diagnostic.accountName}"?`
              : `Corrigir o saldo de "${pendingReconcile.diagnostic.accountName}"?`
          }
          description={
            pendingReconcile.mode === "ledger" ? (
              <>
                Será criado um lançamento pago de &quot;Reconciliação de
                saldo&quot; de{" "}
                {pendingReconcile.diagnostic.difference > 0 ? "+" : ""}
                {pendingReconcile.diagnostic.difference.toLocaleString(
                  "pt-BR",
                  { style: "currency", currency: "BRL" }
                )}
                , explicando a diferença. O saldo passa a ser{" "}
                {(
                  pendingReconcile.targetBalance ??
                  pendingReconcile.diagnostic.storedBalance
                ).toLocaleString("pt-BR", {
                  style: "currency",
                  currency: "BRL",
                })}{" "}
                e o diagnóstico fecha, sem apagar nenhuma transação. O lançamento é de sistema: não
                entra em receitas, despesas nem gastos por categoria.
              </>
            ) : (
              <>
                O saldo armazenado (
                {pendingReconcile.diagnostic.storedBalance.toLocaleString(
                  "pt-BR",
                  { style: "currency", currency: "BRL" }
                )}
                ) será substituído pelo saldo calculado das transações
                confirmadas (
                {pendingReconcile.diagnostic.calculatedBalance.toLocaleString(
                  "pt-BR",
                  { style: "currency", currency: "BRL" }
                )}
                ). Nenhum lançamento novo é criado e nenhuma transação é
                alterada.
              </>
            )
          }
          confirmLabel={
            pendingReconcile.mode === "ledger"
              ? "Registrar reconciliação"
              : "Corrigir saldo"
          }
          destructive={false}
          loading={reconcileLoading}
          onConfirm={() =>
            confirmReconcile(
              pendingReconcile.diagnostic,
              pendingReconcile.mode,
              pendingReconcile.targetBalance
            )
          }
          onCancel={() => setPendingReconcile(null)}
        />
      )}

      {resetPending && (
        <ConfirmDialog
          title="Apagar tudo e começar do zero?"
          description={
            <>
              Serão apagados{" "}
              {resetInventory ? resetInventory.total : "todos os"} itens:
              transações, contas, cartões, suas categorias, metas e
              investimentos. Login, perfil, tema e categorias padrão
              ficam, e uma conta inicial com saldo zero é recriada. Não
              há como desfazer — só o backup em JSON guarda uma cópia.
            </>
          }
          confirmLabel="Apagar tudo"
          loading={resetLoading}
          onConfirm={confirmReset}
          onCancel={() => setResetPending(false)}
        />
      )}

      {pendingRemoval?.kind === "account" && (
        <ConfirmDialog
          title={`Apagar a conta "${pendingRemoval.account.name}"?`}
          description={
            pendingRemoval.linked > 0 ? (
              <>
                Esta conta possui {pendingRemoval.linked}{" "}
                {pendingRemoval.linked === 1
                  ? "transação vinculada"
                  : "transações vinculadas"}
                . Remova ou mova as transações antes de excluir a conta,
                para não deixar o histórico órfão.
              </>
            ) : (
              <>
                A conta será apagada com o saldo de{" "}
                {pendingRemoval.account.balance.toLocaleString("pt-BR", {
                  style: "currency",
                  currency: "BRL",
                })}
                . Esta ação não pode ser desfeita.
              </>
            )
          }
          confirmLabel="Apagar conta"
          confirmDisabled={pendingRemoval.linked > 0}
          loading={accountLoading}
          onConfirm={() => confirmRemoveAccount(pendingRemoval.account)}
          onCancel={() => setPendingRemoval(null)}
        />
      )}

      {pendingRemoval?.kind === "card" && (
        <ConfirmDialog
          title={`Apagar o cartão "${pendingRemoval.cardName}"?`}
          description={
            pendingRemoval.purchases > 0 ? (
              <>
                Este cartão possui {pendingRemoval.purchases}{" "}
                {pendingRemoval.purchases === 1
                  ? "compra vinculada"
                  : "compras vinculadas"}
                . Remova as compras antes de excluir o cartão, para não
                perder o histórico.
              </>
            ) : (
              <>O cartão será apagado. Esta ação não pode ser desfeita.</>
            )
          }
          confirmLabel="Apagar cartão"
          confirmDisabled={pendingRemoval.purchases > 0}
          loading={cardLoading}
          onConfirm={() =>
            confirmRemoveCreditCard(
              pendingRemoval.cardId,
              pendingRemoval.cardName
            )
          }
          onCancel={() => setPendingRemoval(null)}
        />
      )}

      {pendingRemoval?.kind === "category" && (
        <ConfirmDialog
          title={`Apagar a categoria "${pendingRemoval.category.name}"?`}
          description={
            pendingRemoval.linked > 0 ? (
              <>
                {pendingRemoval.linked}{" "}
                {pendingRemoval.linked === 1
                  ? "transação usa"
                  : "transações usam"}{" "}
                esta categoria e{" "}
                {pendingRemoval.linked === 1 ? "passará" : "passarão"} a
                ficar sem categoria. As transações não serão apagadas.
              </>
            ) : (
              <>A categoria será apagada. Esta ação não pode ser desfeita.</>
            )
          }
          confirmLabel="Apagar categoria"
          loading={categoryLoading}
          onConfirm={() => confirmRemoveCategory(pendingRemoval.category)}
          onCancel={() => setPendingRemoval(null)}
        />
      )}
    </div>
  );
}
