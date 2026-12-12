/**
 * Gera um identificador único e imprevisível (UUID v4).
 *
 * Antes usava `Math.random()` + timestamp (auditoria S5): IDs previsíveis
 * agravam qualquer falha de controle de acesso. `crypto.randomUUID()` é
 * a fonte primária; o fallback manual com `crypto.getRandomValues`
 * cobre contextos onde `randomUUID` não existe (ex.: contextos não
 * seguros antigos), mantendo a mesma imprevisibilidade.
 */
export function generateUID(): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === "function") {
    return cryptoObj.randomUUID();
  }
  if (cryptoObj && typeof cryptoObj.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    cryptoObj.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40; // versão 4
    bytes[8] = (bytes[8] & 0x3f) | 0x80; // variante RFC 4122
    const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0"));
    return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex
      .slice(6, 8)
      .join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10).join("")}`;
  }
  throw new Error("crypto indisponível para gerar identificador seguro");
}
