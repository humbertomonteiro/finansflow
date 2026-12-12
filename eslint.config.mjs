import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    ignores: [".next/**", "node_modules/**", "coverage/**"],
  },
  // Dívida pré-existente conhecida (auditoria 12/2026): restam 13 warnings
  // de react-hooks/exhaustive-deps em UserContext, TransactionList e
  // TransactionDetails. A regra continua ativa como warning; a correção
  // correta exige estabilizar as funções de fetch com useCallback na
  // refatoração do contexto (Etapa 2), sem risco de loops de efeito.
];

export default eslintConfig;
