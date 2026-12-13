#!/usr/bin/env node
import { homedir } from 'node:os';
import { run } from './cli.js';

const code = await run(process.argv.slice(2), {
  stdout: (s) => process.stdout.write(s),
  stderr: (s) => process.stderr.write(s),
}, { env: process.env, homedir: homedir(), platform: process.platform });
process.exitCode = code;
