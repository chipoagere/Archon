"use client";

/**
 * Patient registration and specimen intake, in one pass.
 *
 * The sequence is the one the specification describes at the desk: find or
 * enter the patient, record the visit, tick the specimens being taken, and
 * get back one lab ID per specimen with a link straight to each worksheet.
 *
 * The patient details are entered once however many specimens result. That is
 * the whole point of the visit: what changes per specimen is only the test
 * entry form, and that form is assembled from the sample type.
 */

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { format } from "date-fns";
import {
  IconSearch,
  IconUserPlus,
  IconCheck,
  IconArrowRight,
  IconChevronRight,
  IconFlask,
  IconAlertTriangle,
  IconUser,
} from "@tabler/icons-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/src/lib/utils";
import { formatAge } from "@/src/lib/lab/reference-range";
import { validateFieldValues } from "@/src/lib/lab/field-types";
import { registerVisitAction, searchPatientsAction } from "@/src/lib/actions/patients";
import { DynamicFieldForm, type DynamicFieldDefinition } from "./dynamic-field-form";
import type { LabFieldDefinition, LabSampleType, LabTest, LabTestGroup, Patient, PatientSex } from "@/src/lib/db/schema";

export type RegisterSampleTypeOption = {
  sampleType: LabSampleType;
  groups: LabTestGroup[];
  tests: LabTest[];
  fields: LabFieldDefinition[];
};

type SelectedSample = {
  sampleTypeId: string;
  collectedAt: string;
  requestedTestIds: string[];
  requestedPanelIds: string[];
  fields: Record<string, unknown>;
};

function toDefinitions(fields: LabFieldDefinition[]): DynamicFieldDefinition[] {
  return fields.map((f) => ({
    id: f.id,
    label: f.label,
    fieldType: f.fieldType,
    config: f.config ?? {},
    required: f.required,
  }));
}

