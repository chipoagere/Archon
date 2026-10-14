/**
 * The catalogue of lab-definable field types.
 *
 * One table, read by everything: the admin field editor renders its form from
 * `configKeys`, the dynamic input renders its control from the type, and the
 * server coerces and validates submitted values with `coerceFieldValue` /
 * `validateFieldValue`. Adding a field type means adding a row here, a case in
 * the renderer, and a case in the coercer — and nothing else.
 *
 * Client-side validation is a courtesy; `validateFieldValue` runs on the
 * server inside the action, because a required field that is only required in
 * the browser is not required.
 */

import type { LabFieldConfig, LabFieldType } from "@/src/lib/db/schema";

export type LabFieldTypeMeta = {
  type: LabFieldType;
  label: string;
  /** Shown in the type picker. The example use from the specification. */
  hint: string;
  /** Which `LabFieldConfig` keys this type actually honours. */
  configKeys: (keyof LabFieldConfig)[];
  /** True for types a test result may be recorded as. */
  usableAsResult: boolean;
};

export const LAB_FIELD_TYPES: LabFieldTypeMeta[] = [
  {
    type: "TEXT",
    label: "Text (single line)",
    hint: "Patient name, clinician name",
    configKeys: ["maxLength", "placeholder", "helpText"],
    usableAsResult: true,
  },
  {
    type: "TEXTAREA",
    label: "Text (multi-line)",
    hint: "Clinical notes, specimen description",
    configKeys: ["maxLength", "placeholder", "helpText"],
    usableAsResult: true,
  },
  {
    type: "INTEGER",
    label: "Number (integer)",
    hint: "Age, cell count",
    configKeys: ["min", "max", "helpText"],
    usableAsResult: true,
  },
  {
    type: "DECIMAL",
    label: "Number (decimal)",
    hint: "Haemoglobin, creatinine",
    configKeys: ["min", "max", "precision", "helpText"],
    usableAsResult: true,
  },
  {
    type: "SELECT",
    label: "Dropdown (single select)",
    hint: "Sex, sample type, culture result",
    configKeys: ["options", "helpText"],
    usableAsResult: true,
  },
  {
    type: "MULTISELECT",
    label: "Dropdown (multi-select)",
    hint: "Organisms isolated",
    configKeys: ["options", "helpText"],
    usableAsResult: true,
  },
  {
    type: "DATE",
    label: "Date",
    hint: "Date of birth, date sample collected",
    configKeys: ["dateRange", "helpText"],
    usableAsResult: true,
  },
  {
    type: "DATETIME",
    label: "Date and time",
    hint: "Date and time of sample receipt",
    configKeys: ["dateRange", "helpText"],
    usableAsResult: false,
  },
  {
    type: "CHECKBOX",
    label: "Checkbox (yes/no)",
    hint: "Urgent, fasting sample",
    configKeys: ["helpText"],
    usableAsResult: true,
  },
  {
    type: "AUTO",
    label: "Auto-generated",
    hint: "Lab number, accession number",
    configKeys: ["autoRule", "helpText"],
    usableAsResult: false,
  },
];

const BY_TYPE = new Map(LAB_FIELD_TYPES.map((t) => [t.type, t]));

export function fieldTypeMeta(type: LabFieldType): LabFieldTypeMeta {
  const meta = BY_TYPE.get(type);
  if (!meta) throw new Error(`Unknown lab field type: ${type}`);
  return meta;
}

export function fieldTypeLabel(type: LabFieldType): string {
  return BY_TYPE.get(type)?.label ?? type;
}

/** Whether a type honours a given config key — drives the admin editor. */
export function honoursConfig(type: LabFieldType, key: keyof LabFieldConfig): boolean {
  return fieldTypeMeta(type).configKeys.includes(key);
}

export const AUTO_RULES: { value: NonNullable<LabFieldConfig["autoRule"]>; label: string }[] = [
  { value: "LAB_ID", label: "The sample's lab ID" },
  { value: "TODAY", label: "Today's date" },
  { value: "NOW", label: "The current date and time" },
  { value: "USER", label: "The name of whoever filled the form" },
];

/**
 * The minimal shape this module needs from a field. Taking a structural type
 * rather than the Drizzle row lets the same functions validate a field that has
 * not been saved yet — which is exactly what the template previewer needs.
 */
export type FieldLike = {
  id: string;
  label: string;
  fieldType: LabFieldType;
  config: LabFieldConfig;
  required: boolean;
};

/**
 * Normalise a submitted value into the shape its type stores.
 *
 * Form posts arrive as strings; what lands in the jsonb bag should be a number
 * for a number, a boolean for a checkbox and an array for a multi-select, so
 * that anything reading the record back — a report, a dataset export, a
 * formula — does not have to guess. Returns `null` for "no answer", which is
 * distinct from a zero or an empty array.
 */
