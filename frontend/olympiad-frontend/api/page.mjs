// Sends /problem/:id and /olympiads/:slug with their own title and description already in the page,
// so Google, WhatsApp and Facebook can read them. The app itself then starts as usual.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { markMissing, olympiadHead, problemHead, renderHead } from '../src/seo.mjs';

const API = (process.env.REACT_APP_API_URL || 'https://sciencepioneers-production.up.railway.app').replace(/\/$/, '');
let shell;

async function get(path) {
  const response = await fetch(API + path, { signal: AbortSignal.timeout(4000) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Backend answered ${response.status}`);
  return response.json();
}

/** The page's title and description, or null if there is no such public page. */
async function findHead({ kind, id }) {
  if (kind === 'problem' && /^\d{1,9}$/.test(id)) {
    const problem = await get(`/auth/problems/public/${id}`);
    return problem && problemHead(problem);
  }
  if (kind === 'olympiad' && /^[a-z0-9-]{1,120}$/.test(id)) {
    const guide = (await get('/public/olympiads') || []).find(row => row.slug === id);
    return guide ? olympiadHead(guide) : null;
  }
  return null;
}

export default async function handler(req, res) {
  shell ??= await readFile(join(process.cwd(), 'dist/index.html'), 'utf8');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  let head;
  try {
    head = await findHead(req.query);
  } catch (error) {
    // The page still works without its own title, so never block the reader on this.
    console.error('Page title not loaded', error?.message);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(shell);
  }
  res.setHeader('Cache-Control', `public, max-age=0, s-maxage=${head ? 600 : 60}`);
  // Members can still open their own forum's problems here: the app loads with either status.
  return head ? res.status(200).send(renderHead(shell, head)) : res.status(404).send(markMissing(shell));
}