export function RegisterVisitView({
  orgSlug,
  sampleTypes,
  patientFields,
  visitFields,
  labIdExample,
  hasTemplate,
  isAdmin,
}: {
  orgSlug: string;
  sampleTypes: RegisterSampleTypeOption[];
  patientFields: LabFieldDefinition[];
  visitFields: LabFieldDefinition[];
  /** What the next ID will look like, so the desk knows before saving. */
  labIdExample: string | null;
  hasTemplate: boolean;
  isAdmin: boolean;
}) {
  const router = useRouter();

  const [mode, setMode] = React.useState<"search" | "new">("search");
  const [query, setQuery] = React.useState("");
  const [searching, setSearching] = React.useState(false);
  const [matches, setMatches] = React.useState<Patient[] | null>(null);
  const [chosen, setChosen] = React.useState<Patient | null>(null);

  const [newPatient, setNewPatient] = React.useState({
    hospitalNumber: "",
    fullName: "",
    sex: "UNKNOWN" as PatientSex,
    dateOfBirth: "",
    phone: "",
    address: "",
  });
  const [patientValues, setPatientValues] = React.useState<Record<string, unknown>>({});

  const [visit, setVisit] = React.useState({
    referringClinician: "",
    ward: "",
    clinicalNotes: "",
  });
  const [visitValues, setVisitValues] = React.useState<Record<string, unknown>>({});

  const [selected, setSelected] = React.useState<SelectedSample[]>([]);
  const [showErrors, setShowErrors] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [registered, setRegistered] = React.useState<
    { sampleId: string; labId: string; sampleTypeName: string }[] | null
  >(null);

  const search = async () => {
    setSearching(true);
    const result = await searchPatientsAction(orgSlug, query);
    setSearching(false);
    if ("error" in result && result.error) {
      toast.error(result.error);
      return;
    }
    setMatches(result.patients ?? []);
  };

  const toggleSampleType = (sampleTypeId: string) => {
    setSelected((prev) => {
      const existing = prev.find((s) => s.sampleTypeId === sampleTypeId);
      if (existing) return prev.filter((s) => s.sampleTypeId !== sampleTypeId);
      return [
        ...prev,
        {
          sampleTypeId,
          collectedAt: format(new Date(), "yyyy-MM-dd'T'HH:mm"),
          requestedTestIds: [],
          requestedPanelIds: [],
          fields: {},
        },
      ];
    });
  };

  const patchSample = (sampleTypeId: string, patch: Partial<SelectedSample>) =>
    setSelected((prev) =>
      prev.map((s) => (s.sampleTypeId === sampleTypeId ? { ...s, ...patch } : s)),
    );

  const patientReady = mode === "search" ? !!chosen : newPatient.fullName.trim().length > 0;

  const problems = React.useMemo(() => {
    const list: string[] = [];
    if (!hasTemplate) {
      list.push("No lab ID format has been set up. Registration cannot allocate sample numbers.");
    }
    if (!patientReady) list.push("Choose an existing patient or enter a new one.");
    if (selected.length === 0) list.push("Select at least one sample type.");

    if (mode === "new") {
      list.push(...validateFieldValues(toDefinitions(patientFields), patientValues));
    }
    list.push(...validateFieldValues(toDefinitions(visitFields), visitValues));

    for (const sample of selected) {
      const option = sampleTypes.find((t) => t.sampleType.id === sample.sampleTypeId);
      if (!option) continue;
      const errors = validateFieldValues(toDefinitions(option.fields), sample.fields);
      list.push(...errors.map((e) => `${option.sampleType.name}: ${e}`));
    }
    return list;
  }, [
    hasTemplate,
    patientReady,
    selected,
    mode,
    patientFields,
    patientValues,
    visitFields,
    visitValues,
    sampleTypes,
  ]);

  const submit = async () => {
    setShowErrors(true);
    if (problems.length) {
      toast.error(problems[0]);
      return;
    }

    setSubmitting(true);
    const result = await registerVisitAction({
      orgSlug,
      patientId: mode === "search" ? chosen?.id ?? null : null,
      patient:
        mode === "new"
          ? {
              orgSlug,
              hospitalNumber: newPatient.hospitalNumber || null,
              fullName: newPatient.fullName,
              sex: newPatient.sex,
              dateOfBirth: newPatient.dateOfBirth || null,
              phone: newPatient.phone || null,
              address: newPatient.address || null,
              fields: patientValues,
            }
          : null,
      visit: {
        referringClinician: visit.referringClinician || null,
        ward: visit.ward || null,
        clinicalNotes: visit.clinicalNotes || null,
        fields: visitValues,
      },
      samples: selected.map((s) => ({
        sampleTypeId: s.sampleTypeId,
        collectedAt: s.collectedAt || null,
        requestedTestIds: s.requestedTestIds,
        requestedPanelIds: s.requestedPanelIds,
        fields: s.fields,
      })),
    });
    setSubmitting(false);

    if (!("success" in result) || !result.success) {
      toast.error(("error" in result && result.error) || "Registration failed");
      return;
    }

    setRegistered(result.samples);
    toast.success(
      `${result.samples.length} specimen${result.samples.length === 1 ? "" : "s"} registered.`,
    );
    router.refresh();
  };

  if (!hasTemplate) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <Card className="shadow-none border-dashed">
          <CardContent className="py-10 text-center space-y-3">
            <IconAlertTriangle className="h-7 w-7 mx-auto text-amber-600" />
            <p className="text-sm font-medium">No lab ID format yet</p>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              Every registered specimen needs a lab number, and the format is this
              laboratory&apos;s to choose. {isAdmin
                ? "Set it up before registering the first patient."
                : "An administrator sets it up under Settings → Laboratory."}
            </p>
            {isAdmin && (
              <Button asChild size="sm">
                <Link href={`/${orgSlug}/settings/lab`}>Set up lab IDs</Link>
              </Button>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  if (sampleTypes.length === 0) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <Card className="shadow-none border-dashed">
          <CardContent className="py-10 text-center space-y-3">
            <IconFlask className="h-7 w-7 mx-auto text-muted-foreground" />
            <p className="text-sm font-medium">No sample types configured</p>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              A specimen has to be of some kind, and the kinds are this laboratory&apos;s to
              define — along with the tests each one carries.{" "}
              {isAdmin ? "" : "An administrator does this under Settings → Laboratory."}
            </p>
            {isAdmin && (
              <Button asChild size="sm">
                <Link href={`/${orgSlug}/settings/lab`}>Configure sample types</Link>
              </Button>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  // ── Done: the lab IDs, and a link into each worksheet ──────────────────────
  if (registered) {
    return (
      <div className="p-6 max-w-3xl mx-auto space-y-6">
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-emerald-100 p-1.5">
            <IconCheck className="h-4 w-4 text-emerald-700" />
          </span>
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Registered</h1>
            <p className="text-sm text-muted-foreground">
              {registered.length} specimen{registered.length === 1 ? "" : "s"} from one visit.
              Open a record to enter its results.
            </p>
          </div>
        </div>

        <div className="space-y-2">
          {registered.map((row) => (
            <Link
              key={row.sampleId}
              href={`/${orgSlug}/clinical/samples/${row.sampleId}`}
              className="flex items-center gap-3 rounded-lg border px-4 py-3 hover:bg-muted/50 transition-colors"
            >
              <IconFlask className="h-4 w-4 text-muted-foreground shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="font-mono text-sm font-semibold">{row.labId}</p>
                <p className="text-xs text-muted-foreground">{row.sampleTypeName} worksheet</p>
              </div>
              <IconArrowRight className="h-4 w-4 text-muted-foreground shrink-0" />
            </Link>
          ))}
        </div>

        <div className="flex gap-2">
          <Button
            onClick={() => {
              setRegistered(null);
              setChosen(null);
              setMatches(null);
              setQuery("");
              setMode("search");
              setNewPatient({
                hospitalNumber: "",
                fullName: "",
                sex: "UNKNOWN",
                dateOfBirth: "",
                phone: "",
                address: "",
              });
              setPatientValues({});
              setVisit({ referringClinician: "", ward: "", clinicalNotes: "" });
              setVisitValues({});
              setSelected([]);
              setShowErrors(false);
            }}
          >
            Register another patient
          </Button>
          <Button variant="outline" asChild>
            <Link href={`/${orgSlug}/clinical`}>Go to the worklist</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">Register a patient</h1>
        <p className="text-sm text-muted-foreground">
          One registration, however many specimens. Each specimen gets its own lab ID and its own
          worksheet.
        </p>
      </div>

      {/* 1 — the patient */}
      <Card className="shadow-none">
        <CardHeader>
          <CardTitle className="text-sm flex items-center gap-2">
            <StepNumber n={1} />
            Patient
          </CardTitle>
          <CardDescription className="text-xs">
            Search first. A patient entered twice is a patient whose two results cannot be
            compared.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex gap-1.5">
            <Button
              size="sm"
              variant={mode === "search" ? "default" : "outline"}
              className="gap-1.5"
              onClick={() => setMode("search")}
            >
              <IconSearch className="h-3.5 w-3.5" />
              Find existing
            </Button>
            <Button
              size="sm"
              variant={mode === "new" ? "default" : "outline"}
              className="gap-1.5"
              onClick={() => {
                setMode("new");
                setChosen(null);
              }}
            >
              <IconUserPlus className="h-3.5 w-3.5" />
              New patient
            </Button>
          </div>

          {mode === "search" ? (
            <div className="space-y-3">
              <div className="flex gap-2">
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      search();
                    }
                  }}
                  placeholder="Hospital number, name or phone"
                />
                <Button variant="outline" onClick={search} disabled={searching}>
                  {searching ? "Searching…" : "Search"}
                </Button>
              </div>

              {chosen ? (
                <div className="flex items-start gap-3 rounded-lg border border-primary/40 bg-primary/5 px-4 py-3">
                  <IconUser className="h-4 w-4 mt-0.5 text-primary shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium">{chosen.fullName}</p>
                    <p className="text-xs text-muted-foreground">
                      {chosen.hospitalNumber ? `${chosen.hospitalNumber} · ` : ""}
                      {chosen.sex.toLowerCase()} · {formatAge(chosen.dateOfBirth)}
                    </p>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => setChosen(null)}>
                    Change
                  </Button>
                </div>
              ) : matches === null ? (
                <p className="text-xs text-muted-foreground">
                  Search to list patients, or leave the box empty to see the most recent.
                </p>
              ) : matches.length === 0 ? (
                <div className="rounded-md border border-dashed px-4 py-4 text-center space-y-2">
                  <p className="text-xs text-muted-foreground">
                    Nobody matched &ldquo;{query}&rdquo;.
                  </p>
                  <Button size="sm" variant="outline" onClick={() => setMode("new")}>
                    Register them as new
                  </Button>
                </div>
              ) : (
                <div className="divide-y rounded-md border max-h-64 overflow-y-auto">
                  {matches.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setChosen(p)}
                      className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-muted/60"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{p.fullName}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {p.hospitalNumber ? `${p.hospitalNumber} · ` : "No hospital number · "}
                          {p.sex.toLowerCase()} · {formatAge(p.dateOfBirth)}
                        </p>
                      </div>
                      <IconChevronRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="grid gap-2">
                  <Label htmlFor="fullName" className="text-xs">
                    Full name<span className="text-destructive ml-1">*</span>
                  </Label>
                  <Input
                    id="fullName"
                    value={newPatient.fullName}
                    onChange={(e) => setNewPatient({ ...newPatient, fullName: e.target.value })}
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="hospitalNumber" className="text-xs">Hospital number</Label>
                  <Input
                    id="hospitalNumber"
                    value={newPatient.hospitalNumber}
                    onChange={(e) =>
                      setNewPatient({ ...newPatient, hospitalNumber: e.target.value })
                    }
                    className="font-mono"
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="sex" className="text-xs">Sex</Label>
                  <Select
                    value={newPatient.sex}
                    onValueChange={(v) => setNewPatient({ ...newPatient, sex: v as PatientSex })}
                  >
                    <SelectTrigger id="sex">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="MALE">Male</SelectItem>
                      <SelectItem value="FEMALE">Female</SelectItem>
                      <SelectItem value="UNKNOWN">Unknown</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] text-muted-foreground">
                    Used to pick the right reference range.
                  </p>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="dob" className="text-xs">Date of birth</Label>
                  <Input
                    id="dob"
                    type="date"
                    max={format(new Date(), "yyyy-MM-dd")}
                    value={newPatient.dateOfBirth}
                    onChange={(e) =>
                      setNewPatient({ ...newPatient, dateOfBirth: e.target.value })
                    }
                  />
                  <p className="text-[11px] text-muted-foreground">
                    {newPatient.dateOfBirth
                      ? formatAge(newPatient.dateOfBirth)
                      : "Without it, age-stratified ranges cannot be applied."}
                  </p>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="phone" className="text-xs">Phone</Label>
                  <Input
                    id="phone"
                    value={newPatient.phone}
                    onChange={(e) => setNewPatient({ ...newPatient, phone: e.target.value })}
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="address" className="text-xs">Address</Label>
                  <Input
                    id="address"
                    value={newPatient.address}
                    onChange={(e) => setNewPatient({ ...newPatient, address: e.target.value })}
                  />
                </div>
              </div>

              <DynamicFieldForm
                fields={toDefinitions(patientFields)}
                values={patientValues}
                onChange={setPatientValues}
                showErrors={showErrors}
              />
            </div>
          )}
        </CardContent>
      </Card>

      {/* 2 — the visit */}
      <Card className="shadow-none">
        <CardHeader>
          <CardTitle className="text-sm flex items-center gap-2">
            <StepNumber n={2} />
            Visit
          </CardTitle>
          <CardDescription className="text-xs">
            Recorded once, shared by every specimen taken at this attendance.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="clinician" className="text-xs">Referring clinician</Label>
              <Input
                id="clinician"
                value={visit.referringClinician}
                onChange={(e) => setVisit({ ...visit, referringClinician: e.target.value })}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="ward" className="text-xs">Ward or clinic</Label>
              <Input
                id="ward"
                value={visit.ward}
                onChange={(e) => setVisit({ ...visit, ward: e.target.value })}
              />
            </div>
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor="notes" className="text-xs">Clinical notes</Label>
              <Textarea
                id="notes"
                rows={2}
                value={visit.clinicalNotes}
                onChange={(e) => setVisit({ ...visit, clinicalNotes: e.target.value })}
                placeholder="Presenting complaint, provisional diagnosis"
              />
            </div>
          </div>

          <DynamicFieldForm
            fields={toDefinitions(visitFields)}
            values={visitValues}
            onChange={setVisitValues}
            showErrors={showErrors}
          />
        </CardContent>
      </Card>

      {/* 3 — the specimens */}
      <Card className="shadow-none">
        <CardHeader>
          <CardTitle className="text-sm flex items-center gap-2">
            <StepNumber n={3} />
            Specimens
          </CardTitle>
          <CardDescription className="text-xs">
            Each one you tick becomes its own record with its own lab ID and its own worksheet.
            {labIdExample && (
              <>
                {" "}The next will be <span className="font-mono">{labIdExample}</span>.
              </>
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {sampleTypes.map((option) => {
            const sample = selected.find((s) => s.sampleTypeId === option.sampleType.id);
            const on = !!sample;
            const panels = option.groups.filter((g) => g.isPanel && g.active);
            const selectable = option.tests.filter((t) => t.active && !t.isRoutine && !t.parentTestId);
            const routineCount = option.tests.filter((t) => t.active && t.isRoutine && !t.parentTestId).length;

            return (
              <div
                key={option.sampleType.id}
                className={cn(
                  "rounded-lg border transition-colors",
                  on ? "border-primary/50 bg-primary/5" : "hover:bg-muted/40",
                )}
              >
                <button
                  type="button"
                  onClick={() => toggleSampleType(option.sampleType.id)}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left"
                >
                  <Checkbox checked={on} className="pointer-events-none" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium">{option.sampleType.name}</span>
                      <Badge variant="secondary" className="font-mono text-[10px]">
                        {option.sampleType.abbreviation}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {routineCount} routine test{routineCount === 1 ? "" : "s"}
                      {selectable.length ? `, ${selectable.length} on request` : ""}
                      {option.sampleType.description ? ` · ${option.sampleType.description}` : ""}
                    </p>
                  </div>
                </button>

                {on && sample && (
                  <div className="border-t px-4 py-3 space-y-4">
                    <div className="grid gap-2 max-w-xs">
                      <Label className="text-xs">Collected at</Label>
                      <Input
                        type="datetime-local"
                        max={format(new Date(), "yyyy-MM-dd'T'HH:mm")}
                        value={sample.collectedAt}
                        onChange={(e) =>
                          patchSample(option.sampleType.id, { collectedAt: e.target.value })
                        }
                      />
                      <p className="text-[11px] text-muted-foreground">
                        Age-stratified ranges are applied as at collection, not as at reporting.
                      </p>
                    </div>

                    {panels.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide">
                          Panels
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {panels.map((panel) => {
                            const chosenPanel = sample.requestedPanelIds.includes(panel.id);
                            const count = option.tests.filter((t) => t.groupId === panel.id).length;
                            return (
                              <button
                                key={panel.id}
                                type="button"
                                onClick={() =>
                                  patchSample(option.sampleType.id, {
                                    requestedPanelIds: chosenPanel
                                      ? sample.requestedPanelIds.filter((id) => id !== panel.id)
                                      : [...sample.requestedPanelIds, panel.id],
                                  })
                                }
                                className={cn(
                                  "text-xs rounded-full border px-2.5 py-1 transition-colors",
                                  chosenPanel
                                    ? "bg-primary text-primary-foreground border-primary"
                                    : "hover:bg-muted text-muted-foreground",
                                )}
                              >
                                {panel.name} ({count})
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {selectable.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide">
                          Additional tests requested
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {selectable.map((test) => {
                            const chosenTest = sample.requestedTestIds.includes(test.id);
                            return (
                              <button
                                key={test.id}
                                type="button"
                                onClick={() =>
                                  patchSample(option.sampleType.id, {
                                    requestedTestIds: chosenTest
                                      ? sample.requestedTestIds.filter((id) => id !== test.id)
                                      : [...sample.requestedTestIds, test.id],
                                  })
                                }
                                className={cn(
                                  "text-xs rounded-full border px-2.5 py-1 transition-colors",
                                  chosenTest
                                    ? "bg-primary text-primary-foreground border-primary"
                                    : "hover:bg-muted text-muted-foreground",
                                )}
                              >
                                {test.name}
                                {test.unit ? ` (${test.unit})` : ""}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {option.fields.length > 0 && (
                      <DynamicFieldForm
                        fields={toDefinitions(option.fields)}
                        values={sample.fields}
                        onChange={(updater) =>
                          setSelected((prev) =>
                            prev.map((s) =>
                              s.sampleTypeId === option.sampleType.id
                                ? {
                                    ...s,
                                    fields:
                                      typeof updater === "function"
                                        ? (updater as (p: Record<string, unknown>) => Record<string, unknown>)(s.fields)
                                        : updater,
                                  }
                                : s,
                            ),
                          )
                        }
                        showErrors={showErrors}
                      />
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>

      {showErrors && problems.length > 0 && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 space-y-1">
          {problems.slice(0, 5).map((problem) => (
            <p key={problem} className="text-xs text-destructive flex items-start gap-1.5">
              <IconAlertTriangle className="h-3 w-3 mt-0.5 shrink-0" />
              {problem}
            </p>
          ))}
        </div>
      )}

      <div className="flex items-center gap-3 pb-4">
        <Button onClick={submit} disabled={submitting} size="lg">
          {submitting
            ? "Registering…"
            : `Register ${selected.length || ""} specimen${selected.length === 1 ? "" : "s"}`.trim()}
        </Button>
        <Button variant="outline" asChild>
          <Link href={`/${orgSlug}/clinical`}>Cancel</Link>
        </Button>
      </div>
    </div>
  );
}

function StepNumber({ n }: { n: number }) {
  return (
    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-muted-foreground">
      {n}
    </span>
  );
}
