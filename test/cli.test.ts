import { expect, it } from 'vitest';
import { getVersion, run } from '../src/index.js';

function invoke(...args: string[]) {
  let stdout = '';
  let stderr = '';
  const code = run(args, {
    stdout: s => { stdout += s; },
    stderr: s => { stderr += s; },
  });
  return { code, stdout, stderr };
}

it.each([[], ['-h'], ['--help'], ['--help', '--version'], ['-v', '-h']])(
  'shows usage %#', (...args) => {
    const result = invoke(...args);
    expect(result).toEqual({ code: 0, stdout: invoke('--help').stdout, stderr: '' });
    for (const part of ['agent-ledger', 'Usage:', '-h', '--help', '-v', '--version',
      'Runs locally and read-only. Makes no network calls.']) {
      expect(result.stdout).toContain(part);
    }
  },
);

it.each(['--version', '-v'])('prints only the version for %s', flag => {
  expect(invoke(flag)).toEqual({ code: 0, stdout: getVersion() + '\n', stderr: '' });
});

it.each([['--bogus', '--bogus'], ['foo', "unknown command 'foo'"]])(
  'rejects %s', (arg, reason) => {
    const result = invoke(arg);
    expect(result.code).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain(reason);
    expect(result.stderr).toMatch(/^agent-ledger: .+\nTry 'agent-ledger --help'\.\n$/);
  },
);
