/**
 * Lightweight, zero-dependency runtime schema validator with static type
 * inference (`Infer<typeof schema>`), mirroring Zod's ergonomics without adding
 * packages outside `package.json`.
 */

export type ParseSuccess<T> = { success: true; data: T };
export type ParseFailure = { success: false; error: string };
export type SafeParseResult<T> = ParseSuccess<T> | ParseFailure;

export class ValidationError extends Error {
  readonly status = 400;
  readonly statusCode = 400;

  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

export interface Schema<T> {
  readonly _output?: T;
  safeParse(input: unknown): SafeParseResult<T>;
  parse(input: unknown): T;
  optional(): Schema<T | undefined>;
  nullable(): Schema<T | null>;
  default(fallback: T): Schema<T>;
  refine(predicate: (value: T) => boolean, message: string): Schema<T>;
  transform<U>(mapper: (value: T) => U): Schema<U>;
}

export type Infer<S> = S extends Schema<infer T> ? T : never;

function makeSchema<T>(parser: (input: unknown) => SafeParseResult<T>): Schema<T> {
  const schema: Schema<T> = {
    safeParse: parser,
    parse(input: unknown): T {
      const result = parser(input);
      if (!result.success) throw new ValidationError(result.error);
      return result.data;
    },
    optional() {
      return makeSchema<T | undefined>((input) => {
        if (input === undefined) return { success: true, data: undefined };
        return parser(input);
      });
    },
    nullable() {
      return makeSchema<T | null>((input) => {
        if (input === null) return { success: true, data: null };
        return parser(input);
      });
    },
    default(fallback: T) {
      return makeSchema<T>((input) => {
        if (input === undefined) return { success: true, data: fallback };
        return parser(input);
      });
    },
    refine(predicate: (value: T) => boolean, message: string) {
      return makeSchema<T>((input) => {
        const result = parser(input);
        if (!result.success) return result;
        if (!predicate(result.data)) return { success: false, error: message };
        return result;
      });
    },
    transform<U>(mapper: (value: T) => U) {
      return makeSchema<U>((input) => {
        const result = parser(input);
        if (!result.success) return result;
        return { success: true, data: mapper(result.data) };
      });
    },
  };
  return schema;
}

export interface StringSchema extends Schema<string> {
  trim(): StringSchema;
  min(length: number, message?: string): StringSchema;
  max(length: number, message?: string): StringSchema;
  regex(pattern: RegExp, message: string): StringSchema;
  email(message?: string): StringSchema;
}

function buildStringSchema(
  parser: (input: unknown) => SafeParseResult<string>,
): StringSchema {
  const base = makeSchema(parser);
  return {
    ...base,
    trim() {
      return buildStringSchema((input) => {
        const result = parser(input);
        return result.success ? { success: true, data: result.data.trim() } : result;
      });
    },
    min(length: number, message = `Must be at least ${length} characters.`) {
      return buildStringSchema((input) => {
        const result = parser(input);
        if (!result.success) return result;
        return result.data.length >= length ? result : { success: false, error: message };
      });
    },
    max(length: number, message = `Must be at most ${length} characters.`) {
      return buildStringSchema((input) => {
        const result = parser(input);
        if (!result.success) return result;
        return result.data.length <= length ? result : { success: false, error: message };
      });
    },
    regex(pattern: RegExp, message: string) {
      return buildStringSchema((input) => {
        const result = parser(input);
        if (!result.success) return result;
        return pattern.test(result.data) ? result : { success: false, error: message };
      });
    },
    email(message = "Enter a valid email.") {
      return buildStringSchema((input) => {
        const result = parser(input);
        if (!result.success) return result;
        const normalized = result.data.trim().toLowerCase();
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)
          ? { success: true, data: normalized }
          : { success: false, error: message };
      });
    },
  };
}

export interface NumberSchema extends Schema<number> {
  int(message?: string): NumberSchema;
  min(bound: number, message?: string): NumberSchema;
  max(bound: number, message?: string): NumberSchema;
}

