"use client";

/**
 * A patient's record: their details, and every visit with the specimens it
 * produced.
 *
 * This is what "search by hospital number or name and link new samples to the
 * existing patient" exists to protect — one page per person, not one page per
 * registration event, so a result from March and a result from October read
 * as the same patient's history rather than two unrelated records.
 */

import Link from "next/link";
import { format } from "date-fns";
import { IconBan, IconFlask, IconPlus, IconUser } from "@tabler/icons-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatAge } from "@/src/lib/lab/reference-range";
import type { Patient } from "@/src/lib/db/schema";
import type { VisitWithSamples } from "@/src/lib/db/queries/patients";

export function PatientHistoryView({
  orgSlug,
  patient,
  visits,
}: {
  orgSlug: string;
  patient: Patient;
  visits: VisitWithSamples[];
}) {
  return (
    <div className="p-6 space-y-5 max-w-3xl mx-auto">
      <Card className="shadow-none">
        <CardContent className="py-4 flex items-start justify-between gap-4 flex-wrap">
          <div className="flex items-start gap-3">
            <span className="rounded-full bg-muted p-2.5 mt-0.5">
              <IconUser className="h-5 w-5 text-muted-foreground" />
            </span>
            <div>
              <h1 className="text-xl font-bold tracking-tight">{patient.fullName}</h1>
              <p className="text-sm text-muted-foreground">
                {patient.hospitalNumber ?? "No hospital number"} · {patient.sex.toLowerCase()} ·{" "}
                {formatAge(patient.dateOfBirth)}
                {patient.phone && ` · ${patient.phone}`}
              </p>
            </div>
          </div>
          <Button asChild size="sm" className="gap-1.5">
            <Link href={`/${orgSlug}/clinical/register`}>
              <IconPlus className="h-3.5 w-3.5" />
              New visit
            </Link>
          </Button>
        </CardContent>
      </Card>

      <div className="space-y-3">
        {visits.length === 0 ? (
          <Card className="shadow-none border-dashed">
            <CardContent className="py-8 text-center text-sm text-muted-foreground">
              No visits recorded yet.
            </CardContent>
          </Card>
        ) : (
          visits.map((visit) => (
            <Card key={visit.id} className="shadow-none">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm flex items-center justify-between gap-3 flex-wrap">
                  <span>{format(new Date(visit.visitDate), "PPp")}</span>
                  <span className="text-xs font-normal text-muted-foreground">
                    {[visit.referringClinician, visit.ward].filter(Boolean).join(" · ") ||
                      (visit.creatorName ? `Registered by ${visit.creatorName}` : "")}
                  </span>
                </CardTitle>
                {visit.clinicalNotes && (
                  <p className="text-xs text-muted-foreground">{visit.clinicalNotes}</p>
                )}
              </CardHeader>
              <CardContent>
                <div className="divide-y rounded-md border">
                  {visit.samples.map((sample) => (
                    <Link
                      key={sample.id}
                      href={`/${orgSlug}/clinical/samples/${sample.id}`}
                      className="flex items-center gap-3 px-3 py-2 hover:bg-muted/40 transition-colors"
                    >
                      <IconFlask className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="font-mono text-xs font-semibold">{sample.externalId}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {sample.sampleTypeName ?? "—"}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {sample.status === "REJECTED" ? (
                          <Badge variant="destructive" className="text-[10px] gap-1">
                            <IconBan className="h-2.5 w-2.5" />
                            Rejected
                          </Badge>
                        ) : (
                          <Badge
                            variant={sample.status === "COMPLETED" ? "default" : "secondary"}
                            className="text-[10px]"
                          >
                            {sample.status === "COMPLETED" ? "Complete" : sample.currentStage}
                          </Badge>
                        )}
                        {sample.abnormalCount > 0 && (
                          <Badge variant="outline" className="text-[10px] text-amber-700 border-amber-300">
                            {sample.abnormalCount} abnormal
                          </Badge>
                        )}
                      </div>
                    </Link>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
