"use client";

import { useMemo } from "react";
import { useUser } from "@/app/hooks/useUser";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";

const fmt = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const fmtDate = (d: Date) =>
  new Date(d).toLocaleDateString("pt-BR", {
    day: "2-digit", month: "2-digit", year: "numeric",
  });

const MONTH_NAMES = ["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"];

// ── Lógica idêntica ao MetricsUsecase ────────────────────────────────────────
function computeMetrics(
  transactions: ITransaction[],
  month: number,
  year: number
) {
  type Row = {
    id: string; kind: string; desc: string; type: string;
    amount: number; isPaid: boolean; source: string; warn: string;
  };
  const rows: Row[] = [];
  let revenues = 0, expenses = 0, revenuesPaid = 0, expensesPaid = 0;

  for (const t of transactions) {
    if (t.type === TransactionTypes.TRANSFER) continue;
    const isDeposit = t.type === TransactionTypes.DEPOSIT;
    const isExpense = t.type === TransactionTypes.WITHDRAW && !!t.categoryId;
    if (!isDeposit && !isExpense) continue;

    let amount: number;
    let isPaid: boolean;
    let source: string;
    let warn = "";

    if (t.kind === TransactionKind.FIXED) {
      const pay = t.paymentHistory.find((p) => {
        const d = new Date(p.dueDate);
        return d.getFullYear() === year && d.getMonth() + 1 === month;
      });

      if (!pay) {
        if (t.recurrence?.endDate) {
          rows.push({ id: t.id, kind: "FIXED", desc: t.description ?? "", type: isDeposit ? "Receita" : "Despesa", amount: 0, isPaid: false, source: "fora do período (endDate)", warn: "IGNORADO" });
          continue;
        }
        amount = t.amount;
        isPaid = false;
        source = `virtual → transaction.amount`;
        warn = "virtual";
      } else {
        amount = pay.amount;
        isPaid = pay.isPaid;
        source = `pay ${fmtDate(pay.dueDate)}`;
        if (Math.abs(pay.amount - t.amount) > 0.01) warn = `≠ base(${fmt(t.amount)})`;
      }
    } else if (t.kind === TransactionKind.INSTALLMENT) {
      const excl = t.recurrence?.excludedInstallments ?? [];
      const pay = t.paymentHistory.find((p, i) => {
        if (excl.includes(i + 1)) return false;
        const d = new Date(p.dueDate);
        return d.getFullYear() === year && d.getMonth() + 1 === month;
      });
      amount = pay?.amount ?? t.amount;
      isPaid = pay?.isPaid ?? false;
      source = pay ? `INSTALLMENT pay` : `INSTALLMENT → base`;
    } else {
      const pay = t.paymentHistory[0];
      amount = pay?.amount ?? t.amount;
      isPaid = pay?.isPaid ?? false;
      source = "SIMPLE pay[0]";
    }

    if (isDeposit) { revenues += amount; if (isPaid) revenuesPaid += amount; }
    else { expenses += amount; if (isPaid) expensesPaid += amount; }

    rows.push({ id: t.id, kind: t.kind, desc: t.description ?? "(s/desc)", type: isDeposit ? "Receita" : "Despesa", amount, isPaid, source, warn });
  }

  return { revenues, expenses, revenuesPaid, expensesPaid, rows };
}

// ── Determina quais transações de allTransactions se aplicam ao mês ──────────
function getTransactionsForMonth(
  all: ITransaction[],
  month: number,
  year: number
): ITransaction[] {
  const result: ITransaction[] = [];

  for (const t of all) {
    if (t.kind === TransactionKind.SIMPLE) {
      const d = new Date(t.dueDate);
      if (d.getFullYear() === year && d.getMonth() + 1 === month) result.push(t);
    } else if (t.kind === TransactionKind.FIXED) {
      const start = new Date(t.dueDate);
      const end = t.recurrence?.endDate ? new Date(t.recurrence.endDate) : null;
      const excl = (t.recurrence?.excludedFixeds ?? []) as Array<{ year: number; month: number }>;
      const occ = new Date(year, month - 1, start.getDate());
      if (occ < new Date(start.getFullYear(), start.getMonth(), 1)) continue;
      if (end && occ > end) continue;
      if (excl.some((ef) => ef.year === year && ef.month === month)) continue;
      result.push(t);
    } else if (t.kind === TransactionKind.INSTALLMENT) {
      const excl = t.recurrence?.excludedInstallments ?? [];
      const hasEntry = t.paymentHistory.some((p, i) => {
        if (excl.includes(i + 1)) return false;
        const d = new Date(p.dueDate);
        return d.getFullYear() === year && d.getMonth() + 1 === month;
      });
      if (hasEntry) result.push(t);
    }
  }

  return result;
}

