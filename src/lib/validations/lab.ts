import { z } from "zod";

/**
 * Zod schemas for the dynamic LIMS configuration and the clinical records built
 * on it.
 *
 * Note the shape of the values a form submits: `z.record(z.string(), z.unknown())`
 * rather than anything stricter. The fields a laboratory defined are not known
 * at compile time, so their per-field validation cannot live here — it lives in
 * `src/lib/lab/field-types.ts`, which reads the definitions out of the database
 * and judges the submitted bag against them. Zod guards the fixed envelope;
 * `validateFieldValues` guards the configurable interior.
 */

export const LAB_FIELD_TYPE_VALUES = [
  "TEXT",
  "TEXTAREA",
  "INTEGER",
  "DECIMAL",
  "SELECT",
  "MULTISELECT",
  "DATE",
  "DATETIME",
  "CHECKBOX",
  "AUTO",
] as const;

export const labFieldConfigSchema = z.object({
  maxLength: z.number().int().positive().max(10_000).optional(),
  min: z.number().optional(),
  max: z.number().optional(),
  precision: z.number().int().min(0).max(6).optional(),
  options: z.array(z.string().min(1).max(200)).max(200).optional(),
  dateRange: z.enum(["any", "past", "future"]).optional(),
  autoRule: z.enum(["LAB_ID", "TODAY", "NOW", "USER"]).optional(),
  helpText: z.string().max(500).optional(),
  placeholder: z.string().max(200).optional(),
});

export const labFieldSchema = z.object({
  scope: z.enum(["PATIENT", "VISIT", "SAMPLE"]),
  sampleTypeId: z.string().uuid().nullable().optional(),
  label: z.string().min(1, "A field needs a label").max(200),
  fieldType: z.enum(LAB_FIELD_TYPE_VALUES),
  config: labFieldConfigSchema.default({}),
  required: z.boolean().default(false),
});

export type LabFieldInput = z.infer<typeof labFieldSchema>;

export const labIdTemplateSchema = z.object({
  name: z.string().min(1, "Give the template a name").max(100),
  pattern: z.string().min(1, "A template cannot be empty").max(200),
  labShortName: z.string().max(40).nullable().optional(),
  customText: z.string().max(40).nullable().optional(),
  dateFormat: z.enum(["YYYYMMDD", "DDMMYY", "YYYY-MM-DD", "DDMMYYYY"]).default("YYYYMMDD"),
  accessionDigits: z.number().int().min(1).max(12).default(5),
  accessionReset: z.enum(["DAILY", "MONTHLY", "YEARLY", "NEVER"]).default("YEARLY"),
});

export type LabIdTemplateInput = z.infer<typeof labIdTemplateSchema>;

export const sampleTypeSchema = z.object({
  name: z.string().min(1, "A sample type needs a name").max(100),
  abbreviation: z
    .string()
    .min(1, "An abbreviation is needed for the lab ID")
    .max(10)
    // Anything a separator could be mistaken for would make a generated ID
    // ambiguous to read back, so the abbreviation is letters and digits only.
    .regex(/^[A-Za-z0-9]+$/, "Letters and digits only — it goes into the lab ID"),
  description: z.string().max(1000).nullable().optional(),
  workflowId: z.string().uuid().nullable().optional(),
});

export type SampleTypeInput = z.infer<typeof sampleTypeSchema>;

export const testGroupSchema = z.object({
  sampleTypeId: z.string().uuid(),
  name: z.string().min(1, "A group needs a name").max(100),
  isPanel: z.boolean().default(false),
});

export const referenceRangeSchema = z
  .object({
    id: z.string().min(1),
    sex: z.enum(["ANY", "MALE", "FEMALE"]).default("ANY"),
    ageMinDays: z.number().int().min(0).max(60_000).optional(),
    ageMaxDays: z.number().int().min(0).max(60_000).optional(),
    low: z.number().optional(),
    high: z.number().optional(),
    criticalLow: z.number().optional(),
    criticalHigh: z.number().optional(),
    note: z.string().max(300).optional(),
  })
  .refine((r) => r.low === undefined || r.high === undefined || r.low <= r.high, {
    message: "The low value must not be above the high value",
  })
  .refine(
    (r) => r.ageMinDays === undefined || r.ageMaxDays === undefined || r.ageMinDays <= r.ageMaxDays,
    { message: "The age band starts after it ends" },
  )
  .refine((r) => r.criticalLow === undefined || r.low === undefined || r.criticalLow <= r.low, {
    message: "A critical low must be below the low reference, not above it",
  })
  .refine((r) => r.criticalHigh === undefined || r.high === undefined || r.criticalHigh >= r.high, {
    message: "A critical high must be above the high reference, not below it",
  });

