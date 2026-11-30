import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { parseRates } from "../src/server/exchange-rates";
const fixture = () => JSON.parse(readFileSync("tests/fixtures/cbc-rates.json", "utf8"));
describe("CBC reference rates", () => {
  it("reads column metadata, selects newest date and converts both quote directions", () => {
    const result = parseRates(fixture(), ["USD", "JPY", "GBP", "TWD", "XYZ"]);
    assert.deepEqual(result.quotes, [
      {code:"USD",rate:"32",date:"2026-01-02"},
      {code:"JPY",rate:"0.2",date:"2026-01-02"},
      {code:"GBP",rate:"40",date:"2026-01-02"},
    ]);
    assert.deepEqual(result.skipped, ["XYZ"]);
  });
  it("rounds cross rates to six decimals and skips missing or zero observations", () => {
    const data = fixture();
    data.data.dataSets[0][2] = "150";
    assert.equal(parseRates(data,["JPY"]).quotes[0].rate,"0.213333");
    for (const value of ["-", "0", "NaN"]) {
      data.data.dataSets[0][2] = value;
      assert.deepEqual(parseRates(data,["JPY"]).skipped,["JPY"]);
    }
  });
  it("rejects malformed payloads instead of using invalid dates or base rates", () => {
    assert.throws(() => parseRates({}, ["USD"]));
    const data = fixture();
    data.data.dataSets = [["20260230", "32", "160", "1.25"]];
    assert.throws(() => parseRates(data, ["USD"]));
    data.data.dataSets = [["20260102", "0", "160", "1.25"]];
    assert.throws(() => parseRates(data, ["USD"]));
  });
});
