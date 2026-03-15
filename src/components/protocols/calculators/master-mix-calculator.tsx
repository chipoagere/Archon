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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface Reagent {
  name: string;
  volumePerReaction: string;
}

export function MasterMixCalculator() {
  const [reactions, setReactions] = React.useState("10");
  const [extraPercent, setExtraPercent] = React.useState("10");
  const [reagents, setReagents] = React.useState<Reagent[]>([
    { name: "Water", volumePerReaction: "10" },
    { name: "Buffer (10x)", volumePerReaction: "2.5" },
    { name: "dNTPs", volumePerReaction: "0.5" },
    { name: "Forward Primer", volumePerReaction: "1" },
    { name: "Reverse Primer", volumePerReaction: "1" },
    { name: "Taq Polymerase", volumePerReaction: "0.2" },
    { name: "Template DNA", volumePerReaction: "2" },
  ]);

  const numReactions = parseFloat(reactions) || 0;
  const extra = 1 + (parseFloat(extraPercent) || 0) / 100;
  const effectiveReactions = numReactions * extra;

  const updateReagent = (index: number, field: keyof Reagent, value: string) => {
    setReagents(
      reagents.map((r, i) => (i === index ? { ...r, [field]: value } : r)),
    );
  };

  const addReagent = () => {
    setReagents([...reagents, { name: "New Reagent", volumePerReaction: "0" }]);
  };

  const removeReagent = (index: number) => {
    setReagents(reagents.filter((_, i) => i !== index));
  };

  const totalPerReaction = reagents.reduce(
    (sum, r) => sum + (parseFloat(r.volumePerReaction) || 0),
    0,
  );

  return (
    <Card className="shadow-none border-muted/60">
      <CardHeader>
        <CardTitle className="text-sm">Master Mix Calculator</CardTitle>
        <CardDescription className="text-xs">
          Calculate reagent volumes for N reactions
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1">
            <Label className="text-xs">Number of Reactions</Label>
            <Input
              type="number"
              value={reactions}
              onChange={(e) => setReactions(e.target.value)}
              className="h-8"
            />
          </div>
          <div className="grid gap-1">
            <Label className="text-xs">Extra %</Label>
            <Input
              type="number"
              value={extraPercent}
              onChange={(e) => setExtraPercent(e.target.value)}
              className="h-8"
            />
          </div>
        </div>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="text-xs">Reagent</TableHead>
              <TableHead className="text-xs w-20">Per Rxn (uL)</TableHead>
              <TableHead className="text-xs w-24">Total (uL)</TableHead>
              <TableHead className="w-8" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {reagents.map((reagent, i) => {
              const perRxn = parseFloat(reagent.volumePerReaction) || 0;
              const total = perRxn * effectiveReactions;
              return (
                <TableRow key={i}>
                  <TableCell className="py-1">
                    <Input
                      value={reagent.name}
                      onChange={(e) => updateReagent(i, "name", e.target.value)}
                      className="h-7 text-xs"
                    />
                  </TableCell>
                  <TableCell className="py-1">
                    <Input
                      type="number"
                      value={reagent.volumePerReaction}
                      onChange={(e) =>
                        updateReagent(i, "volumePerReaction", e.target.value)
                      }
                      className="h-7 text-xs"
                    />
                  </TableCell>
                  <TableCell className="py-1 text-xs font-mono font-medium">
                    {total.toFixed(1)}
                  </TableCell>
                  <TableCell className="py-1">
                    <button
                      onClick={() => removeReagent(i)}
                      className="text-destructive text-xs hover:underline"
                    >
                      x
                    </button>
                  </TableCell>
                </TableRow>
              );
            })}
            <TableRow>
              <TableCell className="py-1 font-medium text-xs">Total</TableCell>
              <TableCell className="py-1 font-mono text-xs font-medium">
                {totalPerReaction.toFixed(1)}
              </TableCell>
              <TableCell className="py-1 font-mono text-xs font-medium">
                {(totalPerReaction * effectiveReactions).toFixed(1)}
              </TableCell>
              <TableCell />
            </TableRow>
          </TableBody>
        </Table>

        <button
          onClick={addReagent}
          className="text-xs text-primary hover:underline"
        >
          + Add Reagent
        </button>

        <p className="text-[10px] text-muted-foreground">
          Effective reactions: {effectiveReactions.toFixed(1)} (with{" "}
          {extraPercent}% extra)
        </p>
      </CardContent>
    </Card>
  );
}
