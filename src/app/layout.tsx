import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { UserProvider } from "./contexts/UserContext";
import { ToastProvider } from "./contexts/ToastContext";
import { Providers } from "./providers/ThemeProvider";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Finans Flow - Orçamento Pessoal",
  description: "Gerencie suas finanças com o Finans Flow",
};

// viewport-fit=cover: sem ele, env(safe-area-inset-*) vale 0 no
// iPhone e a barra inferior fixa não alinha com o fundo físico
// da tela (home indicator / barra de endereço dinâmica).
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <Providers>
          <ToastProvider>
            <UserProvider>{children}</UserProvider>
          </ToastProvider>
        </Providers>
      </body>
    </html>
  );
}
