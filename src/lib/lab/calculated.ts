/**
 * Calculated tests — a value derived from other results rather than entered.
 *
 * The specification asked whether eGFR from creatinine, age and sex should be
 * supported. It should: a laboratory that reports eGFR by hand reports it
 * inconsistently, and the arithmetic is exactly the kind of thing a computer
 * should not be asked twice about. So a test may carry a `formula` over the
 * codes of the other tests on its sample type.
 *
 * The evaluator is a small shunting-yard parser rather than `eval` or `new
 * Function`. That is not caution for its own sake: a formula is written by an
 * administrator through a web form and stored in the database, so evaluating it
 * as JavaScript would make the admin panel a remote-code-execution surface for
 * anybody who reached it. Nothing here can reach a global, a prototype or a
 * property.
 *
 * Available in a formula:
 *   - test codes            creatinine, hb
 *   - patient variables     age (years), age_days, sex_male, sex_female
 *   - numbers, + - * / ^ ( )
 *   - functions             min, max, round, abs, sqrt, ln, log10, pow, if
 */

export type FormulaScope = Record<string, number>;

export type FormulaResult =
  | { ok: true; value: number }
  | { ok: false; error: string };

type Token =
  | { kind: "number"; value: number }
  | { kind: "name"; value: string }
  | { kind: "op"; value: string }
  | { kind: "lparen" }
  | { kind: "rparen" }
  | { kind: "comma" };

const FUNCTIONS: Record<string, { arity: number | "variadic"; apply: (args: number[]) => number }> = {
  min: { arity: "variadic", apply: (a) => Math.min(...a) },
  max: { arity: "variadic", apply: (a) => Math.max(...a) },
  abs: { arity: 1, apply: ([a]) => Math.abs(a) },
  sqrt: { arity: 1, apply: ([a]) => Math.sqrt(a) },
  ln: { arity: 1, apply: ([a]) => Math.log(a) },
  log10: { arity: 1, apply: ([a]) => Math.log10(a) },
  pow: { arity: 2, apply: ([a, b]) => a ** b },
  round: {
    arity: "variadic",
    apply: ([a, digits = 0]) => {
      const f = 10 ** Math.max(0, Math.min(10, Math.trunc(digits)));
      return Math.round(a * f) / f;
    },
  },
  /** if(condition, then, else) — condition is true when non-zero. */
  if: { arity: 3, apply: ([c, t, f]) => (c !== 0 ? t : f) },
};

const PRECEDENCE: Record<string, number> = {
  "<": 1, ">": 1, "<=": 1, ">=": 1, "==": 1, "!=": 1,
  "+": 2, "-": 2,
  "*": 3, "/": 3,
  "^": 4,
  // Unary minus, spelled differently so it cannot be confused with subtraction.
  "u-": 5,
};

const RIGHT_ASSOCIATIVE = new Set(["^", "u-"]);

function tokenize(input: string): Token[] | string {
  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if (/[0-9.]/.test(ch)) {
      let j = i;
      while (j < input.length && /[0-9.]/.test(input[j])) j++;
      const text = input.slice(i, j);
      const value = Number(text);
      if (!Number.isFinite(value)) return `"${text}" is not a number.`;
      tokens.push({ kind: "number", value });
      i = j;
      continue;
    }

    if (/[A-Za-z_]/.test(ch)) {
      let j = i;
      while (j < input.length && /[A-Za-z0-9_]/.test(input[j])) j++;
      tokens.push({ kind: "name", value: input.slice(i, j) });
      i = j;
      continue;
    }

    if (ch === "(") {
      tokens.push({ kind: "lparen" });
      i++;
      continue;
    }
    if (ch === ")") {
      tokens.push({ kind: "rparen" });
      i++;
      continue;
    }
    if (ch === ",") {
      tokens.push({ kind: "comma" });
      i++;
      continue;
    }

    const two = input.slice(i, i + 2);
    if (["<=", ">=", "==", "!="].includes(two)) {
      tokens.push({ kind: "op", value: two });
      i += 2;
      continue;
    }

    if ("+-*/^<>".includes(ch)) {
      tokens.push({ kind: "op", value: ch });
      i++;
      continue;
    }

    return `"${ch}" is not something a formula may contain.`;
  }

  return tokens;
}

