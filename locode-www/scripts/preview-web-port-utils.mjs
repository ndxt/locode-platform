import net from 'node:net';

const PORT_CHECK_HOSTS = ['127.0.0.1', '::1', '::', '0.0.0.0'];

export function resolvePort(value, fallback) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 65535 ? parsed : fallback;
}

export async function canBindPort(port) {
  for (const host of PORT_CHECK_HOSTS) {
    if (!(await canBindPortOnHost(port, host))) {
      return false;
    }
  }
  return true;
}

function canBindPortOnHost(port, host) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', (error) => {
      resolve(error?.code !== 'EADDRINUSE');
    });
    server.once('listening', () => {
      server.close(() => resolve(true));
    });
    server.listen({ port, host });
  });
}

export async function findAvailablePort(startPort) {
  let port = startPort;
  while (!(await canBindPort(port))) {
    port += 1;
  }
  return port;
}
