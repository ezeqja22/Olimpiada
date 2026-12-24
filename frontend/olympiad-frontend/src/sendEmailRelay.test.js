// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const { sendMail, createTransport } = vi.hoisted(() => {
  const sendMail = vi.fn();
  return { sendMail, createTransport: vi.fn(() => ({ sendMail })) };
});
vi.mock('nodemailer', () => ({ default: { createTransport } }));
import handler from '../api/send-email.mjs';

const secret = 'test-only-relay-secret-of-enough-length';
const message = { to: 'member@example.com', subject: 'Code', html: '<p>123456</p>' };

async function call({ method = 'POST', authorization = `Bearer ${secret}`, body = message } = {}) {
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; },
    status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } };
  await handler({ method, headers: { authorization }, body }, res);
  return res;
}

beforeEach(() => {
  vi.clearAllMocks();
  sendMail.mockResolvedValue({});
  vi.stubEnv('EMAIL_RELAY_SECRET', secret);
  vi.stubEnv('GMAIL_USER', 'site@example.com');
  vi.stubEnv('GMAIL_APP_PASSWORD', 'abcd efgh ijkl mnop');
});
afterEach(() => vi.unstubAllEnvs());

test('sends one message from the site account', async () => {
  expect((await call()).code).toBe(200);
  expect(createTransport.mock.calls[0][0].auth).toEqual({ user: 'site@example.com', pass: 'abcdefghijklmnop' });
  expect(sendMail).toHaveBeenCalledWith({ from: { name: 'Olimpiada', address: 'site@example.com' }, ...message });
});

test.each([undefined, '', 'Bearer wrong', secret])('refuses a caller without the secret: %s', async authorization => {
  // `undefined` would fall back to the default, so pass null for a missing header.
  expect((await call({ authorization: authorization ?? null })).code).toBe(401);
  expect(sendMail).not.toHaveBeenCalled();
});

test.each(['EMAIL_RELAY_SECRET', 'GMAIL_USER', 'GMAIL_APP_PASSWORD'])('stays closed while %s is missing', async name => {
  vi.stubEnv(name, '');
  expect((await call({ authorization: 'Bearer ' })).code).toBe(503);
  expect(sendMail).not.toHaveBeenCalled();
});

test('stays closed when the secret is too short', async () => {
  vi.stubEnv('EMAIL_RELAY_SECRET', 'short');
  expect((await call({ authorization: 'Bearer short' })).code).toBe(503);
});

test.each([
  null, {}, { ...message, to: 'a@example.com, b@example.com' }, { ...message, to: ['a@example.com'] },
  { ...message, to: 'not-an-address' }, { ...message, subject: '' }, { ...message, html: 5 },
])('refuses an invalid message: %j', async body => {
  expect((await call({ body })).code).toBe(400);
  expect(sendMail).not.toHaveBeenCalled();
});

test('only accepts POST', async () => {
  expect((await call({ method: 'GET' })).code).toBe(405);
});

test('reports a refusal without logging the address', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  sendMail.mockRejectedValue(Object.assign(new Error('member@example.com refused'), { code: 'EAUTH', responseCode: 535 }));
  expect((await call()).code).toBe(502);
  expect(JSON.stringify(log.mock.calls)).not.toContain('member@example.com');
  log.mockRestore();
});
