"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  FiCreditCard,
  FiHome,
  FiList,
  FiPlus,
  FiTarget,
  FiSun,
  FiMoon,
} from "react-icons/fi";
import { IoSettingsOutline } from "react-icons/io5";
import { GoGraph } from "react-icons/go";
import { useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";
import { FormAddTransaction } from "../shared/FormAddTransaction";
import { NotificationPanel } from "../shared/NotificationPanel";
import { GlobalSearch } from "../shared/GlobalSearch";
import { TransactionDetails } from "../shared/TransactionDetails";
import { useUser } from "@/app/hooks/useUser";

const navItems = [
  { href: "/dashboard", icon: FiHome, label: "Dashboard" },
  { href: "/transactions", icon: FiList, label: "Transações" },
  { href: "/credit-cards", icon: FiCreditCard, label: "Cartões" },
  { href: "/performance", icon: GoGraph, label: "Performance" },
  { href: "/goals", icon: FiTarget, label: "Metas" },
  { href: "/settings", icon: IoSettingsOutline, label: "Configurações" },
];

// Mobile nav omits settings (aparece no header como avatar do usuário)
const mobileNavItems = navItems.filter((item) => item.href !== "/settings");

export const Aside = () => {
  const [showForm, setShowForm] = useState(false);
  // Tema só é conhecido no cliente (next-themes): renderizar ícone/
  // rótulo dependentes de tema antes da montagem gera divergência de
  // hidratação (React #418). Até montar, espaço reservado neutro.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // FAB mobile (N1): esconde ao rolar para baixo, reaparece ao rolar
  // para cima. Com prefers-reduced-motion, some/aparece sem animação.
  const [fabVisible, setFabVisible] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);
  const lastScrollY = useRef(0);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(media.matches);
    const onMedia = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    media.addEventListener("change", onMedia);
    lastScrollY.current = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      const delta = y - lastScrollY.current;
      if (Math.abs(delta) < 6) return;
      setFabVisible(delta < 0 || y < 120);
      lastScrollY.current = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      media.removeEventListener("change", onMedia);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);
  const pathname = usePathname();
  const { theme, setTheme } = useTheme();
  const { user, overdueTransactions, nearbyTransactions, ccInvoiceAlerts } =
    useUser();

  const toggleTheme = () => setTheme(theme === "dark" ? "light" : "dark");
  const isDark = mounted && theme === "dark";

  const { BellButton, Panel: NotifPanel } = NotificationPanel();
  const {
    SearchButton,
    SearchIconButton,
    Overlay: SearchOverlay,
    selectedTransaction,
    clearSelected,
  } = GlobalSearch();

  const overdueCount = overdueTransactions?.length ?? 0;
  const nearbyCount = nearbyTransactions?.length ?? 0;
  const ccAlertCount = ccInvoiceAlerts?.length ?? 0;

  const getBadge = (href: string): number => {
    if (href === "/dashboard" || href === "/transactions")
      return overdueCount + nearbyCount + ccAlertCount;
    // Alertas de fatura (vencida/vencendo) pertencem a Cartões.
    if (href === "/credit-cards") return ccAlertCount;
    return 0;
  };

  return (
    <>
      {/* ── Desktop Sidebar ─────────────────────────── */}
      <aside
        className="hidden lg:flex flex-col justify-between fixed top-0 left-0 h-screen w-[240px] z-20"
        style={{
          background: "var(--bg-surface)",
          borderRight: "1px solid var(--border-subtle)",
          boxShadow: "4px 0 24px rgba(0,0,0,0.3)",
        }}
      >
        <div>
          {/* Logo */}
          <div className="flex items-center px-4 py-5">
            <Link href="/dashboard" className="flex items-center gap-2.5 group">
              <div
                className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                style={{
                  background: "var(--accent)",
                  boxShadow: "0 0 12px var(--accent-glow)",
                }}
              >
                <span className="text-white font-bold text-[13px]">FF</span>
              </div>
              <span
                className="font-semibold text-base tracking-tight"
                style={{ color: "var(--text-primary)" }}
              >
                FinansFlow
              </span>
            </Link>
          </div>

          {/* Nav */}
          <nav className="px-3 mt-4">
            <p
              className="text-[13px] font-semibold uppercase tracking-widest px-3 mb-2"
              style={{ color: "var(--text-disabled)" }}
            >
              Menu
            </p>
            <ul className="space-y-4">
              {navItems.map(({ href, icon: Icon, label }) => {
                const active = pathname === href;
                const badge = getBadge(href);
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      aria-current={active ? "page" : undefined}
                      className="flex items-center gap-3 px-3 py-3 min-h-[44px] rounded-lg text-[15px] font-medium transition-all duration-150 group"
                      style={{
                        background: active
                          ? "var(--accent-dim)"
                          : "transparent",
                        color: active
                          ? "var(--accent-light)"
                          : "var(--text-secondary)",
                        border: active
                          ? "1px solid var(--border-accent)"
                          : "1px solid transparent",
                      }}
                    >
                      <Icon
                        className="h-4 w-4 shrink-0 transition-transform group-hover:scale-110"
                        style={{
                          color: active
                            ? "var(--accent-light)"
                            : "var(--text-muted)",
                        }}
                      />
                      <span className="flex-1">{label}</span>
                      {badge > 0 && (
                        <span
                          className="text-xs font-bold px-1.5 py-0.5 rounded-full min-w-[18px] text-center"
                          style={{
                            background:
                              overdueCount > 0
                                ? "var(--red-dim)"
                                : "var(--yellow-dim)",
                            color:
                              overdueCount > 0 ? "var(--red)" : "var(--yellow)",
                          }}
                        >
                          {badge > 9 ? "9+" : badge}
                        </span>
                      )}
                      {badge > 0 && (
                        <span className="sr-only">
                          {badge} {badge === 1 ? "alerta" : "alertas"}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>

            <div className="mt-4">
              <button
                onClick={() => setShowForm(true)}
                className="button button-primary w-full"
                style={{ borderRadius: "var(--radius-sm)" }}
              >
                <FiPlus className="h-4 w-4" />
                Nova Transação
              </button>
            </div>
          </nav>
        </div>

        <div
          className="px-4 py-4 flex items-center justify-between"
          style={{ borderTop: "1px solid var(--border-subtle)" }}
        >
          <p
            className="text-[13px]"
            style={{ color: "var(--text-disabled)" }}
          >
            {mounted ? `© ${new Date().getFullYear()} FinansFlow` : "FinansFlow"}
          </p>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? "Ativar modo claro" : "Ativar modo escuro"}
            aria-pressed={isDark}
            className="w-10 h-10 rounded-lg flex items-center justify-center transition-all cursor-pointer"
            style={{
              background: "var(--bg-elevated)",
              color: "var(--text-muted)",
              border: "1px solid var(--border-subtle)",
            }}
            title={isDark ? "Modo claro" : "Modo escuro"}
          >
            {mounted ? (
              isDark ? (
                <FiSun className="h-3.5 w-3.5" />
              ) : (
                <FiMoon className="h-3.5 w-3.5" />
              )
            ) : (
              <span className="h-3.5 w-3.5" aria-hidden />
            )}
          </button>
        </div>
      </aside>

      {/* ── Desktop Header ───────────────────────────── */}
      <header
        className="hidden lg:flex fixed top-0 left-[240px] right-0 h-14 items-center justify-between px-6 z-20"
        style={{
          background: "var(--bg-surface)",
          borderBottom: "1px solid var(--border-subtle)",
          backdropFilter: "blur(12px)",
        }}
      >
        <div className="w-72">{SearchButton}</div>

        <div className="flex items-center gap-3">
          {BellButton}
          {user && (
            <div
              className="flex items-center gap-2 pl-1 pr-1.5 py-[0.75px] rounded-xl cursor-default"
              style={{
                background: "var(--bg-overlay)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              <div
                className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold shrink-0"
                style={{
                  background: "var(--accent-dim)",
                  color: "var(--accent-light)",
                  border: "1px solid var(--border-accent)",
                }}
              >
                {user.name?.[0]?.toUpperCase()}
                {user.name?.[1]?.toUpperCase()}
              </div>
              <div className="min-w-0">
                <p
                  className="text-[13px] font-medium truncate"
                  style={{ color: "var(--text-primary)" }}
                >
                  {user.name}
                </p>
                <p
                  className="text-[13px] truncate"
                  style={{ color: "var(--text-muted)" }}
                >
                  {user.email}
                </p>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* ── Mobile Header ───────────────────────────── */}
      <header
        className="lg:hidden fixed top-0 left-0 right-0 h-14 flex items-center justify-between px-4 z-20"
        style={{
          background: "var(--bg-surface)",
          borderBottom: "1px solid var(--border-subtle)",
          backdropFilter: "blur(12px)",
        }}
      >
        <Link href="/dashboard" className="flex items-center gap-2">
          <div
            className="w-6 h-6 rounded-md flex items-center justify-center"
            style={{ background: "var(--accent)" }}
          >
            <span className="text-white font-bold text-[13px]">FF</span>
          </div>
          <span
            className="font-semibold text-base"
            style={{ color: "var(--text-primary)" }}
          >
            FinansFlow
          </span>
        </Link>

        <div className="flex items-center gap-1">
          {SearchIconButton}
          {BellButton}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? "Ativar modo claro" : "Ativar modo escuro"}
            aria-pressed={isDark}
            className="w-10 h-10 rounded-full flex items-center justify-center transition-all cursor-pointer ml-0.5"
            style={{ color: "var(--text-muted)" }}
            title={isDark ? "Modo claro" : "Modo escuro"}
          >
            {mounted ? (
              isDark ? (
                <FiSun className="h-4 w-4" />
              ) : (
                <FiMoon className="h-4 w-4" />
              )
            ) : (
              <span className="h-4 w-4" aria-hidden />
            )}
          </button>
          {user && (
            <Link
              href="/settings"
              aria-label="Configurações"
              aria-current={pathname === "/settings" ? "page" : undefined}
              className="flex items-center gap-1.5 shrink-0 ml-2.5 rounded-full pl-1 pr-2 py-1"
            >
              <span
                aria-hidden
                className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold"
                style={{
                  background: "var(--accent-dim)",
                  color: "var(--accent-light)",
                  border: "1px solid var(--border-accent)",
                }}
              >
                {user.name?.[0]?.toUpperCase()}
                {user.name?.[1]?.toUpperCase()}
              </span>
              <span
                className="text-[13px] font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                Config.
              </span>
            </Link>
          )}
        </div>
      </header>

      {/* ── Mobile Bottom Nav (N1) ─────────────────────
          Barra só com os 5 destinos; a ação primária é o FAB
          flutuante abaixo, fora da disputa com os destinos. */}
      <nav
        aria-label="Navegação principal"
        className="lg:hidden fixed bottom-0 left-0 right-0 flex items-stretch z-20"
        style={{
          // Separação visual da barra: um degrau de elevação acima do
          // fundo da página, borda superior visível e sombra para cima
          background: "var(--bg-elevated)",
          borderTop: "1px solid var(--border-default)",
          boxShadow: "0 -8px 24px rgba(0, 0, 0, 0.28)",
          height: "calc(4rem + env(safe-area-inset-bottom))",
          paddingBottom: "env(safe-area-inset-bottom)",
        }}
      >
        {mobileNavItems.map(({ href, icon: Icon, label }) => {
          const active = pathname === href;
          const badge = getBadge(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className="flex-1 relative flex flex-col items-center justify-center gap-1 py-2 transition-colors"
              style={{
                color: active ? "var(--accent-light)" : "var(--text-muted)",
              }}
            >
              {active && (
                <span
                  aria-hidden
                  className="absolute top-0 h-0.5 w-8 rounded-full"
                  style={{ background: "var(--accent-light)" }}
                />
              )}
              <span className="relative">
                <Icon className="h-5 w-5" />
                {badge > 0 && (
                  <span
                    className="absolute -top-1.5 -right-2 min-w-[14px] h-3.5 rounded-full flex items-center justify-center text-xs font-bold text-white px-0.5"
                    style={{
                      background:
                        overdueCount > 0 ? "var(--red)" : "var(--yellow)",
                      color:
                        overdueCount > 0 ? "var(--on-red)" : "#1c1403",
                    }}
                  >
                    {badge > 9 ? "9+" : badge}
                  </span>
                )}
              </span>
              <span
                className={`text-[13px] leading-none ${
                  active ? "font-bold" : "font-medium"
                }`}
              >
                {label}
              </span>
              {badge > 0 && (
                <span className="sr-only">
                  {badge} {badge === 1 ? "alerta" : "alertas"}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* FAB mobile: ação primária flutuante acima da barra.
          Esconde ao rolar para baixo; foco de teclado o traz de volta. */}
      <button
        type="button"
        onClick={() => setShowForm(true)}
        onFocus={() => setFabVisible(true)}
        aria-label="Nova Transação"
        aria-hidden={!fabVisible}
        tabIndex={fabVisible ? 0 : -1}
        className="lg:hidden fixed right-4 z-30 w-14 h-14 rounded-full flex items-center justify-center cursor-pointer"
        style={{
          bottom: "calc(5rem + env(safe-area-inset-bottom))",
          background: "var(--accent)",
          boxShadow: "var(--shadow-accent), 0 8px 24px rgba(0,0,0,0.35)",
          opacity: fabVisible ? 1 : 0,
          transform: fabVisible ? "translateY(0)" : "translateY(12px)",
          pointerEvents: fabVisible ? "auto" : "none",
          transition: reducedMotion
            ? "none"
            : "opacity 0.2s ease-out, transform 0.2s ease-out",
        }}
      >
        <FiPlus className="h-6 w-6 text-white" aria-hidden />
      </button>

      {/* Portais */}
      {NotifPanel}
      {SearchOverlay}

      {/* Modal de detalhes ao clicar num resultado da busca */}
      {selectedTransaction && (
        <TransactionDetails
          transaction={selectedTransaction}
          isOpen={!!selectedTransaction}
          onClose={clearSelected}
        />
      )}

      {showForm && <FormAddTransaction onClose={() => setShowForm(false)} />}
    </>
  );
};
