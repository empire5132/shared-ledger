import { ValidationError } from "../shared/errors";
import { limits, decimalPattern } from "../shared/limits";
import { validateShares } from "../shared/shares";
export function decimal(value: string): [bigint, bigint] {
  if (!new RegExp(decimalPattern).test(value))
    throw new ValidationError("金額／匯率須為正十進位數，最多六位小數。");
  const [whole, fraction = ""] = value.split(".");
  return [BigInt(whole + fraction), 10n ** BigInt(fraction.length)];
}
function round(n: bigint, d: bigint) {
  return (n + d / 2n) / d;
}
export function calculate(
  amount: string,
  rate: string,
  a: number,
  b: number,
  payer: string,
) {
  validateShares(a, b);
  if (!["A", "B"].includes(payer)) throw new ValidationError("付款人無效。");
  const [an, ad] = decimal(amount),
    [rn, rd] = decimal(rate);
  if (an <= 0n || rn <= 0n) throw new ValidationError("金額與匯率必須大於 0。");
  const total = round(an * rn * 100n, ad * rd);
  if (total <= 0n || total > BigInt(limits.cents))
    throw new ValidationError("換算金額過小或過大。");
  const shareA = round(total * BigInt(a), BigInt(a + b)),
    shareB = total - shareA;
  return {
    total_cents: Number(total),
    a_cents: Number(shareA),
    b_cents: Number(shareB),
    impact_cents: Number(payer === "A" ? shareB : -shareA),
  };
}