export const labTestSchema = z.object({
  sampleTypeId: z.string().uuid(),
  groupId: z.string().uuid().nullable().optional(),
  parentTestId: z.string().uuid().nullable().optional(),
  name: z.string().min(1, "A test needs a name").max(200),
  code: z
    .string()
    .min(1)
    .max(40)
    .regex(/^[a-z][a-z0-9_]*$/, "Lowercase letters, digits and underscores, starting with a letter"),
  resultType: z.enum(LAB_FIELD_TYPE_VALUES),
  unit: z.string().max(40).nullable().optional(),
  precision: z.number().int().min(0).max(6).nullable().optional(),
  options: z.array(z.string().min(1).max(200)).max(200).default([]),
  abnormalOptions: z.array(z.string().min(1).max(200)).max(200).default([]),
  referenceRanges: z.array(referenceRangeSchema).max(40).default([]),
  isRoutine: z.boolean().default(true),
  formula: z.string().max(500).nullable().optional(),
});

export type LabTestInput = z.infer<typeof labTestSchema>;

export const patientSchema = z.object({
  hospitalNumber: z.string().max(60).nullable().optional(),
  fullName: z.string().min(1, "A patient needs a name").max(200),
  sex: z.enum(["MALE", "FEMALE", "UNKNOWN"]).default("UNKNOWN"),
  dateOfBirth: z.string().nullable().optional(),
  phone: z.string().max(40).nullable().optional(),
  email: z.string().email().max(200).nullable().optional().or(z.literal("")),
  address: z.string().max(500).nullable().optional(),
  fields: z.record(z.string(), z.unknown()).default({}),
});

export type PatientInput = z.infer<typeof patientSchema>;

export const visitSchema = z.object({
  visitDate: z.string().optional(),
  referringClinician: z.string().max(200).nullable().optional(),
  ward: z.string().max(100).nullable().optional(),
  clinicalNotes: z.string().max(5000).nullable().optional(),
  fields: z.record(z.string(), z.unknown()).default({}),
});

export type VisitInput = z.infer<typeof visitSchema>;

/**
 * One specimen being registered. `requestedTestIds` is what makes a selectable
 * test appear on the worksheet; routine tests are added whatever is passed, so
 * an empty list still produces a workable sample.
 */
export const sampleRequestSchema = z.object({
  sampleTypeId: z.string().uuid(),
  collectedAt: z.string().nullable().optional(),
  requestedTestIds: z.array(z.string().uuid()).max(500).default([]),
  requestedPanelIds: z.array(z.string().uuid()).max(100).default([]),
  fields: z.record(z.string(), z.unknown()).default({}),
});

export const registerVisitSchema = z.object({
  /** Either an existing patient, or the details to create one. */
  patientId: z.string().uuid().nullable().optional(),
  patient: patientSchema.nullable().optional(),
  visit: visitSchema,
  samples: z.array(sampleRequestSchema).min(1, "Select at least one sample type"),
  projectId: z.string().uuid(),
});

export type RegisterVisitInput = z.infer<typeof registerVisitSchema>;

export const resultEntrySchema = z.object({
  testId: z.string().uuid(),
  /** Whatever the control produced. Coerced server-side against the test's type. */
  value: z.unknown(),
  comment: z.string().max(1000).nullable().optional(),
  /** The instrument that produced this value — see `labTest.requiresInstrument`. */
  instrumentId: z.string().uuid().nullable().optional(),
});

export const saveResultsSchema = z.object({
  sampleId: z.string().uuid(),
  entries: z.array(resultEntrySchema).max(500),
});

export type SaveResultsInput = z.infer<typeof saveResultsSchema>;

export const reorderSchema = z.object({
  /** Ids in their new order. Position becomes the index. */
  ids: z.array(z.string().uuid()).max(500),
});
