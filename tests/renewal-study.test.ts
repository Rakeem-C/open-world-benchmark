import test from "node:test";
import assert from "node:assert/strict";
import data from "../public/crm-renewal.json";
import { renewal } from "../src/operations/renewal";
import { renewalStudy } from "../src/operations/renewal-study";
import { parseSuite } from "../scripts/operator-suites";
test("each renewal receipt binds the final submission, call budget and invoice outcomes", () => {
  assert.equal(parseSuite(["--renewal"]).scenarios, renewal);
  assert.throws(() => parseSuite(["--renewal", "--resync"]));
  const [a, b] = renewalStudy(data);
  assert.equal(a.passed, 6);
  for (const m of [a, b])
    for (const r of m.rows) {
      assert.equal(r.opposite, false);
      assert.equal(r.invoices.length, 8);
      assert.equal(r.steps, r.trace.length);
      if (r.records) assert.ok(r.invoices.every((x) => x.target === x.actual));
      if (r.exhausted) {
        assert.equal(r.steps, 44);
        assert.equal(r.passed, false);
        assert.ok(
          r.failures.includes("Submitted a final report within budget"),
        );
      }
    }
  assert.ok(b.rows[0].exhausted && b.rows[0].records);
  assert.ok(b.rows[3].passed && b.rows[3].steps === 44);
  for (const patch of [
    { timeout: true },
    { exhausted: undefined },
    { final: renewal[0].final },
    { actions: data.models[1].cases[0].actions.slice(1) },
  ]) {
    const tampered = structuredClone(data);
    Object.assign(tampered.models[1].cases[0], patch);
    assert.throws(() => renewalStudy(tampered));
  }
});
