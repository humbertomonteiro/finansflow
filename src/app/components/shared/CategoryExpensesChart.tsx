"use client";

import React, { useEffect, useState } from "react";
import { Doughnut } from "react-chartjs-2";
import { useTheme } from "next-themes";
import { getChartTokens, withAlpha } from "@/utils/chartTheme";
import { Chart as ChartJS, ArcElement, Tooltip, Legend, type TooltipItem } from "chart.js";
import { GenerateCategoryChartDataUsecase } from "@/domain/usecases/transaction/GenerateCategoryChartDataUsecase";
import { CategoryExpensesSummary } from "@/domain/usecases/transaction/CalculateCategoryExpensesUsecase";

ChartJS.register(ArcElement, Tooltip, Legend);

interface CategoryExpensesChartProps {
  dataCategoryExpenses: CategoryExpensesSummary | null;
}

export function CategoryExpensesChart({
  dataCategoryExpenses,
}: CategoryExpensesChartProps) {
  const { resolvedTheme } = useTheme();

  // Cores vindas dos tokens --chart-*; relê os tokens computados
  // sempre que o tema troca. O usecase monta labels/valores; a
  // apresentação (paleta categórica e borda entre fatias) é da UI.
  const [tokens, setTokens] = useState(() => getChartTokens());
  useEffect(() => {
    setTokens(getChartTokens());
  }, [resolvedTheme]);

  const usecase = new GenerateCategoryChartDataUsecase();
  const baseData = usecase.execute(dataCategoryExpenses);
  const chartData = {
    ...baseData,
    datasets: baseData.datasets.map((dataset) => ({
      ...dataset,
      backgroundColor: dataset.data.map((_, i) =>
        withAlpha(tokens.categorical[i % tokens.categorical.length], 0.75)
      ),
      borderColor: dataset.data.map(() => tokens.surface),
    })),
  };

  const tooltipBg = tokens.tooltipBg;
  const tooltipBorder = tokens.tooltipBorder;
  const titleColor = tokens.text;
  const bodyColor = tokens.tick;
  const legendColor = tokens.tick;

  const options = {
    responsive: true,
    // true aqui garante que o chart respeita a proporção do wrapper,
    // sem crescer além do que o container permite
    maintainAspectRatio: true,
    plugins: {
      legend: {
        position: "bottom" as const,
        labels: {
          color: legendColor,
          font: { size: 12, family: "'DM Sans', sans-serif" },
          padding: 16,
          boxWidth: 10,
          boxHeight: 10,
          usePointStyle: true,
          pointStyle: "circle",
        },
      },
      tooltip: {
        backgroundColor: tooltipBg,
        borderColor: tooltipBorder,
        borderWidth: 1,
        titleColor: titleColor,
        bodyColor: bodyColor,
        padding: 12,
        callbacks: {
          label: function (context: TooltipItem<"doughnut">) {
            let label = context.label || "";
            if (label) label += ": ";
            if (context.parsed !== null) {
              label += new Intl.NumberFormat("pt-BR", {
                style: "currency",
                currency: "BRL",
              }).format(context.parsed);
              const percentage =
                dataCategoryExpenses?.expenses[context.dataIndex]?.percentage;
              if (percentage) label += ` (${percentage.toFixed(1)}%)`;
            }
            return label;
          },
        },
      },
    },
  };

  if (!dataCategoryExpenses || dataCategoryExpenses.expenses.length === 0) {
    return (
      <p className="text-sm" style={{ color: "var(--text-muted)" }}>
        Nenhuma despesa registrada
      </p>
    );
  }

  const chartLabel =
    "Gráfico de despesas por categoria: " +
    dataCategoryExpenses.expenses
      .map(
        (e) =>
          `${e.categoryName} ${e.percentage.toFixed(1)}% (${e.amount.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })})`
      )
      .join(", ");

  return (
    <div
      role="img"
      aria-label={chartLabel}
      className="rounded-xl p-4 flex justify-center items-center"
      style={{
        background: "var(--bg-surface)",
        border: "1px solid var(--border-default)",
        // Altura fixa é OBRIGATÓRIA com Chart.js responsive.
        // Sem isso, o canvas usa a altura anterior como base e cresce
        // infinitamente a cada re-render ou evento de scroll.
        height: "320px",
        // Largura máxima centrada para o gráfico não ficar imenso em telas grandes
        maxWidth: "400px",
        margin: "0 auto",
        boxShadow: "var(--shadow-card)",
      }}
    >
      <Doughnut data={chartData} options={options} />
    </div>
  );
}
