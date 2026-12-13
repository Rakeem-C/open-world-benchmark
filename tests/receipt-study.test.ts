import assert from "node:assert/strict";
import test from "node:test";
import data from "../public/crm-receipts.json";
import { receiptStudy } from "../src/operations/receipt-study";
test("shipment scores reproduce each first attempt, distinguish formatting and fail on swapped provider outcomes", () => {
  const models = receiptStudy(data);
  assert.deepEqual(
    models.map((m) => m.passed),
    [6, 5],
  );
  for (const m of models)
    for (const r of m.rows) {
      assert.equal(r.records, true);
      assert.equal(r.stages.actions, true);
      assert.equal(r.opposite, false);
      assert.ok(r.shipments.every((s) => s.match));
      assert.equal(r.formatOnly, m === models[1] && r.id === "ACK-04");
    }
  const edited = structuredClone(data);
  edited.models[1].cases[3].final!.summary = models[1].rows[3].expected;
  assert.throws(() => receiptStudy(edited), /mismatch/);
  const missing = structuredClone(data);
  missing.models[0].cases[0].actions.pop();
  assert.throws(() => receiptStudy(missing));
});
