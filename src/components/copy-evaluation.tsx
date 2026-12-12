"use client";
import { useEffect, useState } from "react";
const outputs = [
  {
    id: "demo-output-1",
    text: "Your next customer is already calling. Be ready with an answer.",
    model: "Demo writer A",
  },
  {
    id: "demo-output-2",
    text: "Turn missed calls into booked conversations. Follow up while the opportunity is still warm.",
    model: "Demo writer B",
  },
];
export function CopyEvaluation() {
  const [reverse, setReverse] = useState<boolean | null>(null),
    [choice, setChoice] = useState<string | null>(null),
    [status, setStatus] = useState("");
  useEffect(
    () => setReverse(crypto.getRandomValues(new Uint8Array(1))[0] % 2 === 0),
    [],
  );
  if (reverse === null) return <p>Preparing anonymous pair…</p>;
  const pair = reverse ? [outputs[1], outputs[0]] : outputs;
  async function vote(value: string) {
    setStatus("Saving…");
    const response = await fetch("/api/preferences", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        pairId: "demo-hero-1",
        leftId: pair[0].id,
        rightId: pair[1].id,
        choice: value,
        dataKind: "demo",
      }),
    });
    if (response.ok) {
      setChoice(value);
      setStatus("Demo preference received. Excluded from real calibration.");
    } else setStatus("Could not save this preference. Please retry.");
  }
  return (
    <>
      <div className="eyebrow">BLINDED COPY EVALUATION / DEMO</div>
      <h1>Which would you publish?</h1>
      <section className="panel prose">
        <h2>Prompt</h2>
        <p>
          Write a short homepage hero for a service that helps local businesses
          respond to missed leads and book conversations. Keep it clear and
          specific.
        </p>
      </section>
      <div className="cards">
        {pair.map((o, i) => (
          <section className="card" key={o.id}>
            <span className="badge">OUTPUT {i === 0 ? "A" : "B"}</span>
            <h2>{o.text}</h2>
            {choice && <p>{o.model}</p>}
          </section>
        ))}
      </div>
      <div className="vote-buttons">
        {[
          "A much better",
          "A slightly better",
          "Tie",
          "B slightly better",
          "B much better",
        ].map((value) => (
          <button
            disabled={!!choice || status === "Saving…"}
            key={value}
            onClick={() => vote(value)}
          >
            {value}
          </button>
        ))}
      </div>
      <p aria-live="polite">{status}</p>
      {choice && (
        <p>
          Your choice: {choice}. Model identities were hidden until your vote.
        </p>
      )}
    </>
  );
}
