import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";
import { ICategory } from "@/domain/interfaces/category/ICategory";
import { IInvestment } from "@/domain/interfaces/investment/IInvestment";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";

export interface InvestmentContribution {
  transactionId: string;
  description: string;
  eventDate: Date;
  amount: number;
  investmentId: string | null;
  assetName: string | null;
  interestRate: number | null;
  currentValue: number;
}

export interface AssetSummary {
  assetKey: string;
  assetName: string;
  totalInvested: number;
  currentValue: number;
  gain: number;
  gainPct: number;
  weightedRate: number;
  contributions: InvestmentContribution[];
}

export interface UntaggedContributionGroup {
  transactionId: string;
  description: string;
  categoryName: string;
  totalContributed: number;
  firstContributionDate: Date;
  contributionsCount: number;
}

export interface InvestmentEvolutionPoint {
  label: string;
  monthDate: Date;
  principal: number;
  projectedValue: number;
}

export interface InvestmentSummary {
  totalInvested: number;
  totalCurrentValue: number;
  totalGain: number;
  totalGainPct: number;
  taggedAssetsCount: number;
  assets: AssetSummary[];
  untagged: UntaggedContributionGroup[];
  evolution: InvestmentEvolutionPoint[];
  hasAnyInvestmentTransactions: boolean;
}

const MONTHS_SHORT = [
  "Jan", "Fev", "Mar", "Abr", "Mai", "Jun",
  "Jul", "Ago", "Set", "Out", "Nov", "Dez",
];

function monthsBetweenUnclamped(from: Date, to: Date): number {
  const fromM = from.getUTCFullYear() * 12 + from.getUTCMonth();
  const toM = to.getUTCFullYear() * 12 + to.getUTCMonth();
  return Math.max(0, toM - fromM);
}

function compound(amount: number, annualRatePct: number, months: number): number {
  const monthlyRate = Math.pow(1 + annualRatePct / 100, 1 / 12) - 1;
  return amount * Math.pow(1 + monthlyRate, months);
}