/** Shunting-yard into RPN, then evaluate. Returns a message on any problem. */
function evaluateTokens(tokens: Token[], scope: FormulaScope): FormulaResult {
  const output: Token[] = [];
  const stack: (Token & { argc?: number })[] = [];
  // Tracks how many arguments each open function call has seen.
  const argCounts: number[] = [];
  let previous: Token | null = null;

  for (const token of tokens) {
    switch (token.kind) {
      case "number":
        output.push(token);
        break;

      case "name": {
        if (FUNCTIONS[token.value]) {
          stack.push({ ...token, argc: 0 });
          argCounts.push(0);
        } else {
          output.push(token);
        }
        break;
      }

      case "comma": {
        while (stack.length && stack[stack.length - 1].kind !== "lparen") {
          output.push(stack.pop()!);
        }
        if (!argCounts.length) return { ok: false, error: "A comma outside a function call." };
        argCounts[argCounts.length - 1]++;
        break;
      }

      case "op": {
        const unary =
          token.value === "-" &&
          (previous === null ||
            previous.kind === "op" ||
            previous.kind === "lparen" ||
            previous.kind === "comma");
        const op = unary ? "u-" : token.value;

        while (stack.length) {
          const top = stack[stack.length - 1];
          if (top.kind !== "op") break;
          const topPrec = PRECEDENCE[top.value];
          const myPrec = PRECEDENCE[op];
          if (topPrec > myPrec || (topPrec === myPrec && !RIGHT_ASSOCIATIVE.has(op))) {
            output.push(stack.pop()!);
          } else break;
        }
        stack.push({ kind: "op", value: op });
        break;
      }

      case "lparen":
        stack.push(token);
        break;

      case "rparen": {
        while (stack.length && stack[stack.length - 1].kind !== "lparen") {
          output.push(stack.pop()!);
        }
        if (!stack.length) return { ok: false, error: "Unbalanced brackets." };
        stack.pop();
        const top = stack[stack.length - 1];
        if (top && top.kind === "name") {
          const argc = (argCounts.pop() ?? 0) + 1;
          output.push({ ...stack.pop()!, argc } as Token & { argc: number });
        }
        break;
      }
    }
    previous = token;
  }

  while (stack.length) {
    const top = stack.pop()!;
    if (top.kind === "lparen") return { ok: false, error: "Unbalanced brackets." };
    output.push(top);
  }

  const values: number[] = [];

  for (const token of output) {
    if (token.kind === "number") {
      values.push(token.value);
      continue;
    }

    if (token.kind === "name") {
      const fn = FUNCTIONS[token.value];
      if (fn) {
        const argc = (token as Token & { argc?: number }).argc ?? 0;
        if (fn.arity !== "variadic" && fn.arity !== argc) {
          return {
            ok: false,
            error: `${token.value}() takes ${fn.arity} argument${fn.arity === 1 ? "" : "s"}.`,
          };
        }
        if (values.length < argc) return { ok: false, error: `${token.value}() is missing arguments.` };
        const args = values.splice(values.length - argc, argc);
        values.push(fn.apply(args));
        continue;
      }

      if (!(token.value in scope)) {
        return { ok: false, error: `Nothing called "${token.value}" is available here.` };
      }
      values.push(scope[token.value]);
      continue;
    }

    // Brackets were consumed during the shunt, so nothing but an operator can
    // reach this point. The guard is for the type system, not for the parser.
    if (token.kind !== "op") {
      return { ok: false, error: "The formula is malformed." };
    }

    if (token.value === "u-") {
      if (!values.length) return { ok: false, error: "A minus with nothing to negate." };
      values.push(-values.pop()!);
      continue;
    }

    if (values.length < 2) return { ok: false, error: `"${token.value}" is missing an operand.` };
    const b = values.pop()!;
    const a = values.pop()!;

    switch (token.value) {
      case "+": values.push(a + b); break;
      case "-": values.push(a - b); break;
      case "*": values.push(a * b); break;
      case "/":
        if (b === 0) return { ok: false, error: "Division by zero." };
        values.push(a / b);
        break;
      case "^": values.push(a ** b); break;
      case "<": values.push(a < b ? 1 : 0); break;
      case ">": values.push(a > b ? 1 : 0); break;
      case "<=": values.push(a <= b ? 1 : 0); break;
      case ">=": values.push(a >= b ? 1 : 0); break;
      case "==": values.push(a === b ? 1 : 0); break;
      case "!=": values.push(a !== b ? 1 : 0); break;
      default:
        return { ok: false, error: `Unsupported operator "${token.value}".` };
    }
  }

  if (values.length !== 1) return { ok: false, error: "The formula is incomplete." };
  const value = values[0];
  if (!Number.isFinite(value)) return { ok: false, error: "The formula did not produce a number." };
  return { ok: true, value };
}

