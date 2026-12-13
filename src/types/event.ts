export const PROVIDERS = ['claude-code', 'codex-cli', 'opencode'] as const;
export type Provider = typeof PROVIDERS[number];

export interface NormalizedEvent {
  provider: Provider;
  sessionId: string;
  timestamp: string;
  repoPath: string;
  branch: string | null;
  model: string;
  role: string | null;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
  toolCalls: number;
  estimatedCostUsd: number | null;
}

type ValidationResult =
  | { ok: true; event: NormalizedEvent }
  | { ok: false; errors: string[] };

function isTimestamp(value: unknown): boolean {
  if (typeof value !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value)) return false;
  // Reject calendar overflow that Date.parse would normalize to the next day.
  const date = new Date(value);
  return Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 19) === value.slice(0, 19);
}

type Rule = readonly [test: (value: unknown) => boolean, message: string];
const text: Rule = [
  v => typeof v === 'string' && v.trim().length > 0, 'expected a non-empty string',
];
const nullableText: Rule = [v => v === null || typeof v === 'string', 'expected a string or null'];
const count: Rule = [
  v => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0,
  'expected a non-negative safe integer',
];

const rules: Record<keyof NormalizedEvent, Rule> = {
  provider: [v => PROVIDERS.some(provider => provider === v), 'unknown provider'],
  sessionId: text,
  timestamp: [isTimestamp, 'expected an ISO-8601 UTC timestamp ending in Z'],
  repoPath: [
    v => typeof v === 'string' && /^(?:\/|[A-Za-z]:[\\/]|\\\\)/.test(v),
    'expected an absolute path',
  ],
  branch: nullableText,
  model: text,
  role: nullableText,
  inputTokens: count,
  outputTokens: count,
  cacheReadTokens: count,
  cacheWriteTokens: count,
  reasoningTokens: count,
  toolCalls: count,
  estimatedCostUsd: [
    v => v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0),
    'expected a non-negative finite number or null',
  ],
};

export function validateNormalizedEvent(input: unknown): ValidationResult {
  try {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) {
      return { ok: false, errors: ['event: must be an object'] };
    }
    const errors: string[] = [];
    const event: Record<string, unknown> = {};
    // Snapshot own data fields without invoking getters on untrusted input.
    for (const [field, [test, message]] of Object.entries(rules)) {
      const value = Object.getOwnPropertyDescriptor(input, field)?.value;
      if (test(value)) event[field] = value;
      else errors.push(`${field}: ${message}`);
    }
    for (const key of Reflect.ownKeys(input)) {
      if (!Object.hasOwn(rules, key)) errors.push(`${String(key)}: unknown field`);
    }
    if (errors.length) return { ok: false, errors };
    return { ok: true, event: event as unknown as NormalizedEvent };
  } catch {
    // Proxies can throw even during property inspection.
    return { ok: false, errors: ['event: cannot inspect object'] };
  }
}
