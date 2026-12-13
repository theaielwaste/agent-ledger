import { analyze, buildReport } from '../../src/index.js';
import { item } from '../analysis/items.js';

export function sample(...rows: ReturnType<typeof item>[]) {
  return buildReport(analyze(rows), rows);
}
export function branches(n: number) {
  return sample(...Array.from({ length: n }, (_, i) => item(i, { att: { branch: 'b' + i } })));
}
export const small = sample(item(0), item(30));
