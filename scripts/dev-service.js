'use strict';

const fs = require('fs');
const path = require('path');
const { spawn, execFile } = require('child_process');
const { SERVICES } = require('./services');

const backendRoot = path.resolve(__dirname, '..');
const serviceArg = process.argv[2];

const service = SERVICES.find((s) => s.name === serviceArg || s.shortName === serviceArg);
if (!service) {
  const validNames = SERVICES.map((s) => `${s.name} (${s.shortName})`).join(', ');
  console.error(`Usage: node scripts/dev-service.js <service>\nValid services: ${validNames}`);
  process.exit(1);
}

const entryFile = path.join('apps', service.name, 'src', 'main.ts');
if (!fs.existsSync(path.join(backendRoot, entryFile))) {
  console.error(`Entry file not found: ${entryFile}`);
  process.exit(1);
}

const nodemonBin = require.resolve('nodemon/bin/nodemon.js', { paths: [backendRoot] });
const tsNodeRel = path.relative(backendRoot, require.resolve('ts-node/dist/bin.js', { paths: [backendRoot] })).replace(/\\/g, '/');

// Spawn nodemon watching only this service's source, shared libs, and .env so unrelated edits do not restart other services
const execCommand = `node ${tsNodeRel} --transpile-only -r tsconfig-paths/register ${entryFile.replace(/\\/g, '/')}`;
const nodemonArgs = [
  nodemonBin,
  '--config',
  'nodemon.json',
  '--watch',
  `apps/${service.name}/src`,
  '--watch',
  'libs',
  '--watch',
  '.env',
  '--exec',
  execCommand,
];

const child = spawn(process.execPath, nodemonArgs, {
  cwd: backendRoot,
  stdio: 'inherit',
  env: process.env,
});

const forwardSignal = (signal) => {
  if (child.killed || !child.pid) return;
  if (process.platform === 'win32') {
    execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], () => {
      process.exit(0);
    });
    return;
  }
  child.kill(signal);
};

process.on('SIGINT', () => forwardSignal('SIGINT'));
process.on('SIGTERM', () => forwardSignal('SIGTERM'));

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
