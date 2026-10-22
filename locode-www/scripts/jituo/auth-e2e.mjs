// Development verification only: run against an isolated installation with test-only captcha disabled.
// Reads the private bootstrap receipt inside the test container. Never prints passwords, cookies or tokens.
import fs from 'node:fs';

class VerificationFailure extends Error {}

const base = (process.env.LOCODE_E2E_BACKEND_ORIGIN || 'http://backend:8080').replace(/\/+$/, '');
const credentialPath = process.env.LOCODE_E2E_CREDENTIALS_FILE || '/install-state/credentials.json';

function check(value, label) {
  if (!value) throw new VerificationFailure(label);
  console.log(`OK ${label}`);
}

async function request(path, options = {}) {
  const response = await fetch(`${base}/apis${path}`, {
    ...options,
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new VerificationFailure(`HTTP ${response.status} at ${path}`);
  let body;
  try {
    body = await response.json();
  } catch {
    throw new VerificationFailure(`Invalid JSON at ${path}`);
  }
  return { response, body };
}

async function main() {
  const credentials = JSON.parse(fs.readFileSync(credentialPath, 'utf8'));
  check(
    credentials.formatVersion === 1 &&
      ['tenantCode', 'platformLogin', 'tenantLogin', 'platformPassword', 'tenantPassword'].every(
        (key) => typeof credentials[key] === 'string' && credentials[key].length > 0,
      ),
    'valid private installation receipt',
  );
  const config = await request('/sys/auth/loginConfig');
  check(
    config.body.code === 0 && config.body.data?.captchaEnabled === false,
    'isolated test login captcha disabled',
  );

  for (const kind of ['platform', 'tenant']) {
    const topUnit = kind === 'platform' ? 'system' : credentials.tenantCode;
    const login = await request('/sys/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        username: credentials[`${kind}Login`],
        password: credentials[`${kind}Password`],
        topUnit,
      }),
    });
    check(login.body.code === 0, `${kind} administrator login`);
    const cookie = login.response.headers
      .getSetCookie()
      .map((value) => value.split(';')[0])
      .join('; ');
    check(cookie.length > 0, `${kind} session cookie issued`);
    const headers = { cookie };
    const agentBase = process.env.LOCODE_E2E_AGENT_ORIGIN || 'http://agent:3100';
    const agentPath = `${agentBase}/api/agent/runtime/knowledge/bases/options?applicationId=jituo-installation-scope-probe`;
    const anonymousAgent = await fetch(agentPath, { signal: AbortSignal.timeout(15000) });
    check(anonymousAgent.status === 401, `${kind} Agent rejects anonymous identity`);
    const authenticatedAgent = await fetch(agentPath, {
      headers,
      signal: AbortSignal.timeout(15000),
    });
    // The first installation has no business application. A verified user must reach
    // the application-scope guard (403), rather than fail backend identity lookup (401/503).
    check(
      authenticatedAgent.status === 403,
      `${kind} Agent verifies backend session before application authorization`,
    );
    const current = await request('/sys/auth/currentUser', { headers });
    check(
      current.body.code === 0 && current.body.data?.loginName === credentials[`${kind}Login`],
      `${kind} authenticated current user`,
    );
    const power = await request(`/sys/auth/userPower/${topUnit}`, { headers });
    check(
      power.body.code === 0 &&
        power.body.data?.userGroupRoles?.[topUnit]?.roleCode === 'tenantOwner',
      `${kind} tenant owner permissions`,
    );
    const tenants = await request('/sys/auth/userTenants', { headers });
    check(
      tenants.body.code === 0 &&
        Array.isArray(tenants.body.data) &&
        tenants.body.data.some((tenant) => tenant.topUnit === topUnit),
      `${kind} own tenant membership`,
    );
    const administrators = await request(`/sys/tenant/admin/${topUnit}`, { headers });
    check(administrators.body.code === 0, `${kind} protected tenant administration`);
    const system = await request('/sys/tenant/list', { headers });
    check(
      kind === 'platform' ? system.body.code === 0 : system.body.code !== 0,
      `${kind} system administration boundary`,
    );
  }
  console.log(
    'AUTH_E2E_OK: two administrator logins, sessions, memberships and permission boundaries verified.',
  );
}

main().catch((error) => {
  console.error(
    `AUTH_E2E_FAILED: ${error instanceof VerificationFailure ? error.message : 'private file or request operation failed; no credentials logged'}`,
  );
  process.exitCode = 1;
});
