import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { calculate } from "../src/server/calculation";

describe("exact rational allocation", () => {
  it("uses 1/3, not a rounded percentage", () => {
    assert.deepEqual(calculate("3000", "1", 1, 2, "A"), {
      total_cents: 300000,
      a_cents: 100000,
      b_cents: 200000,
      impact_cents: 200000,
    });
  });
  it("preserves the total when cents cannot divide evenly", () => {
    const x = calculate("100", "1", 1, 2, "B");
    assert.equal(x.a_cents, 3333);
    assert.equal(x.b_cents, 6667);
    assert.equal(x.a_cents + x.b_cents, x.total_cents);
    assert.equal(x.impact_cents, -3333);
  });
  it("converts foreign currency with decimal precision", () => {
    assert.equal(calculate("4000", "0.22", 1, 1, "A").total_cents, 88000);
    assert.equal(calculate("0.1", "0.1", 1, 0, "A").total_cents, 1);
  });
  it("supports repayment using the other person fully paying", () => {
    assert.equal(calculate("1000", "1", 0, 1, "A").impact_cents, 100000);
  });
  it("rejects invalid amounts and shares", () => {
    for (const [a, b] of [
      [0, 0],
      [-1, 2],
      [0.5, 1],
      [1000001, 0],
    ])
      assert.throws(() => calculate("10", "1", a, b, "A"));
    assert.throws(() => calculate("NaN", "1", 1, 1, "A"));
    assert.throws(() => calculate("0", "1", 1, 1, "A"));
  });
  it("conserves cents across many allocations", () => {
    for (let a = 0; a < 10; a++)
      for (let b = 1; b < 10; b++)
        for (const amount of ["0.01", "1.27", "9999.99"]) {
          const x = calculate(amount, "1", a, b, "A");
          assert.equal(x.a_cents + x.b_cents, x.total_cents);
        }
  });
});
