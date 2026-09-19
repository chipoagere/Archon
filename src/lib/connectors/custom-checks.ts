/**
 * Turning an approved custom check into something `probeSystem` can run.
 *
 * A `connectorCustomCheck` row is a declarative proposal — a path, a method,
 * which of the three built-in evaluators applies. This module is the one place
 * that turns the declaration into an executable `CatalogueCheck`, using the
 * same evaluator functions the hand-written catalogue entries use. Nothing
 * here executes anything the row itself contributed beyond configuration: the
 * pass/fail logic is always Archon's own code.
 */

import {
  presenceCheck,
  reachabilityCheck,
  transportCheck,
  type CatalogueCheck,
  type Capability,
} from "./catalogue";

type CustomCheckRow = {
  key: string;
  title: string;
  capability: string;
  description: string;
  path: string;
  method: string;
  query: Record<string, string> | null;
  evaluatorKind: string;
  presentText: string | null;
  emptyText: string | null;
  absentText: string | null;
};

export function toCatalogueCheck(row: CustomCheckRow): CatalogueCheck {
  return {
    key: row.key,
    title: row.title,
    capability: row.capability as Capability,
    description: row.description,
    path: row.path,
    method: row.method === "POST" ? "POST" : "GET",
    query: row.query ?? undefined,
    evaluate: (res, ctx) => {
      switch (row.evaluatorKind) {
        case "reachability":
          return reachabilityCheck(res);
        case "transport":
          return transportCheck(res, ctx);
        case "presence":
        default:
          return presenceCheck(res, {
            present: (n) => (row.presentText ?? `The endpoint returned ${n} record(s).`).replace("{n}", String(n)),
            empty: row.emptyText ?? "The endpoint answered but returned nothing.",
            absent: row.absentText ?? "This capability could not be confirmed on this system.",
          });
      }
    },
  };
}
