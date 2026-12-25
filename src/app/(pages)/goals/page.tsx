"use client";

import { useEffect, useMemo, useState } from "react";
import { EmptyState, LoadingState } from "@/app/components/shared/PageStates";
import { formatCivilDate } from "@/utils/civilDate";
import { Modal } from "@/app/components/shared/Modal";
import { ConfirmDialog } from "@/app/components/shared/ConfirmDialog";
import { useRouter } from "next/navigation";
import { useUser } from "@/app/hooks/useUser";
import { Title } from "@/app/components/shared/Title";
import {
  MdAdd,
  MdDelete,
  MdEdit,
  MdCheck,
  MdClose,
  MdOutlineFlagCircle,
} from "react-icons/md";
import { FiAlertTriangle, FiChevronRight } from "react-icons/fi";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";
import { formatMoneyInput, maskMoneyInput, parseMoneyInput } from "@/utils/money";

// ── Modal de adicionar meta ─────────────────────────────────────
function AddGoalModal({
  categoriesAvailable,
  onClose,
  onSave,
}: {
  categoriesAvailable: { id: string; name: string }[];
  onClose: () => void;
  onSave: (categoryId: string, limit: number) => Promise<void>;
}) {
  const [categoryId, setCategoryId] = useState("");
  const [limitStr, setLimitStr] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!categoryId) {
      setError("Selecione uma categoria.");
      return;
    }
    const limit = parseMoneyInput(limitStr);
    if (!limit || limit <= 0) {
      setError("Informe um limite válido maior que zero.");
      return;
    }
    setSaving(true);
    try {
      await onSave(categoryId, limit);
      onClose();
    } catch (err) {
      setError((err instanceof Error ? err.message : undefined) ?? "Erro ao salvar meta.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Nova meta de gasto" onClose={onClose} maxWidthClass="max-w-sm">
        <form onSubmit={handleSubmit} className="px-5 py-4 flex flex-col gap-4">
          <div>
            <label
              htmlFor="goal-category"
              className="text-[13px] font-medium mb-1.5 block"
              style={{ color: "var(--text-muted)" }}
            >
              Categoria
            </label>
            <select
              id="goal-category"
              className="input"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "goal-form-error" : undefined}
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              autoFocus
            >
              <option value="">Selecione uma categoria</option>
              {categoriesAvailable.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="goal-limit"
              className="text-[13px] font-medium mb-1.5 block"
              style={{ color: "var(--text-muted)" }}
            >
              Limite mensal (R$)
            </label>
            <input
              id="goal-limit"
              className="input"
              inputMode="numeric"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "goal-form-error" : undefined}
              type="text"
              placeholder="0,00"
              value={limitStr}
              onChange={(e) => setLimitStr(maskMoneyInput(e.target.value))}
            />
          </div>

          {error && (
            <p
              id="goal-form-error"
              role="alert"
              className="text-[13px] flex items-center gap-1.5"
              style={{ color: "var(--red)" }}
            >
              <FiAlertTriangle className="h-3 w-3 shrink-0" /> {error}
            </p>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="button flex-1"
              style={{
                background: "var(--bg-overlay)",
                color: "var(--text-secondary)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="button button-primary flex-1"
              disabled={saving}
            >
              {saving ? "Salvando..." : "Definir Meta"}
            </button>
          </div>
        </form>
    </Modal>
  );
}

// ── Modal de detalhe de uma meta ───────────────────────────────
function GoalDetailModal({
  categoryId,
  categoryName,
  limit,
  spent,
  transactions,
  onClose,
}: {
  categoryId: string;
  categoryName: string;
  limit: number;
  spent: number;
  transactions: ITransaction[];
  onClose: () => void;
}) {

  const fmt = (v: number) =>
    v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

  const percent = limit > 0 ? Math.min((spent / limit) * 100, 100) : 0;
  const isOver = spent > limit;
  const isWarning = !isOver && percent >= 80;
  const barColor = isOver ? "var(--red)" : isWarning ? "var(--yellow)" : "var(--accent)";

  const categoryTxs = useMemo(
    () =>
      transactions
        .filter(
          (t) =>
            t.categoryId === categoryId &&
            t.type === TransactionTypes.WITHDRAW
        )
        .sort(
          (a, b) =>
            b.dueDate.getTime() - a.dueDate.getTime()
        ),
    [transactions, categoryId]
  );

  return (
    <Modal title={categoryName} onClose={onClose} maxWidthClass="max-w-md">
        {/* Resumo da meta */}
        <div className="px-5 py-4 shrink-0" style={{ borderBottom: "1px solid var(--border-subtle)" }}>
          <div className="flex justify-between items-baseline mb-2">
            <div>
              <p className="type-label mb-1.5">Gasto no mês</p>
              <p className="money text-2xl font-semibold" style={{ color: isOver ? "var(--red)" : "var(--text-primary)" }}>
                {fmt(spent)}
              </p>
            </div>
            <div className="text-right">
              <p className="type-label mb-1.5">Limite</p>
              <p className="money text-2xl font-semibold" style={{ color: "var(--text-secondary)" }}>
                {fmt(limit)}
              </p>
            </div>
          </div>
          <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "var(--bg-overlay)" }}>
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{ width: `${percent}%`, background: barColor }}
            />
          </div>
          <p className="type-meta mt-2" style={{ color: isOver ? "var(--red)" : undefined }}>
            {isOver
              ? `Excedeu em ${fmt(spent - limit)} (${percent.toFixed(1)}%)`
              : `${percent.toFixed(1)}% utilizado · ${fmt(limit - spent)} restante`}
          </p>
        </div>

        {/* Lista de transações */}
        <div className="overflow-y-auto flex-1">
          {categoryTxs.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-10">
              <p className="text-base" style={{ color: "var(--text-secondary)" }}>
                Nenhum gasto registrado nesta categoria
              </p>
            </div>
          ) : (
            <>
              <div
                className="px-5 py-2.5 sticky top-0"
                style={{
                  background: "var(--bg-elevated)",
                  borderBottom: "1px solid var(--border-subtle)",
                }}
              >
                <p className="type-label">
                  {categoryTxs.length} transaç{categoryTxs.length === 1 ? "ão" : "ões"}
                </p>
              </div>
              <div className="flex flex-col">
                {categoryTxs.map((tx, i) => {
                  const amount = tx.paymentHistory[0]?.amount ?? tx.amount;
                  const dueDate = tx.dueDate;
                  const isPaid = tx.paymentHistory[0]?.isPaid ?? false;
                  return (
                    <div
                      key={`${tx.id}-${i}`}
                      className="flex items-center justify-between px-5 py-3"
                      style={{ borderBottom: "1px solid var(--border-subtle)" }}
                    >
                      <div className="min-w-0">
                        <p className="text-base font-semibold truncate" style={{ color: "var(--text-primary)" }}>
                          {tx.description || "Sem descrição"}
                        </p>
                        <p className="type-meta mt-0.5">
                          {formatCivilDate(dueDate, { day: "2-digit", month: "short", year: "numeric" })}
                          {isPaid && (
                            <span className="ml-2 text-xs font-semibold px-2.5 py-1 rounded-full"
                              style={{ background: "var(--green-dim)", color: "var(--green)" }}>
                              Pago
                            </span>
                          )}
                        </p>
                      </div>
                      <p className="money text-base font-semibold shrink-0 ml-4" style={{ color: "var(--red)" }}>
                        -{fmt(amount)}
                      </p>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
    </Modal>
  );
}

// ── Página ──────────────────────────────────────────────────────
export default function Goals() {
  const {
    user,
    loading,
    isAuthReady,
    categories,
    dataCategoryExpenses,
    goals,
    addGoal,
    updateGoal,
    deleteGoal,
    transactions,
  } = useUser();
  const router = useRouter();

  const [showModal, setShowModal] = useState(false);
  const [confirmingGoalDelete, setConfirmingGoalDelete] = useState<{
    goalId: string;
    categoryName: string;
    limit: number;
  } | null>(null);
  const [deletingGoal, setDeletingGoal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);

  useEffect(() => {
    if (isAuthReady && !user) router.push("/login");
  }, [user, isAuthReady, router]);

  const goalsMap = useMemo(() => {
    const map: Record<string, { id: string; limit: number }> = {};
    for (const g of goals ?? []) {
      map[g.categoryId] = { id: g.id, limit: g.monthlyLimit };
    }
    return map;
  }, [goals]);

  const categoriesWithGoal = Object.keys(goalsMap);
  const categoriesAvailable =
    categories?.filter((c) => !categoriesWithGoal.includes(c.id)) ?? [];

  const getSpent = (categoryId: string): number =>
    dataCategoryExpenses?.expenses.find((e) => e.categoryId === categoryId)
      ?.amount ?? 0;

  const getCategoryName = (categoryId: string): string =>
    categories?.find((c) => c.id === categoryId)?.name ?? "Categoria";

  const handleSaveEdit = async (categoryId: string) => {
    const limit = parseMoneyInput(editValue);
    if (!limit || limit <= 0) return;
    const goalId = goalsMap[categoryId]?.id;
    if (!goalId) return;
    setSaving(true);
    try {
      await updateGoal(goalId, limit);
      setEditingId(null);
      setEditValue("");
    } finally {
      setSaving(false);
    }
  };

  const fmt = (v: number) =>
    v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

  const totalLimit = Object.values(goalsMap).reduce((a, b) => a + b.limit, 0);
  const totalSpent = Object.keys(goalsMap).reduce(
    (acc, id) => acc + getSpent(id),
    0
  );
  const totalPercent =
    totalLimit > 0 ? Math.min((totalSpent / totalLimit) * 100, 100) : 0;
  const overBudgetCount = Object.keys(goalsMap).filter(
    (id) => getSpent(id) > goalsMap[id].limit
  ).length;
  const hasGoals = Object.keys(goalsMap).length > 0;

  if (loading || goals === null)
    return <LoadingState label="Carregando metas…" />;
  if (!user) return null;

  return (
    <div className="flex flex-col gap-6 animate-fade-in pb-48">
      <Title navigateMonth={true}>Metas</Title>

      {/* Card resumo geral */}
      {hasGoals && (
        <div
          className="rounded-xl p-4 flex flex-col gap-3"
          style={{
            background: "var(--bg-surface)",
            border: "1px solid var(--border-default)",
            boxShadow: "var(--shadow-card)",
          }}
        >
          <div className="flex justify-between items-start gap-4">
            <div className="min-w-0">
              <p
                className="type-label mb-1.5"
                style={{ color: "var(--text-muted)" }}
              >
                Orçamento total
              </p>
              <p
                className="money money-pair font-semibold leading-none whitespace-nowrap"
                style={{ color: "var(--text-primary)" }}
              >
                {fmt(totalLimit)}
              </p>
            </div>
            <div className="text-right min-w-0">
              <p
                className="type-label mb-1.5"
                style={{ color: "var(--text-muted)" }}
              >
                Gasto até agora
              </p>
              <p
                className="money money-pair font-semibold leading-none whitespace-nowrap"
                style={{
                  color:
                    totalSpent > totalLimit ? "var(--red)" : "var(--green)",
                }}
              >
                {fmt(totalSpent)}
              </p>
            </div>
          </div>

          <div>
            <div className="flex justify-between type-meta mb-1.5">
              <span>Progresso</span>
              <span className="font-semibold">{totalPercent.toFixed(1)}%</span>
            </div>
            <div
              className="h-2 rounded-full overflow-hidden"
              style={{ background: "var(--bg-overlay)" }}
            >
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${totalPercent}%`,
                  background:
                    totalPercent >= 100
                      ? "var(--red)"
                      : totalPercent >= 80
                      ? "var(--yellow)"
                      : "var(--green)",
                }}
              />
            </div>
          </div>

          {overBudgetCount > 0 && (
            <div
              className="flex items-center gap-2 text-[13px] font-medium"
              style={{ color: "var(--red)" }}
            >
              <FiAlertTriangle className="h-3 w-3 shrink-0" />
              {overBudgetCount}{" "}
              {overBudgetCount === 1
                ? "categoria ultrapassou"
                : "categorias ultrapassaram"}{" "}
              o limite este mês.
            </div>
          )}
        </div>
      )}

      {/* Empty state */}
      {!hasGoals && (
        <EmptyState
          icon={
            <MdOutlineFlagCircle
              className="h-6 w-6"
              style={{ color: "var(--accent-light)" }}
            />
          }
          title="Nenhuma meta definida"
          description="Adicione metas para controlar seus gastos por categoria."
          actionLabel={
            categoriesAvailable.length > 0 ? "Criar primeira meta" : undefined
          }
          onAction={() => setShowModal(true)}
        />
      )}

      {/* Lista de metas */}
      {hasGoals && (
        <div className="flex flex-col gap-3 ">
          {/* Cabeçalho da seção */}
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>
              {Object.keys(goalsMap).length} meta
              {Object.keys(goalsMap).length !== 1 ? "s" : ""} definida
              {Object.keys(goalsMap).length !== 1 ? "s" : ""}
            </h2>
            {categoriesAvailable.length > 0 && (
              <button
                onClick={() => setShowModal(true)}
                className="button button-primary flex items-center gap-1.5"
                style={{ padding: "0 1rem" }}
              >
                <MdAdd className="h-3.5 w-3.5" />
                Nova meta
              </button>
            )}
          </div>

          {Object.entries(goalsMap).map(
            ([categoryId, { id: goalId, limit }]) => {
              const spent = getSpent(categoryId);
              const percent = Math.min((spent / limit) * 100, 100);
              const isOver = spent > limit;
              const isWarning = !isOver && percent >= 80;

              return (
                <div
                  key={categoryId}
                  className="rounded-xl p-5 transition-colors"
                  style={{
                    background: "var(--bg-surface)",
                    border: `1px solid ${
                      isOver
                        ? "var(--red-dim)"
                        : isWarning
                        ? "var(--yellow-dim)"
                        : "var(--border-default)"
                    }`,
                    boxShadow: "var(--shadow-card)",
                  }}
                >
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p
                          className="text-[17px] font-semibold truncate"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {getCategoryName(categoryId)}
                        </p>
                        {isOver && (
                          <span
                            className="text-xs font-semibold px-2.5 py-1 rounded-full shrink-0"
                            style={{
                              background: "var(--red-dim)",
                              color: "var(--red)",
                            }}
                          >
                            Excedeu
                          </span>
                        )}
                        {isWarning && (
                          <span
                            className="text-xs font-semibold px-2.5 py-1 rounded-full shrink-0"
                            style={{
                              background: "var(--yellow-dim)",
                              color: "var(--yellow)",
                            }}
                          >
                            Atenção
                          </span>
                        )}
                      </div>

                      <p
                        className="text-sm mt-1"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {fmt(spent)} de{" "}
                        {editingId === categoryId ? (
                          <span className="inline-flex items-center gap-1">
                            <input
                              type="text"
                              inputMode="numeric"
                              aria-label={`Novo limite de ${getCategoryName(categoryId)}`}
                              value={editValue}
                              onChange={(e) => setEditValue(maskMoneyInput(e.target.value))}
                              className="w-28 rounded-md px-2.5 py-1.5 text-sm"
                              style={{
                                background: "var(--bg-elevated)",
                                border: "1px solid var(--border-subtle)",
                                color: "var(--text-primary)",
                              }}
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.key === "Enter")
                                  handleSaveEdit(categoryId);
                                if (e.key === "Escape") setEditingId(null);
                              }}
                            />
                            <button
                              type="button"
                              aria-label="Salvar limite"
                              onClick={() => handleSaveEdit(categoryId)}
                              className="cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center"
                              style={{ color: "var(--green)" }}
                              disabled={saving}
                            >
                              <MdCheck className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              aria-label="Cancelar edição"
                              onClick={() => setEditingId(null)}
                              className="cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center"
                              style={{ color: "var(--text-muted)" }}
                            >
                              <MdClose className="h-4 w-4" />
                            </button>
                          </span>
                        ) : (
                          <button
                            onClick={() => {
                              setEditingId(categoryId);
                              setEditValue(formatMoneyInput(limit));
                            }}
                            className="underline cursor-pointer"
                            style={{ color: "var(--text-secondary)" }}
                          >
                            {fmt(limit)}
                          </button>
                        )}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 ml-2">
                      <button
                        type="button"
                        aria-label={`Editar meta de ${getCategoryName(categoryId)}`}
                        onClick={() => {
                          setEditingId(categoryId);
                          setEditValue(formatMoneyInput(limit));
                        }}
                        className="h-11 w-11 rounded-full flex items-center justify-center cursor-pointer transition-colors"
                        style={{ color: "var(--accent-light)" }}
                      >
                        <MdEdit className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Excluir meta de ${getCategoryName(categoryId)}`}
                        onClick={() =>
                          setConfirmingGoalDelete({
                            goalId,
                            categoryName: getCategoryName(categoryId),
                            limit,
                          })
                        }
                        className="h-11 w-11 rounded-full flex items-center justify-center cursor-pointer transition-colors"
                        style={{ color: "var(--red)" }}
                      >
                        <MdDelete className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Barra de progresso */}
                  <div>
                    <div
                      role="progressbar"
                      aria-label={`Uso da meta de ${getCategoryName(categoryId)}`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(percent)}
                      className="h-2 rounded-full overflow-hidden"
                      style={{ background: "var(--bg-overlay)" }}
                    >
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${percent}%`,
                          background: isOver
                            ? "var(--red)"
                            : isWarning
                            ? "var(--yellow)"
                            : "var(--accent)",
                        }}
                      />
                    </div>
                    <p
                      className="text-[13px] font-medium mt-1.5 text-right"
                      style={{
                        color: isOver
                          ? "var(--red)"
                          : isWarning
                          ? "var(--yellow)"
                          : "var(--text-muted)",
                      }}
                    >
                      {percent.toFixed(1)}% usado
                    </p>
                  </div>

                  {/* Ver gastos */}
                  <button
                    onClick={() => setSelectedCategoryId(categoryId)}
                    className="flex items-center gap-1.5 mt-3 pt-3 w-full min-h-[44px] text-sm font-medium cursor-pointer transition-opacity hover:opacity-70"
                    style={{
                      borderTop: "1px solid var(--border-subtle)",
                      color: "var(--accent-light)",
                    }}
                  >
                    <FiChevronRight className="h-3.5 w-3.5" />
                    Ver gastos desta categoria
                  </button>
                </div>
              );
            }
          )}

          {/* Botão de adicionar mais metas (ao final da lista) */}
          {categoriesAvailable.length > 0 && (
            <button
              onClick={() => setShowModal(true)}
              className="flex items-center justify-center gap-2 w-full min-h-[52px] rounded-md text-base font-medium transition-all cursor-pointer"
              style={{
                background: "transparent",
                border: "1px dashed var(--border-subtle)",
                color: "var(--text-muted)",
              }}
            >
              <MdAdd className="h-4 w-4" />
              Adicionar outra meta
            </button>
          )}
        </div>
      )}

      {/* Modal nova meta */}
      {showModal && (
        <AddGoalModal
          categoriesAvailable={categoriesAvailable}
          onClose={() => setShowModal(false)}
          onSave={addGoal}
        />
      )}

      {/* Modal detalhe de meta */}
      {selectedCategoryId && goalsMap[selectedCategoryId] && (
        <GoalDetailModal
          categoryId={selectedCategoryId}
          categoryName={getCategoryName(selectedCategoryId)}
          limit={goalsMap[selectedCategoryId].limit}
          spent={getSpent(selectedCategoryId)}
          transactions={transactions ?? []}
          onClose={() => setSelectedCategoryId(null)}
        />
      )}

      {confirmingGoalDelete && (
        <ConfirmDialog
          title={`Apagar a meta de ${confirmingGoalDelete.categoryName}?`}
          description={
            <>
              O limite mensal de {fmt(confirmingGoalDelete.limit)} para{" "}
              {confirmingGoalDelete.categoryName} será apagado. As
              transações da categoria não são afetadas.
            </>
          }
          confirmLabel="Apagar meta"
          loading={deletingGoal}
          onConfirm={async () => {
            setDeletingGoal(true);
            try {
              await deleteGoal(confirmingGoalDelete.goalId);
              setConfirmingGoalDelete(null);
            } catch {
              // O erro já vira toast no contexto.
            } finally {
              setDeletingGoal(false);
            }
          }}
          onCancel={() => setConfirmingGoalDelete(null)}
        />
      )}
    </div>
  );
}
