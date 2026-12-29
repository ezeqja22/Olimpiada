// /sitemap.xml: every page Google may list. New problems and olympiads appear by themselves.
import { PAGES, sitemapXml } from '../src/seo.mjs';

const API = (process.env.REACT_APP_API_URL || 'https://sciencepioneers-production.up.railway.app').replace(/\/$/, '');

async function get(path) {
  const response = await fetch(API + path, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`Backend answered ${response.status}`);
  return response.json();
}

async function allProblems() {
  const problems = [];
  for (let page = 1, pages = 1; page <= pages && page <= 200; page += 1) {
    const data = await get(`/auth/problems/?limit=100&page=${page}`);
    problems.push(...data.problems);
    pages = data.total_pages;
  }
  return problems;
}

export default async function handler(req, res) {
  try {
    const [problems, guides] = await Promise.all([allProblems(), get('/public/olympiads')]);
    const xml = sitemapXml([
      ...Object.keys(PAGES).map(path => ({ path })),
      ...guides.map(guide => ({ path: `/olympiads/${guide.slug}` })),
      ...problems.map(problem => ({ path: `/problem/${problem.id}`, updated: problem.updated_at || problem.created_at })),
    ]);
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=3600');
    return res.status(200).send(xml);
  } catch (error) {
    // A short list would tell Google that pages are gone, so ask it to come back instead.
    console.error('Sitemap not built', error?.message);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Retry-After', '600');
    return res.status(503).send('Sitemap is not available right now.');
  }
}
