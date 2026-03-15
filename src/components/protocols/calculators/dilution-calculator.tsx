"use client";

import * as React from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export function DilutionCalculator() {
  const [c1, setC1] = React.useState<string>("");
  const [v1, setV1] = React.useState<string>("");
  const [c2, setC2] = React.useState<string>("");
  const [v2, setV2] = React.useState<string>("");
  const [solving, setSolving] = React.useState<"c1" | "v1" | "c2" | "v2">("v2");

  const calculate = () => {
    const vals = {
      c1: parseFloat(c1),
      v1: parseFloat(v1),
      c2: parseFloat(c2),
      v2: parseFloat(v2),
    };

    switch (solving) {
      case "c1":
        if (vals.c2 && vals.v2 && vals.v1) return (vals.c2 * vals.v2) / vals.v1;
        break;
      case "v1":
        if (vals.c1 && vals.c2 && vals.v2) return (vals.c2 * vals.v2) / vals.c1;
        break;
      case "c2":
        if (vals.c1 && vals.v1 && vals.v2) return (vals.c1 * vals.v1) / vals.v2;
        break;
      case "v2":
        if (vals.c1 && vals.v1 && vals.c2) return (vals.c1 * vals.v1) / vals.c2;
        break;
    }
    return null;
  };

  const result = calculate();

  return (
    <Card className="shadow-none border-muted/60">
      <CardHeader>
        <CardTitle className="text-sm">Dilution Calculator</CardTitle>
        <CardDescription className="text-xs">
          C1V1 = C2V2 &mdash; Solve for any variable
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex gap-2 flex-wrap">
          {(["c1", "v1", "c2", "v2"] as const).map((v) => (
            <button
              key={v}
              onClick={() => setSolving(v)}
              className={`px-2 py-1 text-xs rounded ${
                solving === v
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:bg-muted/80"
              }`}
            >
              Solve {v.toUpperCase()}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1">
            <Label className="text-xs">C1 (Initial Conc.)</Label>
            <Input
              type="number"
              value={solving === "c1" ? (result?.toFixed(4) ?? "") : c1}
              onChange={(e) => setC1(e.target.value)}
              disabled={solving === "c1"}
              placeholder="0"
              className="h-8"
            />
          </div>
          <div className="grid gap-1">
            <Label className="text-xs">V1 (Initial Vol.)</Label>
            <Input
              type="number"
              value={solving === "v1" ? (result?.toFixed(4) ?? "") : v1}
              onChange={(e) => setV1(e.target.value)}
              disabled={solving === "v1"}
              placeholder="0"
              className="h-8"
            />
          </div>
          <div className="grid gap-1">
            <Label className="text-xs">C2 (Final Conc.)</Label>
            <Input
              type="number"
              value={solving === "c2" ? (result?.toFixed(4) ?? "") : c2}
              onChange={(e) => setC2(e.target.value)}
              disabled={solving === "c2"}
              placeholder="0"
              className="h-8"
            />
          </div>
          <div className="grid gap-1">
            <Label className="text-xs">V2 (Final Vol.)</Label>
            <Input
              type="number"
              value={solving === "v2" ? (result?.toFixed(4) ?? "") : v2}
              onChange={(e) => setV2(e.target.value)}
              disabled={solving === "v2"}
              placeholder="0"
              className="h-8"
            />
          </div>
        </div>

        {result !== null && (
          <p className="text-sm font-medium text-center">
            {solving.toUpperCase()} = {result.toFixed(4)}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
