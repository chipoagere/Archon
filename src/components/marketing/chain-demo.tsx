"use client";

import * as React from "react";

/**
 * The hero demonstration.
 *
 * This is the product's central claim made touchable: alter one record and
 * every entry after it stops matching. The hashes are computed in the browser
 * with the same construction the server uses — SHA-256 over the previous hash
 * concatenated with the entry — so what a visitor sees here is not a mock-up of
 * the behaviour, it is the behaviour.
 */

interface Entry {
  index: number;
  action: string;
  actor: string;
  time: string;
  detail: string;
}

const LEDGER: Entry[] = [
  { index: 412, action: "SAMPLE RECEIVED", actor: "T. Mubaiwa", time: "08:14", detail: "MAL-2026-0871" },
  { index: 413, action: "RESULT RECORDED", actor: "T. Mubaiwa", time: "11:02", detail: "Parasitaemia 2.4%" },
  { index: 414, action: "RESULT AMENDED", actor: "N. Chirwa", time: "11:47", detail: "Parasitaemia 0.9%" },
  { index: 415, action: "ENTRY FINALIZED", actor: "N. Chirwa", time: "12:20", detail: "Signed — approval" },
  { index: 416, action: "REPORT ISSUED", actor: "L. Banda", time: "14:05", detail: "To requesting clinician" },
];

/** Same construction as src/lib/audit/chain.ts. */
async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function buildChain(entries: Entry[], tamperedIndex: number | null): Promise<string[]> {
  const hashes: string[] = [];
  let previous = "GENESIS";

  for (const entry of entries) {
    const content =
      entry.index === tamperedIndex
        ? `${entry.index}|${entry.action}|${entry.actor}|${entry.time}|Parasitaemia 4.8%`
        : `${entry.index}|${entry.action}|${entry.actor}|${entry.time}|${entry.detail}`;

    const hash = await sha256Hex(`${previous}\n${content}`);
    hashes.push(hash);
    previous = hash;
  }

  return hashes;
}

export function ChainDemo() {
  const [original, setOriginal] = React.useState<string[]>([]);
  const [current, setCurrent] = React.useState<string[]>([]);
  const [tampered, setTampered] = React.useState(false);
  const [revealed, setRevealed] = React.useState(0);

  // Compute the untouched chain once.
  React.useEffect(() => {
    let active = true;
    buildChain(LEDGER, null).then((hashes) => {
      if (!active) return;
      setOriginal(hashes);
      setCurrent(hashes);
    });
    return () => {
      active = false;
    };
  }, []);

  // Stagger the break down the chain, the way it propagates in the data.
  React.useEffect(() => {
    if (!tampered) {
      setRevealed(0);
      return;
    }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setRevealed(LEDGER.length);
      return;
    }
    let n = 0;
    const timer = setInterval(() => {
      n += 1;
      setRevealed(n);
      if (n >= LEDGER.length) clearInterval(timer);
    }, 110);
    return () => clearInterval(timer);
  }, [tampered]);

  const tamper = async () => {
    const next = await buildChain(LEDGER, 414);
    setCurrent(next);
    setTampered(true);
  };

  const reset = () => {
    setCurrent(original);
    setTampered(false);
  };

  const brokenFrom = LEDGER.findIndex((e) => e.index === 414);

  return (
    <div className="chain">
      <div className="chain-head">
        <span className="chain-title">Audit trail — Malaria Reference Laboratory</span>
        <span className={`chain-state ${tampered ? "is-broken" : "is-ok"}`}>
          {tampered ? "CHAIN BROKEN" : "CHAIN VERIFIED"}
        </span>
      </div>

      <ol className="chain-list">
        {LEDGER.map((entry, i) => {
          const isTamperedRow = tampered && i === brokenFrom;
          const isDownstream = tampered && i > brokenFrom;
          const isVisible = !tampered || i < revealed;
          const broken = (isTamperedRow || isDownstream) && isVisible;

          return (
            <li key={entry.index} className={`chain-row ${broken ? "is-broken" : ""}`}>
              <span className="chain-idx">#{entry.index}</span>

              <span className="chain-body">
                <span className="chain-action">{entry.action}</span>
                <span className="chain-detail">
                  {isTamperedRow ? "Parasitaemia 4.8%" : entry.detail}
                  {isTamperedRow && <em className="chain-edited"> altered</em>}
                </span>
              </span>

              <span className="chain-meta">
                {entry.actor} · {entry.time}
              </span>

              <span className="chain-hash">{current[i]?.slice(0, 12) ?? "············"}</span>

              <span className={`chain-flag ${broken ? "is-broken" : "is-ok"}`}>
                {broken ? "MISMATCH" : "VERIFIED"}
              </span>
            </li>
          );
        })}
      </ol>

      <div className="chain-foot">
        {tampered ? (
          <>
            <p className="chain-caption">
              One value was changed. Its hash no longer matches, and neither does any entry after
              it &mdash; the break points straight at the record that moved. This is exactly what an
              assessor is shown.
            </p>
            <button type="button" className="mk-btn mk-btn-ghost" onClick={reset}>
              Restore the record
            </button>
          </>
        ) : (
          <>
            <p className="chain-caption">
              Each entry is hashed together with the one before it. Change any record &mdash; even
              directly in the database &mdash; and the chain stops matching from that point on.
            </p>
            <button
              type="button"
              className="mk-btn mk-btn-primary"
              onClick={tamper}
              disabled={original.length === 0}
            >
              Alter result #414
            </button>
          </>
        )}
      </div>
    </div>
  );
}
