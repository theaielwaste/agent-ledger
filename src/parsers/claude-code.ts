import type { NormalizedEvent } from '../types/event.js';
import { branch, count, empty, finalize, finish, jsonLogs, object, readLog, string, timestamp } from './common.js';
import { source } from './paths.js';
import type { ParseResult } from './types.js';

interface Candidate {
  event: NormalizedEvent;
  weight: bigint;
  tools: Set<string>;
  order: number;
  id: string;
  side: boolean;
}

export async function parseClaudeCode(dir: string): Promise<ParseResult> {
  const result = empty();
  const { stats } = result;
  const mainIds = new Set<string>();
  const groups = new Map<string, Candidate>();
  const candidates: Candidate[] = [];
  for (const file of await jsonLogs(source(dir, 'projects'))) {
    await readLog(file, stats, row => {
      const message = object(row.message);
      const usage = object(message?.usage);
      if (row.type !== 'assistant' || !message || !usage || message.model === '<synthetic>') {
        stats.ignored++;
        return;
      }
      const event = finalize({
        provider: 'claude-code', sessionId: row.sessionId, timestamp: timestamp(row.timestamp),
        repoPath: row.cwd, branch: branch(row.gitBranch), model: message.model,
        role: null, estimatedCostUsd: null, toolCalls: 0, reasoningTokens: 0,
        inputTokens: count(usage.input_tokens), outputTokens: count(usage.output_tokens),
        cacheReadTokens: count(usage.cache_read_input_tokens),
        cacheWriteTokens: count(usage.cache_creation_input_tokens),
      }, stats);
      if (!event) return;

      const id = string(message.id);
      const request = string(row.requestId);
      const side = row.isSidechain === true;
      if (!side && id) mainIds.add(id);
      const key = id && request && JSON.stringify([id, request]);
      const previous = key ? groups.get(key) : undefined;
      const tools = previous?.tools ?? new Set<string>();
      if (Array.isArray(message.content)) {
        for (const item of message.content) {
          const block = object(item);
          if (block?.type === 'tool_use' && string(block.id)) tools.add(string(block.id));
        }
      }
      const weight = BigInt(event.inputTokens) + BigInt(event.outputTokens)
        + BigInt(event.cacheReadTokens) + BigInt(event.cacheWriteTokens);
      const candidate = { event, weight, tools, order: stats.lines, side, id };
      if (previous) {
        stats.duplicates++;
        // A replay cannot displace the main record, even when discovered first.
        if (previous.side !== side ? !side : weight > previous.weight) Object.assign(previous, candidate);
      } else {
        if (key) groups.set(key, candidate);
        candidates.push(candidate);
      }
    });
  }
  for (const item of candidates.sort((a, b) => a.order - b.order)) {
    if (item.side && mainIds.has(item.id)) stats.duplicates++;
    else {
      item.event.toolCalls = item.tools.size;
      const checked = finalize({ ...item.event }, stats);
      if (checked) result.events.push(checked);
    }
  }
  return finish(result);
}
