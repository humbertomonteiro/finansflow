import { useCallback, useState } from "react";
import {
  formatMoneyInput,
  maskMoneyInput,
  parseMoneyInput,
} from "@/utils/money";

/**
 * useAmountInput — campo de valor monetário com máscara decimal.
 *
 * O usuário digita só números e a casa decimal entra sozinha:
 * 1 → "0,01", 12345 → "123,45", 150050 → "1.500,50". Não precisa
 * digitar vírgula nem ponto. `parseAmount()` devolve reais a partir
 * dos centavos digitados, sem erro de float.
 */
export function useAmountInput(initialValue: number = 0) {
  const [raw, setRaw] = useState<string>(
    initialValue > 0 ? formatMoneyInput(initialValue) : ""
  );

  const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setRaw(maskMoneyInput(e.target.value));
  }, []);

  const parseAmount = useCallback((): number => parseMoneyInput(raw), [raw]);

  const isValid = useCallback((): boolean => {
    const v = parseAmount();
    return !isNaN(v) && v > 0;
  }, [parseAmount]);

  // Estável (useCallback): efeitos podem depender de `reset` sem
  // reexecutar a cada render — essencial para não apagar a digitação.
  const reset = useCallback((newValue: number) => {
    setRaw(newValue > 0 ? formatMoneyInput(newValue) : "");
  }, []);

  return { raw, handleChange, parseAmount, isValid, reset };
}
