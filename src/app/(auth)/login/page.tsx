"use client";

import Link from "next/link";
import { useState } from "react";
import { loginController } from "@/controllers/user/LoginController";
import { passwordResetController } from "@/controllers/user/PasswordResetController";
import { useRouter } from "next/navigation";
import { useUser } from "@/app/hooks/useUser";
import {
  FiMail,
  FiLock,
  FiAlertCircle,
  FiLoader,
  FiCheckCircle,
} from "react-icons/fi";

export default function Login() {
  const { setUser } = useUser();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showReset, setShowReset] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetSuccess, setResetSuccess] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const formData = new FormData(e.currentTarget);
      const password = formData.get("password") as string;
      const user = await loginController(email, password);
      setUser(user);
      if (typeof window !== "undefined") {
        localStorage.setItem("user-finan-flow", JSON.stringify(user));
      }
      router.push("/dashboard");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Erro ao entrar. Verifique suas credenciais."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setResetError(null);
    setResetSuccess(false);
    setResetLoading(true);
    try {
      await passwordResetController(email);
      setResetSuccess(true);
    } catch (err) {
      setResetError(
        err instanceof Error
          ? err.message
          : "Erro ao enviar o e-mail de recuperação. Tente novamente."
      );
    } finally {
      setResetLoading(false);
    }
  };

  const openReset = () => {
    setError(null);
    setResetError(null);
    setResetSuccess(false);
    setShowReset(true);
  };

  const closeReset = () => {
    setResetError(null);
    setResetSuccess(false);
    setShowReset(false);
  };

  return (
    <div
      className="min-h-screen flex items-center justify-center p-4"
      style={{ background: "var(--bg-base)" }}
    >
      {/* Glow de fundo */}
      <div
        className="fixed top-[-20%] left-1/2 -translate-x-1/2 w-[600px] h-[400px] rounded-full opacity-20 pointer-events-none"
        style={{ background: "var(--accent)", filter: "blur(80px)" }}
      />

      <div className="w-full max-w-sm animate-fade-in-scale">
        {/* Logo */}
        <div className="flex flex-col items-center mb-8">
          <div
            className="w-12 h-12 rounded-2xl flex items-center justify-center mb-4"
            style={{
              background: "var(--accent)",
              boxShadow: "0 0 32px var(--accent-glow)",
            }}
          >
            <span className="text-white font-bold text-base">FF</span>
          </div>
          <h1
            className="text-2xl font-semibold"
            style={{ color: "var(--text-primary)" }}
          >
            {showReset ? "Recuperar senha" : "Bem-vindo de volta"}
          </h1>
          <p className="text-sm mt-1" style={{ color: "var(--text-muted)" }}>
            {showReset
              ? "Enviaremos um link para você criar uma nova senha"
              : "Entre na sua conta para continuar"}
          </p>
        </div>

        {/* Card */}
        <div
          className="p-6 rounded-2xl"
          style={{
            background: "var(--bg-surface)",
            border: "1px solid var(--border-default)",
            boxShadow: "var(--shadow-elevated)",
          }}
        >
          {showReset ? (
            <form className="flex flex-col gap-4" onSubmit={handleResetSubmit}>
              {/* Email */}
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="reset-email"
                  className="text-[13px] font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Email
                </label>
                <div className="relative">
                  <FiMail
                    className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 pointer-events-none"
                    style={{ color: "var(--text-muted)" }}
                  />
                  <input
                    className="input"
                    style={{ paddingLeft: "2.25rem" }}
                    type="email"
                    id="reset-email"
                    aria-invalid={!!resetError}
                    aria-describedby={resetError ? "reset-error" : undefined}
                    name="reset-email"
                    autoComplete="email"
                    placeholder="seu@email.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
              </div>

              {/* Erro */}
              {resetError && (
                <div
                  id="reset-error"
                  role="alert"
                  className="flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm animate-fade-in"
                  style={{ background: "var(--red-dim)", color: "var(--red)" }}
                >
                  <FiAlertCircle className="h-4 w-4 shrink-0" />
                  {resetError}
                </div>
              )}

              {/* Sucesso */}
              {resetSuccess && (
                <div
                  role="status"
                  className="flex items-start gap-2 px-3 py-2.5 rounded-lg text-sm animate-fade-in"
                  style={{
                    background: "var(--green-dim, var(--accent-dim))",
                    color: "var(--green, var(--accent-light))",
                  }}
                >
                  <FiCheckCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  Se houver uma conta com este e-mail, você receberá um link
                  para redefinir sua senha. Verifique também a caixa de spam.
                </div>
              )}

              {/* Submit */}
              <button
                type="submit"
                disabled={resetLoading}
                className="button button-primary w-full mt-1"
              >
                {resetLoading ? (
                  <>
                    <FiLoader className="h-4 w-4 animate-spin" />
                    Enviando...
                  </>
                ) : (
                  "Enviar link de recuperação"
                )}
              </button>

              <button
                type="button"
                onClick={closeReset}
                className="text-sm font-medium transition-colors"
                style={{ color: "var(--accent-light)" }}
              >
                Voltar para o login
              </button>
            </form>
          ) : (
            <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
              {/* Email */}
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="email"
                  className="text-[13px] font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Email
                </label>
                <div className="relative">
                  <FiMail
                    className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 pointer-events-none"
                    style={{ color: "var(--text-muted)" }}
                  />
                  <input
                    className="input"
                    style={{ paddingLeft: "2.25rem" }}
                    type="email"
                    id="email"
                    aria-invalid={!!error}
                    aria-describedby={error ? "login-error" : undefined}
                    name="email"
                    autoComplete="email"
                    placeholder="seu@email.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
              </div>

              {/* Senha */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="password"
                    className="text-[13px] font-medium"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Senha
                  </label>
                  <button
                    type="button"
                    onClick={openReset}
                    className="text-[13px] font-medium transition-colors"
                    style={{ color: "var(--accent-light)" }}
                  >
                    Esqueci minha senha
                  </button>
                </div>
                <div className="relative">
                  <FiLock
                    className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 pointer-events-none"
                    style={{ color: "var(--text-muted)" }}
                  />
                  <input
                    className="input"
                    style={{ paddingLeft: "2.25rem" }}
                    type="password"
                    id="password"
                    aria-invalid={!!error}
                    aria-describedby={error ? "login-error" : undefined}
                    name="password"
                    autoComplete="current-password"
                    placeholder="••••••••"
                    required
                  />
                </div>
              </div>

              {/* Erro */}
              {error && (
                <div
                  id="login-error"
                  role="alert"
                  className="flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm animate-fade-in"
                  style={{ background: "var(--red-dim)", color: "var(--red)" }}
                >
                  <FiAlertCircle className="h-4 w-4 shrink-0" />
                  {error}
                </div>
              )}

              {/* Submit */}
              <button
                type="submit"
                disabled={loading}
                className="button button-primary w-full mt-1"
              >
                {loading ? (
                  <>
                    <FiLoader className="h-4 w-4 animate-spin" />
                    Entrando...
                  </>
                ) : (
                  "Entrar"
                )}
              </button>
            </form>
          )}
        </div>

        {/* Link cadastro */}
        <p
          className="text-center text-sm mt-5"
          style={{ color: "var(--text-muted)" }}
        >
          Não tem uma conta?{" "}
          <Link
            href="/register"
            className="font-medium transition-colors"
            style={{ color: "var(--accent-light)" }}
          >
            Cadastre-se
          </Link>
        </p>
      </div>
    </div>
  );
}
