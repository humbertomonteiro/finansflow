"use client";

import React, { useEffect, useState } from "react";
import { Line } from "react-chartjs-2";
import { useTheme } from "next-themes";
import { getChartTokens, withAlpha } from "@/utils/chartTheme";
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

  // Cores vindas dos tokens --chart-*; relê os tokens computados
  // sempre que o tema troca (a classe do tema já foi aplicada).
  const [tokens, setTokens] = useState(() => getChartTokens());
  useEffect(() => {
    setTokens(getChartTokens());
  }, [resolvedTheme]);
  const textColor = tokens.text;
  const tickColor = tokens.tick;
  const gridColor = tokens.grid;

  const chartData = {
    labels: data.labels,
    datasets: [
      {
        label: "Total investido",
        data: data.principal,
        borderColor: tokens.tick,
        backgroundColor: withAlpha(tokens.tick, 0.5),
      },
      {
        label: "Valor estimado",
        data: data.projectedValue,
        borderColor: tokens.green,
        backgroundColor: withAlpha(tokens.green, 0.5),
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
