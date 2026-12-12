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

// Registre os componentes do Chart.js que você vai usar
ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend
);

interface LineChartProps {
  data: {
    labels: string[];
    revenues: number[];
    expenses: number[];
  };
}

const fmtBRL = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function LineChart({ data }: LineChartProps) {
  const { resolvedTheme } = useTheme();
  const isLight = resolvedTheme === "light";

  const textColor = isLight ? "#475569" : "#d1d5dc";
  const tickColor = isLight ? "#94a3b8" : "#9ca3af";
  const gridColor = isLight ? "#e2e8f0" : "#374151";

  const chartData = {
    labels: data.labels,
    datasets: [
      {
        label: "Receitas",
        data: data.revenues,
        borderColor: "rgb(34, 197, 94)",
        backgroundColor: "rgba(34, 197, 94, 0.5)",
      },
      {
        label: "Despesas",
        data: data.expenses,
        borderColor: "rgb(239, 68, 68)",
        backgroundColor: "rgba(239, 68, 68, 0.5)",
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
      title: {
        display: true,
        text: "Evolução Mensal (Receitas vs. Despesas)",
        color: textColor,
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
      ? `Gráfico de evolução mensal de receitas e despesas. Em ${data.labels[last]}: receitas de ${fmtBRL(data.revenues[last])} e despesas de ${fmtBRL(data.expenses[last])}.`
      : "Gráfico de evolução mensal de receitas e despesas, sem dados.";

  return (
    <div role="img" aria-label={chartLabel} className="h-full w-full">
      <Line options={options} data={chartData} />
    </div>
  );
}
