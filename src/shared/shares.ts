import { ValidationError } from "./errors";
import { limits } from "./limits";
export function isValidShares(a: number, b: number) {
  return Number.isSafeInteger(a) && Number.isSafeInteger(b) &&
    a >= 0 && b >= 0 && a + b > 0 && a + b <= limits.shares;
}
export function validateShares(a: number, b: number) {
  if (!isValidShares(a, b)) throw new ValidationError(`份數須為非負整數，合計介於 1 與 ${limits.shares}。`);
}
