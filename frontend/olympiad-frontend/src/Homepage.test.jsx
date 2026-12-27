import React from 'react';
import { beforeEach, test, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import Homepage from './Homepage';
import { LanguageProvider, LanguageSwitch } from './context/LanguageContext';
import { SITE_SECTIONS } from './siteContentConfig';
vi.mock('axios', () => ({ default: { get: vi.fn() } }));
vi.mock('./components/Header', () => ({ default: () => <LanguageSwitch /> }));
const auth = vi.hoisted(() => ({ currentUser: null, authLoading: false }));
vi.mock('./context/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('./hooks/useSiteSettings', () => ({ useSiteSettings: () => ({ siteSettings: { site_name: 'Olimpiada' } }) }));
beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); Object.assign(auth, { currentUser: null, authLoading: false }); axios.get.mockResolvedValue({data: {}}); });
const mount = () => render(<MemoryRouter><LanguageProvider><Homepage /></LanguageProvider></MemoryRouter>);
test('homepage has real learning destinations and no founder section', async () => {
  mount();
  expect(screen.getByRole('link', {name: /Shfleto problemet/})).toHaveAttribute('href', '/feed');
  expect(screen.getByRole('link', {name: 'Fillo mësimin'})).toHaveAttribute('href', '/learning');
  expect(screen.getByRole('link', {name: 'Matematikë'})).toHaveAttribute('href', '/subject/mathematics');
  expect(screen.getByRole('link', {name:'Vizito SPARK Education'})).toHaveAttribute('href','https://sparkeducation.al/');
  expect(screen.queryByRole('heading',{name:'Çfarë po ndodh në Olimpiada.al?'})).not.toBeInTheDocument();
  expect(screen.queryByText('Klevisa Zeqja')).not.toBeInTheDocument();
  expect(screen.queryByText('Enio Zeqja')).not.toBeInTheDocument();
  expect(SITE_SECTIONS.some(s => s.key.startsWith('home_founder'))).toBe(false);
  await waitFor(() => expect(axios.get).toHaveBeenCalledTimes(2));
});
test('saved bilingual CMS copy, images and CTA destination override defaults', async () => {
  axios.get.mockImplementation(url => Promise.resolve({data: url.endsWith('/content') ? {
    hero: {title_sq:'Titull i ruajtur',title_en:'Saved title',image_url:'/hero.jpg'},
    competition: {title_sq:'Gara e ruajtur',image_url:'/competition.jpg'},
    cta: {title_sq:'Materialet tona',button_url:'/courses'},
  } : []}));
  mount();
  expect(await screen.findByRole('heading', {name:'Titull i ruajtur'})).toBeInTheDocument();
  expect(document.querySelector('img[src="/hero.jpg"]')).not.toBeNull();
  expect(document.querySelector('img[src="/competition.jpg"]')).not.toBeNull();
  expect(screen.getByRole('link', {name:/Eksploro platformën/})).toHaveAttribute('href','/courses');
  fireEvent.click(screen.getByRole('button', {name:/English/}));
  expect(screen.getByRole('heading', {level:1})).toHaveTextContent('Saved title');
});
test('content service failure leaves usable navigation and default content', async () => {
  axios.get.mockRejectedValue(new Error('offline'));
  mount();
  await waitFor(() => expect(axios.get).toHaveBeenCalledTimes(2));
  expect(screen.getByRole('heading', {level:1})).toHaveTextContent('Probleme, zgjidhje dhe diskutime.');
  expect(screen.getByRole('link', {name:/Kontakto suportin/})).toHaveAttribute('href','/support');
});
test('a member gets their own homepage, and never the visitors\' one while the session is checked', async () => {
  localStorage.setItem('token', 'x');
  auth.authLoading = true;
  const { rerender } = mount();
  expect(screen.queryByRole('heading', {level:1})).not.toBeInTheDocument();
  Object.assign(auth, { currentUser: {id:1, username:'arta'}, authLoading: false });
  rerender(<MemoryRouter><LanguageProvider><React.Suspense fallback={null}><Homepage /></React.Suspense></LanguageProvider></MemoryRouter>);
  expect(await screen.findByRole('heading', {level:1})).toHaveTextContent('Përshëndetje, arta');
});

