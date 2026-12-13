import { isDeepStrictEqual } from 'node:util';
import { absolute, branch, count, empty, finalize, finish, jsonLogs, object, readLog, string, timestamp } from './common.js';
import type { Fields } from './common.js';
import { source } from './paths.js';
import type { ParseResult } from './types.js';

const counters = ['input_tokens', 'cached_input_tokens', 'cache_write_input_tokens',
  'output_tokens', 'reasoning_output_tokens'] as const;

function usage(info: Fields, total: Fields | undefined, previous: Fields | undefined) {
  const last = object(info.last_token_usage);
  if (info.last_token_usage !== undefined && !last) return;
  if (info.total_token_usage !== undefined && !total) return;
  if (!last && !total) return;
  function delta(name: typeof counters[number]) {
    return last ? count(last[name]) : count(total?.[name]) - count(previous?.[name]);
  }
  if (counters.some(name => !Number.isFinite(count(total?.[name])) ||
    !Number.isFinite(count(delta(name))))) return;
  const cacheReadTokens = delta('cached_input_tokens');
  const cacheWriteTokens = delta('cache_write_input_tokens');
  const reasoningTokens = delta('reasoning_output_tokens');
  return {
    inputTokens: Math.max(0, delta('input_tokens') - cacheReadTokens - cacheWriteTokens),
    outputTokens: Math.max(0, delta('output_tokens') - reasoningTokens),
    cacheReadTokens, cacheWriteTokens, reasoningTokens,
  };
}

export async function parseCodexCli(dir: string): Promise<ParseResult> {
  const result = empty();
  const { stats } = result;
  for (const file of await jsonLogs(source(dir, 'sessions'), true)) {
    let meta: Fields | undefined;
    let repoPath: unknown;
    let model: unknown;
    let previous: Fields | undefined;
    let toolCalls = 0;
    await readLog(file, stats, row => {
      const payload = object(row.payload);
      if (row.type === 'session_meta' && !meta) {
        meta = payload ?? {};
        repoPath = meta.cwd;
      } else if (row.type === 'turn_context') {
        model = payload?.model;
        if (absolute(payload?.cwd)) repoPath = payload?.cwd;
      } else if (row.type === 'response_item' && string(payload?.type).endsWith('_call')) {
        toolCalls++;
      }
      if (row.type !== 'event_msg' || payload?.type !== 'token_count' || payload.info == null) {
        stats.ignored++;
        return;
      }
      const info = object(payload.info) ?? {};
      const total = object(info.total_token_usage);
      if (total && previous) {
        try {
          if (isDeepStrictEqual(total, previous)) {
            stats.duplicates++;
            return;
          }
        } catch {
          // Adversarially nested totals can exceed the comparison stack.
          stats.invalidRecord++;
          return;
        }
      }
      const tokens = usage(info, total, previous);
      if (!tokens || !meta || !absolute(meta.cwd)) {
        stats.invalidRecord++;
        return;
      }
      const event = finalize({
        provider: 'codex-cli', sessionId: meta.id, repoPath, model,
        timestamp: timestamp(row.timestamp), branch: branch(object(meta.git)?.branch),
        role: null, estimatedCostUsd: null, toolCalls, ...tokens,
      }, stats);
      if (event) {
        result.events.push(event);
        if (total) previous = total;
        toolCalls = 0;
      }
    });
  }
  return finish(result);
}
