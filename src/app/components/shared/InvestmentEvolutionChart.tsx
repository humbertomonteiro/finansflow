"use client";

import React from "react";
import { Line } from "react-chartjs-2";
import { useTheme } from "next-themes";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  type TooltipItem,
} from "chart.js";

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend
);

interface InvestmentEvolutionChartProps {
  data: {
    labels: string[];
    principal: number[];
    projectedValue: number[];
  };
}

const fmtBRL = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function InvestmentEvolutionChart({ data }: InvestmentEvolutionChartProps) {
  const { resolvedTheme } = useTheme();
  const isLight = resolvedTheme === "light";

  const textColor = isLight ? "#475569" : "#d1d5dc";
  const tickColor = isLight ? "#94a3b8" : "#9ca3af";
  const gridColor = isLight ? "#e2e8f0" : "#374151";

  const chartData = {
    labels: data.labels,
    datasets: [
      {
        label: "Total investido",
        data: data.principal,
        borderColor: "rgb(148, 163, 184)",
        backgroundColor: "rgba(148, 163, 184, 0.5)",
      },
      {
        label: "Valor estimado",
        data: data.projectedValue,
        borderColor: "rgb(34, 197, 94)",
        backgroundColor: "rgba(34, 197, 94, 0.5)",
      },
    ],
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        position: "top" as const,
        labels: {
          color: textColor,
        },
      },
      tooltip: {
        callbacks: {
          label: function (context: TooltipItem<"line">) {
            let label = context.dataset.label || "";
            if (label) {
              label += ": ";
            }
            if (context.parsed.y !== null) {
              label += new Intl.NumberFormat("pt-BR", {
                style: "currency",
                currency: "BRL",
              }).format(context.parsed.y);
            }
            return label;
          },
        },
      },
    },
    scales: {
      x: {
        ticks: { color: tickColor },
        grid: { color: gridColor },
      },
      y: {
        ticks: {
          color: tickColor,
          callback: (value: string | number) => `R$ ${Number(value).toLocaleString("pt-BR")}`,
        },
        grid: { color: gridColor },
      },
    },
  };

  const last = data.labels.length - 1;
  const chartLabel =
    last >= 0
      ? `Gráfico de evolução dos investimentos. Em ${data.labels[last]}: valor investido de ${fmtBRL(data.principal[last])} e valor projetado de ${fmtBRL(data.projectedValue[last])}.`
      : "Gráfico de evolução dos investimentos, sem dados.";

  return (
    <div role="img" aria-label={chartLabel} className="h-full w-full">
      <Line options={options} data={chartData} />
    </div>
  );
}
