// Tests for the parts of SubTrack that do not need a browser.
// Run from the project folder with:  bun tests/run-tests.mjs

// assert is built in. The "strict" version compares with ===, so the number
// 999 and the text "999" are not treated as equal.
import assert from "node:assert/strict";
import { parsePriceToCents, centsToInputValue } from "../js/money.js";

// ---------- Test helper ----------

let passed = 0;
let failed = 0;

// Runs one test. A failed assertion throws an error, which is caught here so
// that the remaining tests still run.
function test(name, run) {
  try {
    run();
    passed++;
  } catch (error) {
    failed++;
    console.log(`FAIL: ${name}`);
    console.log(error.message);
  }
}

// ---------- money.js ----------

test("parses prices with a dot or a comma", () => {
  assert.equal(parsePriceToCents("9.99"), 999);
  assert.equal(parsePriceToCents("9,99"), 999);
});

test("fills in missing decimals", () => {
  assert.equal(parsePriceToCents("10"), 1000);
  assert.equal(parsePriceToCents("9.5"), 950);
  assert.equal(parsePriceToCents("0.5"), 50);
});

test("does not lose a cent to floating-point math", () => {
  // 19.99 * 100 would give 1998.9999999999998.
  assert.equal(parsePriceToCents("19.99"), 1999);
});

test("accepts zero, surrounding spaces and the largest price", () => {
  assert.equal(parsePriceToCents("0"), 0);
  assert.equal(parsePriceToCents("  12.30  "), 1230);
  assert.equal(parsePriceToCents("999999.99"), 99999999);
});

test("rejects text that is not a valid price", () => {
  const invalid = ["", "abc", "€5", "-5", ".5", "9.", "9.999", "1,299.99", "1000000"];
  for (const text of invalid) {
    // The third argument names the input that failed.
    assert.equal(parsePriceToCents(text), null, `"${text}" should be rejected`);
  }
});

test("turns cents back into input text", () => {
  assert.equal(centsToInputValue(1299), "12.99");
  assert.equal(centsToInputValue(1000), "10.00");
  assert.equal(centsToInputValue(50), "0.50");
  assert.equal(centsToInputValue(5), "0.05");
  assert.equal(centsToInputValue(0), "0.00");
});

// ---------- Summary ----------

console.log(`${passed} passed, ${failed} failed`);
// A non-zero exit code tells other tools that something failed.
process.exitCode = failed === 0 ? 0 : 1;
