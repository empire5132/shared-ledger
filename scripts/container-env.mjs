import { writeFileSync } from 'node:fs';

// Compose reads .dev.vars on the host; secrets are injected only at runtime.
// Write the Worker environment as the unprivileged container user, avoiding
// cross-platform file-ownership problems when bind-mounting a mode-0600 file.
const required = ['APP_ORIGIN', 'EDIT_PASSWORD_HASH', 'SESSION_SECRET'];
for (const key of required) {
  if (!process.env[key]) throw Error(`Missing ${key}. Prepare .dev.vars before starting Compose.`);
}
const keys = [...required, 'SESSION_TTL_DAYS', 'MCP_EDITOR_ID'];
const lines = keys.map(key => `${key}=${JSON.stringify(process.env[key] ?? '')}`);
// The development container never trusts inbound Sites identity headers.
lines.push('SITES_MCP_ENABLED=false');
writeFileSync('.dev.vars', lines.join('\n')+'\n', {mode:0o600});
console.log('Container Worker environment prepared (secret values hidden).');
