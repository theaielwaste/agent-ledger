import type { AttributedEvent, Attribution, NormalizedEvent } from '../../src/index.js';
import { event } from '../git/helpers.js';

type Options = Partial<NormalizedEvent> & { att?: Partial<Attribution> };

export function item(sec: number, { att, ...fields }: Options = {}): AttributedEvent {
  return {
    event: { ...event('/example', 'feat/x', sec), model: 'claude-sonnet-5-5', inputTokens: 100,
      outputTokens: 50, ...fields },
    attribution: { repoRoot: '/example', branch: 'feat/x', commit: 'c'.repeat(40), pr: null,
      prSource: null, roleSource: null, reasons: [], ...att },
  };
}
