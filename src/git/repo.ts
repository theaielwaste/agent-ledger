import { isAbsolute } from 'node:path';
import type { ProviderContext } from '../parsers/types.js';
import { runGit, validBranch } from './runner.js';
import { lookup } from './gh.js';

const sha = /^[0-9a-f]{40}$/;
const local = 'refs/heads/';
const remote = 'refs/remotes/origin/';
type Commit = { hash: string; seconds: number };
type Merge = Commit & { number: number; branch: string };

export function repoRoot(path: string, context: ProviderContext) {
  const result = runGit(['rev-parse', '--show-toplevel'], path, context);
  if (!result.ok) return null;
  const root = result.stdout.replace(/\r?\n$/, '');
  return isAbsolute(root) && !/[\r\n\0]/.test(root) ? root : null;
}

function readMerges(text: string) {
  const merges: Merge[] = [];
  for (const line of text.split('\n')) {
    const [hash, parents, time, subject] = line.split('\t');
    if (!hash || !sha.test(hash) || !parents || !time || !subject) continue;
    const pair = parents.split(' ');
    if (pair.length !== 2 || !pair.every(id => sha.test(id))) continue;
    const match = subject.match(/^Merge pull request #(\d+) from ([A-Za-z0-9._-]+)\/(.+)$/);
    const seconds = Number(time);
    const number = Number(match?.[1]);
    if (match?.[3] && Number.isSafeInteger(number) && number > 0 && Number.isSafeInteger(seconds)) {
      merges.push({ hash, seconds, number, branch: match[3] });
    }
  }
  return merges.sort((a, b) => a.seconds - b.seconds);
}

function readCandidates(text: string) {
  const commits: Commit[] = [];
  for (const line of text.split('\n').reverse()) {
    const [hash, time] = line.split('\t');
    if (hash && sha.test(hash) && time && /^\d+$/.test(time) && Number.isSafeInteger(Number(time))) {
      commits.push({ hash, seconds: Number(time) });
    }
  }
  return commits.sort((a, b) => a.seconds - b.seconds);
}

// One instance per root per attribution call. Cache histories, not time-specific answers.
export class History {
  private refs = new Set<string>();
  private base: string | undefined;
  private merges: Merge[] = [];
  private failed = false;
  private candidates = new Map<string, Commit[] | null>();
  readonly pulls = new Map<string, ReturnType<typeof lookup>>();

  constructor(private root: string, private context: ProviderContext) {
    const refs = this.git('for-each-ref', '--format=%(refname)%09%(objectname)', 'refs/heads', 'refs/remotes');
    if (refs === null) {
      this.failed = true;
      return;
    }
    for (const line of refs.split('\n')) {
      const [name, id] = line.split('\t');
      if (name && id && sha.test(id)) this.refs.add(name);
    }
    const origin = this.git('symbolic-ref', '-q', remote + 'HEAD')?.trim();
    if (origin?.startsWith(remote) && validBranch(origin.slice(remote.length)) && this.refs.has(origin)) {
      this.base = origin;
    } else {
      this.base = this.ref('main') ?? this.ref('master');
    }
    if (this.base) {
      const log = this.git('log', '--first-parent', '--format=%H%x09%P%x09%ct%x09%s', '-n', '5000', this.base);
      if (log === null) this.failed = true;
      else this.merges = readMerges(log);
    }
  }

  private git(...args: string[]) {
    const response = runGit(args, this.root, this.context);
    return response.ok ? response.stdout : null;
  }

  private ref(branch: string) {
    return [local + branch, remote + branch].find(ref => this.refs.has(ref));
  }

  isDefault(branch: string) {
    return this.base === local + branch || this.base === remote + branch;
  }

  localResult(branch: string, ms: number) {
    if (this.failed) return { reason: 'git-error' };
    const merge = this.merges.find(m => m.branch === branch && m.seconds * 1000 >= ms);
    const ref = this.ref(branch);
    let range: string;
    if (merge) range = merge.hash + '^1..' + merge.hash + '^2';
    else if (!ref) return { reason: 'branch-ref-missing' };
    else range = this.base && !this.isDefault(branch) ? this.base + '..' + ref : ref;

    if (!this.candidates.has(range)) {
      const log = this.git('log', '--format=%H%x09%ct', '-n', '1000', range);
      this.candidates.set(range, log === null ? null : readCandidates(log));
    }
    const list = this.candidates.get(range);
    const commit = list?.find(c => c.seconds >= Math.floor(ms / 1000))?.hash;
    const reason = !list ? 'git-error' : commit ? null : 'no-commit-after-event';
    return { commit, pr: merge?.number, reason };
  }

  github(branch: string) {
    if (!this.pulls.has(branch)) this.pulls.set(branch, lookup(branch, this.root, this.context));
    return this.pulls.get(branch);
  }
}
