/**
 * Cores de gráfico a partir dos tokens CSS (--chart-* em globals.css).
 *
 * Chart.js e SVG não resolvem var(--...) em atributos, então os
 * componentes leem os valores computados do tema atual. Os fallbacks
 * espelham os tokens do tema escuro para o primeiro render (SSR /
 * antes da montagem), quando ainda não há documento para consultar.
 */
export interface ChartTokens {
  grid: string;
  tick: string;
  text: string;
  tooltipBg: string;
  tooltipBorder: string;
  barMuted: string;
  accent: string;
  accentLight: string;
  green: string;
  red: string;
  surface: string;
  categorical: string[];
}

const FALLBACK: ChartTokens = {
  grid: "#2e343e",
  tick: "#98a2b3",
  text: "#aeb6c2",
  tooltipBg: "#24282f",
  tooltipBorder: "rgba(255,255,255,0.12)",
  barMuted: "#3a414d",
  accent: "#047857",
  accentLight: "#34d399",
  green: "#84cc16",
  red: "#fb8181",
  surface: "#1b1e23",
  categorical: [
    "#34d399",
    "#38bdf8",
    "#fbbf24",
    "#fb7185",
    "#a78bfa",
    "#2dd4bf",
    "#fb923c",
    "#a3e635",
  ],
};

export function getChartTokens(): ChartTokens {
  if (typeof document === "undefined") return FALLBACK;
  const styles = getComputedStyle(document.documentElement);
  const read = (name: string, fallback: string) =>
    styles.getPropertyValue(name).trim() || fallback;
  return {
    grid: read("--chart-grid", FALLBACK.grid),
    tick: read("--chart-tick", FALLBACK.tick),
    text: read("--chart-text", FALLBACK.text),
    tooltipBg: read("--chart-tooltip-bg", FALLBACK.tooltipBg),
    tooltipBorder: read("--border-default", FALLBACK.tooltipBorder),
    barMuted: read("--chart-bar-muted", FALLBACK.barMuted),
    accent: read("--accent", FALLBACK.accent),
    accentLight: read("--accent-light", FALLBACK.accentLight),
    green: read("--green", FALLBACK.green),
    red: read("--red", FALLBACK.red),
    surface: read("--bg-surface", FALLBACK.surface),
    categorical: FALLBACK.categorical.map((fallback, i) =>
      read(`--chart-${i + 1}`, fallback)
    ),
  };
}

/** Aplica transparência a uma cor #rrggbb (para áreas de linha). */
export function withAlpha(hex: string, alpha: number): string {
  const match = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return hex;
  const value = parseInt(match[1], 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
