// /sitemap.xml: every page Google may list. New olympiads appear by themselves; problems are for members only.
import { PAGES, sitemapXml } from '../src/seo.mjs';

const API = (process.env.REACT_APP_API_URL || 'https://sciencepioneers-production.up.railway.app').replace(/\/$/, '');

export default async function handler(req, res) {
  try {
    const response = await fetch(API + '/public/olympiads', { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error(`Backend answered ${response.status}`);
    const guides = await response.json();
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=3600');
    return res.status(200).send(sitemapXml([...Object.keys(PAGES), ...guides.map(guide => `/olympiads/${guide.slug}`)]));
  } catch (error) {
    // A short list would tell Google that pages are gone, so ask it to come back instead.
    console.error('Sitemap not built', error?.message);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Retry-After', '600');
    return res.status(503).send('Sitemap is not available right now.');
  }
}