function buildNumberSchema(
  parser: (input: unknown) => SafeParseResult<number>,
): NumberSchema {
  const base = makeSchema(parser);
  return {
    ...base,
    int(message = "Must be an integer.") {
      return buildNumberSchema((input) => {
        const result = parser(input);
        if (!result.success) return result;
        return Number.isInteger(result.data) ? result : { success: false, error: message };
      });
    },
    min(bound: number, message = `Must be at least ${bound}.`) {
      return buildNumberSchema((input) => {
        const result = parser(input);
        if (!result.success) return result;
        return result.data >= bound ? result : { success: false, error: message };
      });
    },
    max(bound: number, message = `Must be at most ${bound}.`) {
      return buildNumberSchema((input) => {
        const result = parser(input);
        if (!result.success) return result;
        return result.data <= bound ? result : { success: false, error: message };
      });
    },
  };
}

type Shape = Record<string, Schema<unknown>>;
type InferShape<S extends Shape> = {
  [K in keyof S]: Infer<S[K]>;
};

export const v = {
  string(message = "Expected a string."): StringSchema {
    return buildStringSchema((input) =>
      typeof input === "string" ? { success: true, data: input } : { success: false, error: message },
    );
  },

  number(message = "Expected a number."): NumberSchema {
    return buildNumberSchema((input) =>
      typeof input === "number" && Number.isFinite(input)
        ? { success: true, data: input }
        : { success: false, error: message },
    );
  },

  coerceNumber(message = "Expected a number."): NumberSchema {
    return buildNumberSchema((input) => {
      const value = typeof input === "number" ? input : Number(input);
      return Number.isFinite(value)
        ? { success: true, data: value }
        : { success: false, error: message };
    });
  },

  boolean(message = "Expected a boolean."): Schema<boolean> {
    return makeSchema((input) =>
      typeof input === "boolean"
        ? { success: true, data: input }
        : { success: false, error: message },
    );
  },

  literal<const T extends string | number | boolean>(expected: T, message?: string): Schema<T> {
    return makeSchema((input) =>
      input === expected
        ? { success: true, data: expected }
        : { success: false, error: message || `Expected ${String(expected)}.` },
    );
  },

  enum<const T extends readonly [string, ...string[]]>(values: T, message?: string): Schema<T[number]> {
    return makeSchema((input) =>
      typeof input === "string" && (values as readonly string[]).includes(input)
        ? { success: true, data: input as T[number] }
        : { success: false, error: message || `Expected one of: ${values.join(", ")}.` },
    );
  },

  array<T>(itemSchema: Schema<T>, message = "Expected an array."): Schema<T[]> {
    return makeSchema((input) => {
      if (!Array.isArray(input)) return { success: false, error: message };
      const output: T[] = [];
      for (const item of input) {
        const parsed = itemSchema.safeParse(item);
        if (!parsed.success) return parsed;
        output.push(parsed.data);
      }
      return { success: true, data: output };
    });
  },

  object<S extends Shape>(shape: S, message = "Expected an object."): Schema<InferShape<S>> {
    return makeSchema((input) => {
      if (!input || typeof input !== "object" || Array.isArray(input)) {
        return { success: false, error: message };
      }
      const source = input as Record<string, unknown>;
      const output: Record<string, unknown> = {};
      for (const [key, fieldSchema] of Object.entries(shape)) {
        const parsed = fieldSchema.safeParse(source[key]);
        if (!parsed.success) return parsed;
        output[key] = parsed.data;
      }
      return { success: true, data: output as InferShape<S> };
    });
  },

  record(): Schema<Record<string, unknown>> {
    return makeSchema((input) => {
      if (!input || typeof input !== "object" || Array.isArray(input)) {
        return { success: false, error: "Invalid request body." };
      }
      return { success: true, data: input as Record<string, unknown> };
    });
  },

  unknown(): Schema<unknown> {
    return makeSchema((input) => ({ success: true, data: input }));
  },
};

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
