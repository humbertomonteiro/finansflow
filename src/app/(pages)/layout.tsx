import { Aside } from "../components/template/Aside";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col lg:flex-row" style={{ background: "var(--bg-base)" }}>
      <Aside />
      {/* 264px = sidebar de 240px + respiro de 24px (o mesmo px-6 da direita).
          Sem overflow-x-hidden aqui: ele criaria um contêiner rolável
          ancestral e desancoraria a barra inferior fixa no iOS; a
          contenção horizontal é feita com overflow-x: clip em html/body.
          min-h-dvh acompanha a barra de endereço dinâmica do Safari. */}
      <main
        className="flex-1 min-h-dvh pt-18 lg:pt-16 lg:pl-[264px] px-2 sm:px-6 pb-[calc(9.5rem+env(safe-area-inset-bottom))] lg:pb-6"
        style={{ background: "var(--bg-base)" }}
      >
        {children}
      </main>
    </div>
  );
}