export function evaluateFormula(formula: string, scope: FormulaScope): FormulaResult {
  const trimmed = formula.trim();
  if (!trimmed) return { ok: false, error: "The formula is empty." };
  if (trimmed.length > 500) return { ok: false, error: "The formula is too long." };

  const tokens = tokenize(trimmed);
  if (typeof tokens === "string") return { ok: false, error: tokens };
  return evaluateTokens(tokens, scope);
}

/**
 * The names a formula may refer to, so the editor can list them and
 * `validateFormula` can tell "typo" from "not entered yet".
 */
export function formulaScopeNames(testCodes: string[]): string[] {
  return [...PATIENT_VARIABLES, ...testCodes];
}

export const PATIENT_VARIABLES = ["age", "age_days", "sex_male", "sex_female"] as const;

export const FORMULA_FUNCTION_NAMES = Object.keys(FUNCTIONS);

/**
 * Check a formula at save time against the codes that exist.
 *
 * Validated with every name set to 1 rather than to 0: a formula that divides
 * by one of its inputs — most renal and clearance formulas do — would be
 * rejected for division by zero if the probe values were zeros, which would
 * reject correct formulas.
 */
export function validateFormula(formula: string, availableCodes: string[]): string | null {
  const names = new Set(formulaScopeNames(availableCodes));
  const tokens = tokenize(formula.trim());
  if (typeof tokens === "string") return tokens;

  for (const token of tokens) {
    if (token.kind !== "name") continue;
    if (FUNCTIONS[token.value]) continue;
    if (!names.has(token.value)) {
      return `"${token.value}" is not a test code on this sample type, nor a patient variable (${PATIENT_VARIABLES.join(", ")}).`;
    }
  }

  const probe: FormulaScope = {};
  for (const name of names) probe[name] = 1;
  const result = evaluateFormula(formula, probe);
  return result.ok ? null : result.error;
}

/**
 * Build the scope a sample's formulas are evaluated in.
 *
 * Only tests that actually have a numeric result contribute. A formula naming
 * a test nobody has entered yet therefore fails to evaluate rather than
 * treating the blank as a zero, which would report an eGFR computed from a
 * creatinine of nothing.
 */
export function buildFormulaScope(
  results: { testCode: string; valueNumeric: number | null }[],
  patient: { sex: string; ageYears: number | null; ageDays: number | null } | null,
): FormulaScope {
  const scope: FormulaScope = {};
  for (const r of results) {
    if (r.valueNumeric !== null && Number.isFinite(r.valueNumeric)) {
      scope[r.testCode] = r.valueNumeric;
    }
  }
  if (patient) {
    if (patient.ageYears !== null) scope.age = patient.ageYears;
    if (patient.ageDays !== null) scope.age_days = patient.ageDays;
    scope.sex_male = patient.sex === "MALE" ? 1 : 0;
    scope.sex_female = patient.sex === "FEMALE" ? 1 : 0;
  }
  return scope;
}
