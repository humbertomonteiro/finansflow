import { ReactNode } from "react";

interface CardProps {
  value: string | number;
  title: string;
  icon: ReactNode;
  /** Fundo do chip do ícone: valor CSS (token --chip-*). */
  color: string;
  highligth?: boolean;
  onClick?: () => void; // torna o card clicável (detalhes no modal)
}

/**
 * Card de métrica minimalista: só rótulo + número grande.
 * Explicações e decomposições vivem no modal de detalhes do card
 * (passada minimalista — nada de microtexto sob o número).
 */
const Card = ({ value, title, icon, color, highligth, onClick }: CardProps) => {
  const isClickable = !!onClick;

  return (
    <div
      onClick={onClick}
      role={isClickable ? "button" : undefined}
      aria-label={isClickable ? `Ver detalhes de ${title}` : undefined}
      tabIndex={isClickable ? 0 : undefined}
      onKeyDown={
        isClickable
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick?.();
              }
            }
          : undefined
      }
      className="relative flex flex-col justify-between gap-4 rounded-xl p-5 w-full overflow-hidden transition-all duration-200 group"
      style={{
        background: highligth ? "var(--accent-gradient)" : "var(--bg-surface)",
        border: highligth
          ? "1px solid var(--border-accent)"
          : "1px solid var(--border-default)",
        boxShadow: highligth
          ? "var(--shadow-accent), var(--shadow-card)"
          : "var(--shadow-card)",
        cursor: isClickable ? "pointer" : "default",
      }}
    >
      {/* Glow decorativo no highlight */}
      {highligth && (
        <div
          className="absolute -top-8 -right-8 w-24 h-24 rounded-full opacity-20 pointer-events-none"
          style={{ background: "var(--accent)", filter: "blur(24px)" }}
        />
      )}

      {/* Hover overlay — só aparece quando clicável */}
      {isClickable && (
        <div
          className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none rounded-xl"
          style={{ background: "rgba(255,255,255,0.03)" }}
        />
      )}

      {/* Rótulo + ícone */}
      <div className="flex items-center justify-between gap-2">
        <p
          className="type-label"
          style={{
            color: highligth ? "var(--accent-light)" : "var(--text-muted)",
          }}
        >
          {title}
        </p>
        <div
          className="w-9 h-9 rounded-md flex items-center justify-center shrink-0"
          style={{ background: color, opacity: 0.9 }}
          aria-hidden
        >
          {icon}
        </div>
      </div>

      {/* Número */}
      <p
        className={`money leading-none font-semibold ${
          highligth ? "text-[28px] md:text-[32px]" : "text-xl md:text-2xl"
        }`}
      >
        {value}
      </p>
    </div>
  );
};

export default Card;
