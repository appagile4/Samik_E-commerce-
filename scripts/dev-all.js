'use strict';

const fs = require('fs');
const net = require('net');
const path = require('path');
const dotenv = require('dotenv');
const { SERVICES } = require('./services');

const backendRoot = path.resolve(__dirname, '..');

function loadEnv() {
  const envPath = path.join(backendRoot, '.env');
  if (fs.existsSync(envPath)) {
    return dotenv.parse(fs.readFileSync(envPath, 'utf8'));
  }
  return {};
}

function probePort(host, port, timeoutMs = 350) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (open) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    socket.connect(port, host);
  });
}

function selectServices(args) {
  const filters = args.filter((a) => !a.startsWith('-'));
  if (filters.length === 0) return SERVICES;

  const selected = [];
  for (const filter of filters) {
    const match = SERVICES.find((s) => s.name === filter || s.shortName === filter);
    if (!match) {
      const valid = SERVICES.map((s) => `${s.name}|${s.shortName}`).join(', ');
      console.error(`Unknown service "${filter}". Available: ${valid}`);
      process.exit(1);
    }
    if (!selected.some((s) => s.name === match.name)) {
      selected.push(match);
    }
  }
  return selected;
}

async function runPreflightWarnings(selected, envVars) {
  const redisHost = envVars.REDIS_HOST || '127.0.0.1';
  const redisPort = Number(envVars.REDIS_PORT || 6379);
  const redisUp = await probePort(redisHost, redisPort);
  if (!redisUp) {
    console.warn(`[preflight] WARNING: Redis is not reachable at ${redisHost}:${redisPort}`);
  }

  let rmqHost = '127.0.0.1';
  let rmqPort = 5672;
  if (envVars.RABBITMQ_URL) {
    try {
      const parsed = new URL(envVars.RABBITMQ_URL);
      rmqHost = parsed.hostname || rmqHost;
      rmqPort = Number(parsed.port || rmqPort);
    } catch {
      // Ignore malformed URL here; ConfigModule Joi validation reports full details
    }
  }
  const rmqUp = await probePort(rmqHost, rmqPort);
  if (!rmqUp) {
    console.warn(`[preflight] WARNING: RabbitMQ is not reachable at ${rmqHost}:${rmqPort} (run scripts/setup-local-rabbitmq.ps1 after starting Docker)`);
  }

  for (const svc of selected) {
    const port = Number(envVars[svc.portEnv] || svc.defaultPort);
    const inUse = await probePort('127.0.0.1', port);
    if (inUse) {
      console.warn(`[preflight] WARNING: Port ${port} is already in use before starting ${svc.name} (${svc.portEnv})`);
    }
  }
}

async function main() {
  const envVars = loadEnv();
  const selected = selectServices(process.argv.slice(2));
  await runPreflightWarnings(selected, envVars);

  const { concurrently } = await import('concurrently');
  const devServiceScript = path.join('scripts', 'dev-service.js').replace(/\\/g, '/');

  const commands = selected.map((svc) => ({
    command: `"${process.execPath}" ${devServiceScript} ${svc.name}`,
    name: svc.shortName,
    prefixColor: svc.color,
    cwd: backendRoot,
  }));

  console.log(`Starting ${selected.length} Shopixo backend service(s) with nodemon...`);
  const { result } = concurrently(commands, {
    prefix: 'name',
    padPrefix: true,
    cwd: backendRoot,
    handleInput: false,
    killOthersOn: [],
  });

  await result;
}

main().catch((err) => {
  if (Array.isArray(err)) {
    process.exit(1);
  }
  console.error(err?.message || err);
  process.exit(1);
});
