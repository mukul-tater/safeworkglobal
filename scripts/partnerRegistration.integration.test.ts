import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';

// Run after `lovable auth-session` establishes a temporary admin test session.
// This integration suite is read-only; it never changes users or registrations.
const env = readFileSync('.env','utf8');
const variable = (name: string) => env.match(new RegExp(`${name}=["']?([^"'\\n]+)`))?.[1] || '';
const url = variable('VITE_SUPABASE_URL');
const key = variable('VITE_SUPABASE_PUBLISHABLE_KEY');
const enabled = process.env.RUN_PARTNER_REGISTRATION_INTEGRATION === '1';
const integrationTest = enabled ? test : test.skip;
const saved = enabled ? JSON.parse(readFileSync(`${homedir()}/.cache/lovable-auth/session.json`,'utf8')) : { session: { access_token: '' } };
const session = typeof saved.session === 'string' ? JSON.parse(saved.session) : saved.session;
const headers = { apikey: key, Authorization: `Bearer ${session.access_token}` };
const args = { p_from:'2020-01-01T00:00:00Z',p_to:'2100-01-01T00:00:00Z',p_page_size:1 };
async function report(page = 0) {
  const response = await fetch(`${url}/rest/v1/rpc/admin_partner_registration_report`,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({...args,p_page:page})});
  expect(response.status).toBe(200);
  return response.json();
}
integrationTest('every registered partner counts once, independently of login or page',async () => {
  const response = await fetch(`${url}/rest/v1/partner_profiles?select=user_id`,{method:'HEAD',headers:{...headers,Prefer:'count=exact'}});
  expect(response.status).toBe(200);
  const count = Number(response.headers.get('content-range')?.split('/')[1]);
  expect(Number.isFinite(count)).toBe(true);
  const first = await report();
  expect(first.summary.partners).toBe(count);
  expect(first.total).toBe(count);
  const ids = new Set<string>();
  for(let page=0;page<count;page++) {
    const result = page===0 ? first : await report(page);
    expect(result.summary.partners).toBe(count);
    expect(result.rows.length).toBe(1);
    ids.add(result.rows[0].id);
  }
  expect(ids.size).toBe(count);
  expect((await report()).summary.partners).toBe(count);
});
integrationTest('all-time attributed worker counts use unique worker accounts and include zero counts',async () => {
  const first = await report();
  for(let page=0;page<first.total;page++) {
    const partner = (page===0 ? first : await report(page)).rows[0];
    const response = await fetch(`${url}/rest/v1/rpc/admin_partner_registered_workers`,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({p_partner_id:partner.id,p_page_size:50})});
    expect(response.status).toBe(200);
    const workers = await response.json();
    expect(partner.workers).toBe(workers.total);
    expect(partner.period_workers).toBe(partner.workers);
    expect(new Set(workers.rows.map((w: {user_id:string})=>w.user_id)).size).toBe(workers.rows.length);
    if(workers.total===0) expect(workers.rows).toEqual([]);
  }
});
integrationTest('anonymous callers cannot read private partner registration data',async () => {
  const response = await fetch(`${url}/rest/v1/rpc/admin_partner_registration_report`,{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify(args)});
  expect([401,403]).toContain(response.status);
});
