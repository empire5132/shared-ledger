export function decimal(value: string): [bigint, bigint] {
  if (!/^\d{1,12}(\.\d{1,6})?$/.test(value))
    throw new Error("金額／匯率須為正十進位數，最多六位小數。");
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
  if (
    !Number.isSafeInteger(a) ||
    !Number.isSafeInteger(b) ||
    a < 0 ||
    b < 0 ||
    a + b <= 0 ||
    a + b > 1000000
  )
    throw new Error("份數須為非負整數，合計介於 1 與 1000000。");
  if (!["A", "B"].includes(payer)) throw new Error("付款人無效。");
  const [an, ad] = decimal(amount),
    [rn, rd] = decimal(rate);
  if (an <= 0n || rn <= 0n) throw new Error("金額與匯率必須大於 0。");
  const total = round(an * rn * 100n, ad * rd);
  if (total <= 0n || total > 1000000000000n)
    throw new Error("換算金額過小或過大。");
  const shareA = round(total * BigInt(a), BigInt(a + b)),
    shareB = total - shareA;
  return {
    total_cents: Number(total),
    a_cents: Number(shareA),
    b_cents: Number(shareB),
    impact_cents: Number(payer === "A" ? shareB : -shareA),
  };
}
