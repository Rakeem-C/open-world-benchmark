import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server.js";
import { POST } from "../src/app/api/preferences/route";

test("demo preference accepts original loopback host and rejects foreign or absent origins", async () => {
  const post = async (origin?: string) =>
    (
      await POST(
        new NextRequest("http://localhost:3217/api/preferences", {
          method: "POST",
          headers: { host: "127.0.0.1:3217", ...(origin ? { origin } : {}) },
          body: JSON.stringify({
            pairId: "demo-hero-1",
            leftId: "demo-output-1",
            rightId: "demo-output-2",
            choice: "Tie",
            dataKind: "demo",
          }),
        }),
      )
    ).status;
  assert.equal(await post("http://127.0.0.1:3217"), 200);
  assert.equal(await post("http://127.0.0.1:3218"), 403);
  assert.equal(await post("http://example.org"), 403);
  assert.equal(await post(), 403);
});