export class CalculateInvestmentSummaryUsecase {
  execute(
    transactions: ITransaction[],
    categories: ICategory[],
    investments: IInvestment[],
    asOfDate: Date = new Date()
  ): InvestmentSummary {
    const investmentCategoryIds = new Set(
      categories.filter((c) => /invest/i.test(c.name)).map((c) => c.id)
    );

    const investmentTxs = transactions.filter(
      (t) =>
        t.type === TransactionTypes.WITHDRAW &&
        investmentCategoryIds.has(t.categoryId) &&
        !t.creditCardId
    );

    const investmentByTxId = new Map(
      investments.map((i) => [i.transactionId, i])
    );

    const contributions: InvestmentContribution[] = [];

    for (const t of investmentTxs) {
      const excludedInstallments = new Set(
        t.recurrence?.excludedInstallments ?? []
      );
      const excludedFixeds = t.recurrence?.excludedFixeds ?? [];

      t.paymentHistory.forEach((p, idx) => {
        if (!p.isPaid) return;

        if (
          t.kind === TransactionKind.INSTALLMENT &&
          excludedInstallments.has(idx + 1)
        )
          return;

        if (
          t.kind === TransactionKind.FIXED &&
          excludedFixeds.some(
            (ef) =>
              ef.year === p.dueDate.getFullYear() &&
              ef.month === p.dueDate.getMonth() + 1
          )
        )
          return;

        const linked = investmentByTxId.get(t.id) ?? null;
        const eventDate = new Date(p.dueDate);
        const months = monthsBetweenUnclamped(eventDate, asOfDate);
        const currentValue = linked
          ? compound(p.amount, linked.interestRate, months)
          : p.amount;

        contributions.push({
          transactionId: t.id,
          description: t.description || "Sem descrição",
          eventDate,
          amount: p.amount,
          investmentId: linked?.id ?? null,
          assetName: linked?.assetName ?? null,
          interestRate: linked?.interestRate ?? null,
          currentValue,
        });
      });
    }

    const hasAnyInvestmentTransactions = investmentTxs.length > 0;

    const tagged = contributions.filter((c) => c.investmentId !== null);
    const untaggedContribs = contributions.filter(
      (c) => c.investmentId === null
    );

    const untaggedMap = new Map<string, UntaggedContributionGroup>();
    for (const c of untaggedContribs) {
      const tx = investmentTxs.find((t) => t.id === c.transactionId);
      const category = categories.find((cat) => cat.id === tx?.categoryId);
      const existing = untaggedMap.get(c.transactionId);
      if (existing) {
        existing.totalContributed += c.amount;
        existing.contributionsCount += 1;
        if (c.eventDate < existing.firstContributionDate) {
          existing.firstContributionDate = c.eventDate;
        }
      } else {
        untaggedMap.set(c.transactionId, {
          transactionId: c.transactionId,
          description: c.description,
          categoryName: category?.name ?? "Sem categoria",
          totalContributed: c.amount,
          firstContributionDate: c.eventDate,
          contributionsCount: 1,
        });
      }
    }
    const untagged = Array.from(untaggedMap.values()).sort(
      (a, b) => b.totalContributed - a.totalContributed
    );

    const assetMap = new Map<string, AssetSummary>();
    for (const c of tagged) {
      const key = (c.assetName ?? "").trim().toLowerCase();
      const existing = assetMap.get(key);
      if (existing) {
        existing.totalInvested += c.amount;
        existing.currentValue += c.currentValue;
        existing.contributions.push(c);
      } else {
        assetMap.set(key, {
          assetKey: key,
          assetName: c.assetName ?? "",
          totalInvested: c.amount,
          currentValue: c.currentValue,
          gain: 0,
          gainPct: 0,
          weightedRate: 0,
          contributions: [c],
        });
      }
    }

    const assets = Array.from(assetMap.values()).map((a) => {
      const gain = a.currentValue - a.totalInvested;
      const gainPct = a.totalInvested > 0 ? (gain / a.totalInvested) * 100 : 0;
      const weightedRate =
        a.totalInvested > 0
          ? a.contributions.reduce(
              (sum, c) => sum + (c.interestRate ?? 0) * c.amount,
              0
            ) / a.totalInvested
          : 0;
      return { ...a, gain, gainPct, weightedRate };
    });
    assets.sort((a, b) => b.currentValue - a.currentValue);

    const totalInvested = contributions.reduce((s, c) => s + c.amount, 0);
    const totalCurrentValue = contributions.reduce(
      (s, c) => s + c.currentValue,
      0
    );
    const totalGain = totalCurrentValue - totalInvested;
    const totalGainPct =
      totalInvested > 0 ? (totalGain / totalInvested) * 100 : 0;

    const evolution: InvestmentEvolutionPoint[] = [];
    if (contributions.length > 0) {
      const earliest = contributions.reduce(
        (min, c) => (c.eventDate < min ? c.eventDate : min),
        contributions[0].eventDate
      );
      const startMonth = new Date(
        earliest.getFullYear(),
        earliest.getMonth(),
        1
      );
      const endMonth = new Date(
        asOfDate.getFullYear(),
        asOfDate.getMonth(),
        1
      );

      let cursor = new Date(startMonth);
      while (cursor <= endMonth) {
        const bucketEnd = new Date(
          cursor.getFullYear(),
          cursor.getMonth() + 1,
          0,
          23,
          59,
          59,
          999
        );

        let principal = 0;
        let projectedValue = 0;
        for (const c of contributions) {
          if (c.eventDate > bucketEnd) continue;
          principal += c.amount;
          if (c.investmentId && c.interestRate !== null) {
            const months = monthsBetweenUnclamped(c.eventDate, bucketEnd);
            projectedValue += compound(c.amount, c.interestRate, months);
          } else {
            projectedValue += c.amount;
          }
        }

        evolution.push({
          label: `${MONTHS_SHORT[cursor.getMonth()]}/${String(
            cursor.getFullYear()
          ).slice(-2)}`,
          monthDate: new Date(cursor),
          principal,
          projectedValue,
        });

        cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
      }
    }

    return {
      totalInvested,
      totalCurrentValue,
      totalGain,
      totalGainPct,
      taggedAssetsCount: assets.length,
      assets,
      untagged,
      evolution,
      hasAnyInvestmentTransactions,
    };
  }
}