export function coerceFieldValue(field: FieldLike, raw: unknown): unknown {
  const { fieldType, config } = field;

  if (fieldType === "CHECKBOX") {
    if (raw === true || raw === "true" || raw === "on" || raw === 1) return true;
    if (raw === false || raw === "false" || raw === "off" || raw === 0) return false;
    return null;
  }

  if (fieldType === "MULTISELECT") {
    const list = Array.isArray(raw) ? raw : raw === undefined || raw === null || raw === "" ? [] : [raw];
    const cleaned = list.map((v) => String(v)).filter((v) => v !== "");
    return cleaned.length ? cleaned : null;
  }

  if (raw === undefined || raw === null) return null;
  const asString = typeof raw === "string" ? raw.trim() : raw;
  if (asString === "") return null;

  if (fieldType === "INTEGER") {
    const n = Math.trunc(Number(asString));
    return Number.isFinite(n) ? n : null;
  }

  if (fieldType === "DECIMAL") {
    const n = Number(asString);
    if (!Number.isFinite(n)) return null;
    // Rounded at the boundary rather than only at display time: a laboratory
    // that reports to 1 d.p. should not be storing a third decimal place that
    // a later export would reveal.
    return config.precision === undefined ? n : roundTo(n, config.precision);
  }

  return typeof asString === "string" ? asString : String(asString);
}

export function roundTo(value: number, precision: number): number {
  const factor = 10 ** Math.max(0, Math.min(10, precision));
  return Math.round(value * factor) / factor;
}

/** `null` when the value is acceptable, otherwise the message to show. */
export function validateFieldValue(field: FieldLike, value: unknown): string | null {
  const { fieldType, config, label, required } = field;

  // A checkbox is answered by being false, so only a null one is unanswered;
  // for every other type an empty string or an empty list is no answer.
  const empty =
    fieldType === "CHECKBOX"
      ? value === null || value === undefined
      : value === null ||
        value === undefined ||
        value === "" ||
        (Array.isArray(value) && value.length === 0);

  if (empty) return required ? `${label} is required.` : null;

  switch (fieldType) {
    case "TEXT":
    case "TEXTAREA": {
      const s = String(value);
      if (config.maxLength !== undefined && s.length > config.maxLength) {
        return `${label} must be ${config.maxLength} characters or fewer.`;
      }
      return null;
    }

    case "INTEGER":
    case "DECIMAL": {
      const n = Number(value);
      if (!Number.isFinite(n)) return `${label} must be a number.`;
      if (fieldType === "INTEGER" && !Number.isInteger(n)) {
        return `${label} must be a whole number.`;
      }
      if (config.min !== undefined && n < config.min) {
        return `${label} must be at least ${config.min}.`;
      }
      if (config.max !== undefined && n > config.max) {
        return `${label} must be at most ${config.max}.`;
      }
      return null;
    }

    case "SELECT": {
      const options = config.options ?? [];
      if (options.length && !options.includes(String(value))) {
        return `${label} must be one of the configured options.`;
      }
      return null;
    }

    case "MULTISELECT": {
      const options = config.options ?? [];
      const chosen = Array.isArray(value) ? value.map(String) : [String(value)];
      if (options.length && chosen.some((c) => !options.includes(c))) {
        return `${label} contains a value that is not one of the configured options.`;
      }
      return null;
    }

    case "DATE":
    case "DATETIME": {
      const when = new Date(String(value));
      if (Number.isNaN(when.getTime())) return `${label} is not a valid date.`;
      const now = new Date();
      if (config.dateRange === "past" && when.getTime() > now.getTime()) {
        return `${label} cannot be in the future.`;
      }
      if (config.dateRange === "future" && when.getTime() < Date.now() - 86_400_000) {
        return `${label} cannot be in the past.`;
      }
      return null;
    }

    default:
      return null;
  }
}

/**
 * Validate a whole form of lab-defined fields at once.
 *
 * Returns every message rather than the first, because a receptionist who
 * mistyped three things should be told all three rather than made to submit
 * three times.
 */
export function validateFieldValues(
  fields: FieldLike[],
  values: Record<string, unknown>,
): string[] {
  const errors: string[] = [];
  for (const field of fields) {
    const message = validateFieldValue(field, values[field.id] ?? null);
    if (message) errors.push(message);
  }
  return errors;
}

/** Coerce a whole form. Unknown keys are dropped — a field is a field or nothing. */
export function coerceFieldValues(
  fields: FieldLike[],
  values: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const field of fields) {
    const coerced = coerceFieldValue(field, values[field.id]);
    if (coerced !== null) out[field.id] = coerced;
  }
  return out;
}

/** How a stored value should read on a report or a detail panel. */
export function formatFieldValue(field: FieldLike, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  switch (field.fieldType) {
    case "CHECKBOX":
      return value ? "Yes" : "No";
    case "MULTISELECT":
      return Array.isArray(value) ? value.join(", ") : String(value);
    case "DECIMAL":
      return field.config.precision !== undefined
        ? Number(value).toFixed(field.config.precision)
        : String(value);
    case "DATE":
      return new Date(String(value)).toLocaleDateString();
    case "DATETIME":
      return new Date(String(value)).toLocaleString();
    default:
      return String(value);
  }
}
