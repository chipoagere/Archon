"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { IconPlus, IconSearch, IconUser } from "@tabler/icons-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatAge } from "@/src/lib/lab/reference-range";
import { searchPatientsAction } from "@/src/lib/actions/patients";
import type { PatientListRow } from "@/src/lib/db/queries/patients";

export function PatientListView({
  orgSlug,
  initialPatients,
}: {
  orgSlug: string;
  initialPatients: PatientListRow[];
}) {
  const router = useRouter();
  const [query, setQuery] = React.useState("");
  const [patients, setPatients] = React.useState(initialPatients);
  const [searching, setSearching] = React.useState(false);

  const search = async (q: string) => {
    setSearching(true);
    const result = await searchPatientsAction(orgSlug, q);
    setSearching(false);
    if ("success" in result && result.success) {
      setPatients(
        result.patients.map((p) => ({ ...p, visitCount: 0, sampleCount: 0, lastVisitAt: null })),
      );
    }
  };

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Patients</h1>
          <p className="text-sm text-muted-foreground">The laboratory&apos;s patient register.</p>
        </div>
        <Button asChild className="gap-2">
          <Link href={`/${orgSlug}/clinical/register`}>
            <IconPlus className="h-4 w-4" />
            Register patient
          </Link>
        </Button>
      </div>

      <div className="relative max-w-sm">
        <IconSearch className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            search(e.target.value);
          }}
          placeholder="Hospital number, name or phone"
          className="pl-8"
        />
      </div>

      <Card className="shadow-none">
        <CardContent className="p-0">
          {patients.length === 0 ? (
            <div className="py-16 text-center space-y-2">
              <IconUser className="h-7 w-7 mx-auto text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                {searching ? "Searching…" : "No patients found."}
              </p>
            </div>
          ) : (
            <div className="divide-y">
              {patients.map((p) => (
                <button
                  key={p.id}
                  onClick={() => router.push(`/${orgSlug}/clinical/patients/${p.id}`)}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/40 transition-colors"
                >
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium">{p.fullName}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {p.hospitalNumber ?? "No hospital number"} · {p.sex.toLowerCase()} ·{" "}
                      {formatAge(p.dateOfBirth)}
                    </p>
                  </div>
                  {p.visitCount > 0 && (
                    <div className="text-right shrink-0">
                      <p className="text-xs text-muted-foreground">
                        {p.visitCount} visit{p.visitCount === 1 ? "" : "s"} · {p.sampleCount} sample
                        {p.sampleCount === 1 ? "" : "s"}
                      </p>
                      {p.lastVisitAt && (
                        <p className="text-[11px] text-muted-foreground">
                          Last {format(new Date(p.lastVisitAt), "d MMM yyyy")}
                        </p>
                      )}
                    </div>
                  )}
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