// ── Página ────────────────────────────────────────────────────────────────────
function DiagnosePageInner() {

  const { allTransactions, transactions: ctxTx, metrics, accounts, month, year } = useUser();

  // 1. Transações do mês calculadas direto de allTransactions (sem passar por FilteredTxUsecase)
  const txForMonth = useMemo(
    () => (allTransactions ? getTransactionsForMonth(allTransactions, month, year) : []),
    [allTransactions, month, year]
  );

  // 2. Métricas calculadas direto de allTransactions
  const diagDirect = useMemo(
    () => computeMetrics(txForMonth, month, year),
    [txForMonth, month, year]
  );

  // 3. Métricas calculadas a partir das filteredTx do contexto (o que MetricsUsecase recebe)
  const diagCtx = useMemo(
    () => (ctxTx ? computeMetrics(ctxTx, month, year) : null),
    [ctxTx, month, year]
  );

  const fixedForMonth = txForMonth.filter((t) => t.kind === TransactionKind.FIXED);

  return (
    <div className="flex flex-col gap-6 p-4" style={{ fontFamily: "monospace", fontSize: 13 }}>
      <h1 style={{ fontSize: 18, fontWeight: "bold", color: "var(--text-primary)" }}>
        Diagnóstico — {MONTH_NAMES[month - 1]}/{year}
      </h1>

      {/* ── Comparativo de totais ───────────────────────────────────────────── */}
      <Section title="Comparativo de Totais">
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <Th>Fonte</Th>
            <Th right>Despesas</Th>
            <Th right>Pago</Th>
            <Th right>A pagar</Th>
            <Th right>Receitas</Th>
          </thead>
          <tbody>
            <TotalRow
              label="Context (metrics state)"
              exp={metrics?.expenses ?? 0}
              paid={metrics?.expensesPaid ?? 0}
              rev={metrics?.revenues ?? 0}
              highlight={false}
            />
            <TotalRow
              label="Recalculado — allTransactions direto"
              exp={diagDirect.expenses}
              paid={diagDirect.expensesPaid}
              rev={diagDirect.revenues}
              highlight={Math.abs(diagDirect.expenses - (metrics?.expenses ?? 0)) > 0.01}
            />
            {diagCtx && (
              <TotalRow
                label="Recalculado — filteredTx do context"
                exp={diagCtx.expenses}
                paid={diagCtx.expensesPaid}
                rev={diagCtx.revenues}
                highlight={Math.abs(diagCtx.expenses - (metrics?.expenses ?? 0)) > 0.01}
              />
            )}
          </tbody>
        </table>
        <p style={{ color: "var(--text-muted)", fontSize: 11, marginTop: 6 }}>
          allTransactions: {allTransactions?.length ?? 0} transações totais &nbsp;|&nbsp;
          txForMonth: {txForMonth.length} aplicáveis ao mês &nbsp;|&nbsp;
          filteredTx (context): {ctxTx?.length ?? 0}
        </p>
      </Section>

      {/* ── Tabela detalhada — allTransactions ─────────────────────────────── */}
      <Section title={`Transações do mês — allTransactions (${diagDirect.rows.length} itens)`}>
        <TxTable rows={diagDirect.rows} expenses={diagDirect.expenses} expensesPaid={diagDirect.expensesPaid} />
      </Section>

      {/* ── Tabela detalhada — filteredTx ──────────────────────────────────── */}
      {diagCtx && (
        <Section title={`Transações do mês — filteredTx context (${diagCtx.rows.length} itens)`}>
          <TxTable rows={diagCtx.rows} expenses={diagCtx.expenses} expensesPaid={diagCtx.expensesPaid} />
        </Section>
      )}

      {/* ── paymentHistory das FIXED deste mês ─────────────────────────────── */}
      <Section title={`paymentHistory das FIXED deste mês (${fixedForMonth.length})`}>
        {fixedForMonth.length === 0 && (
          <p style={{ color: "var(--text-muted)" }}>Nenhuma FIXED aplicável.</p>
        )}
        {fixedForMonth.map((t) => {
          const payThisMonth = t.paymentHistory.find((p) => {
            const d = new Date(p.dueDate);
            return d.getFullYear() === year && d.getMonth() + 1 === month;
          });
          const isExpense = t.type === TransactionTypes.WITHDRAW;
          return (
            <div key={t.id} style={{ marginBottom: 16 }}>
              <p style={{ color: "var(--text-primary)", fontWeight: "bold" }}>
                [{isExpense ? "Despesa" : "Receita"}] {t.description ?? "(s/desc)"}
                &nbsp;— base: {fmt(t.amount)}
                &nbsp;— endDate: {t.recurrence?.endDate ? fmtDate(new Date(t.recurrence.endDate)) : "sem fim"}
              </p>
              <p style={{ fontSize: 12, color: payThisMonth ? "var(--green)" : "var(--yellow)" }}>
                Entry {month}/{year}:{" "}
                {payThisMonth
                  ? `amount=${fmt(payThisMonth.amount)} isPaid=${payThisMonth.isPaid} dueDate=${fmtDate(payThisMonth.dueDate)}`
                  : "NÃO ENCONTRADO → usa transaction.amount"}
              </p>
              <details style={{ marginTop: 4 }}>
                <summary style={{ color: "var(--text-muted)", cursor: "pointer", fontSize: 11 }}>
                  Ver paymentHistory completo ({t.paymentHistory.length} entradas)
                </summary>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11, marginTop: 4 }}>
                  <thead>
                    <tr style={{ color: "var(--text-muted)" }}>
                      <Th>#</Th><Th>dueDate (local)</Th><Th right>amount</Th><Th center>isPaid</Th><Th>paidAt</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {t.paymentHistory.map((p, i) => {
                      const d = new Date(p.dueDate);
                      const isThis = d.getFullYear() === year && d.getMonth() + 1 === month;
                      return (
                        <tr
                          key={i}
                          style={{
                            borderBottom: "1px solid var(--border-subtle)",
                            background: isThis ? "rgba(99,102,241,0.14)" : "transparent",
                          }}
                        >
                          <td style={{ padding: "2px 4px", color: "var(--text-muted)" }}>{i + 1}</td>
                          <td style={{ padding: "2px 4px", color: isThis ? "var(--accent-light)" : "var(--text-secondary)" }}>
                            {fmtDate(d)}{isThis ? " ← este mês" : ""}
                          </td>
                          <td style={{ textAlign: "right", padding: "2px 4px", color: "var(--text-primary)" }}>{fmt(p.amount)}</td>
                          <td style={{ textAlign: "center", padding: "2px 4px", color: p.isPaid ? "var(--green)" : "var(--text-muted)" }}>
                            {p.isPaid ? "✓" : "—"}
                          </td>
                          <td style={{ padding: "2px 4px", color: "var(--text-disabled)", fontSize: 10 }}>
                            {p.paidAt ? fmtDate(new Date(p.paidAt)) : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </details>
            </div>
          );
        })}
      </Section>

      {/* ── Contas ──────────────────────────────────────────────────────────── */}
      <Section title="Contas">
        {(accounts ?? []).map((a) => (
          <p key={a.id} style={{ color: "var(--text-primary)" }}>
            {a.name}: <strong>{fmt(a.balance)}</strong>
          </p>
        ))}
        <p style={{ color: "var(--text-muted)", marginTop: 4 }}>
          Total: {fmt((accounts ?? []).reduce((s, a) => s + a.balance, 0))}
        </p>
      </Section>
    </div>
  );
}

// ── Helpers de UI ──────────────────────────────────────────────────────────────
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div
      className="rounded-xl p-4 flex flex-col gap-2"
      style={{ background: "var(--bg-surface)", border: "1px solid var(--border-subtle)", overflowX: "auto" }}
    >
      <p style={{ fontWeight: "bold", color: "var(--text-primary)", marginBottom: 4 }}>{title}</p>
      {children}
    </div>
  );
}

function Th({ children, right, center }: { children?: React.ReactNode; right?: boolean; center?: boolean }) {
  return (
    <th
      style={{
        textAlign: right ? "right" : center ? "center" : "left",
        padding: "3px 6px",
        color: "var(--text-muted)",
        borderBottom: "1px solid var(--border-subtle)",
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </th>
  );
}

function TotalRow({ label, exp, paid, rev, highlight }: { label: string; exp: number; paid: number; rev: number; highlight: boolean }) {
  const fmt2 = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return (
    <tr style={{ borderBottom: "1px solid var(--border-subtle)", background: highlight ? "rgba(234,179,8,0.08)" : "transparent" }}>
      <td style={{ padding: "4px 8px", color: "var(--text-primary)" }}>{label}</td>
      <td style={{ textAlign: "right", padding: "4px 8px", color: highlight ? "var(--yellow)" : "var(--red)", fontWeight: highlight ? "bold" : "normal" }}>{fmt2(exp)}</td>
      <td style={{ textAlign: "right", padding: "4px 8px", color: "var(--text-secondary)" }}>{fmt2(paid)}</td>
      <td style={{ textAlign: "right", padding: "4px 8px", color: "var(--text-secondary)" }}>{fmt2(exp - paid)}</td>
      <td style={{ textAlign: "right", padding: "4px 8px", color: "var(--green)" }}>{fmt2(rev)}</td>
    </tr>
  );
}

type Row = { id: string; kind: string; desc: string; type: string; amount: number; isPaid: boolean; source: string; warn: string };

function TxTable({ rows, expenses, expensesPaid }: { rows: Row[]; expenses: number; expensesPaid: number }) {
  return (
    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
      <thead>
        <tr>
          <Th>Kind</Th><Th>Tipo</Th><Th>Descrição</Th><Th right>Valor</Th><Th center>Pago</Th><Th>Fonte</Th><Th>Obs</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr
            key={i}
            style={{
              borderBottom: "1px solid var(--border-subtle)",
              background: r.warn.includes("IGNORADO") ? "rgba(239,68,68,0.08)" : r.warn ? "rgba(234,179,8,0.08)" : "transparent",
            }}
          >
            <td style={{ padding: "3px 6px", color: "var(--text-muted)" }}>{r.kind}</td>
            <td style={{ padding: "3px 6px", color: r.type === "Despesa" ? "var(--red)" : "var(--green)" }}>{r.type}</td>
            <td style={{ padding: "3px 6px", color: "var(--text-primary)" }}>{r.desc}</td>
            <td style={{ textAlign: "right", padding: "3px 6px", fontWeight: "bold", color: "var(--text-primary)" }}>
              {r.amount.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
            </td>
            <td style={{ textAlign: "center", padding: "3px 6px", color: r.isPaid ? "var(--green)" : "var(--text-muted)" }}>
              {r.isPaid ? "✓" : "—"}
            </td>
            <td style={{ padding: "3px 6px", color: "var(--text-disabled)", fontSize: 11 }}>{r.source}</td>
            <td style={{ padding: "3px 6px", color: "var(--yellow)", fontSize: 11 }}>{r.warn}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr style={{ borderTop: "2px solid var(--border-strong)", fontWeight: "bold" }}>
          <td colSpan={3} style={{ padding: "4px 6px", color: "var(--text-primary)" }}>TOTAL Despesas</td>
          <td style={{ textAlign: "right", padding: "4px 6px", color: "var(--red)" }}>
            {expenses.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
          </td>
          <td style={{ textAlign: "center", padding: "4px 6px", color: "var(--green)", fontSize: 11 }}>
            {expensesPaid.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
          </td>
          <td colSpan={2} style={{ padding: "4px 6px", color: "var(--text-muted)", fontSize: 11 }}>
            A pagar: {(expenses - expensesPaid).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
          </td>
        </tr>
      </tfoot>
    </table>
  );
}

export default function DiagnosePage() {
  // Diagnóstico interno: indisponível em produção (S4).
  if (process.env.NODE_ENV === "production") {
    return <p style={{ padding: "24px" }}>Página indisponível.</p>;
  }
  return <DiagnosePageInner />;
}
