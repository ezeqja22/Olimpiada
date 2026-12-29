import React from 'react';
import {beforeEach, expect, test, vi} from 'vitest';
import {render, screen, fireEvent, waitFor} from '@testing-library/react';
import {MemoryRouter, Routes, Route} from 'react-router-dom';
import axios from 'axios';
import {AdminLibrary} from './AdminCatalogues';
import Library from './Library';
const language = vi.hoisted(() => ({lang:'en'}));
const auth = vi.hoisted(() => ({currentUser:{id:1},authLoading:false}));
vi.mock('./context/LanguageContext', () => ({useLanguage: () => language}));
vi.mock('./context/AuthContext', () => ({useAuth: () => auth}));
vi.mock('./components/SitePageIntro', () => ({default: () => null}));
vi.mock('axios', () => ({default:{get:vi.fn(),post:vi.fn(),put:vi.fn()}}));
beforeEach(() => {vi.clearAllMocks();language.lang='en';auth.currentUser={id:1};auth.authLoading=false;localStorage.removeItem('olimpiada.library.view');});

test('English admin form retries a failed catalogue load without losing edits', async () => {
 const lists=()=>axios.get.mock.calls.filter(([url])=>url.endsWith('/library/admin')).length;
 axios.get.mockImplementation(url=>url.endsWith('/limits')?Promise.resolve({data:{book_bytes:50*1024*1024}}):lists()===1?Promise.reject(new Error('offline')):Promise.resolve({data:[]}));
 render(<MemoryRouter><AdminLibrary/></MemoryRouter>);
 expect(await screen.findByRole('alert')).toHaveTextContent('The list could not be loaded.');
 fireEvent.change(screen.getByLabelText('Title'),{target:{value:'Keep this draft'}});
 fireEvent.click(screen.getByRole('button',{name:'Reload list'}));
 await waitFor(()=>expect(lists()).toBe(2));
 expect(screen.getByLabelText('Title')).toHaveValue('Keep this draft');
 expect(screen.getByLabelText(/^PDF file/)).toBeRequired();
 expect(screen.getByText('Up to 50 MB.')).toBeInTheDocument();
});

test('Albanian catalogue editor retains existing field labels', async () => {
 language.lang='sq';axios.get.mockResolvedValue({data:[]});
 render(<MemoryRouter><AdminLibrary/></MemoryRouter>);
 expect(await screen.findByLabelText('Titulli')).toBeInTheDocument();
 expect(screen.getByRole('button',{name:'Ruaj'})).toBeInTheDocument();
});

test('reader zoom is local, retries failed pages and revokes private image URLs', async () => {
 URL.createObjectURL=vi.fn(()=> 'blob:synthetic');URL.revokeObjectURL=vi.fn();
 const doc={id:1,title:'Synthetic training',kind:'training',page_count:2,available:true};
 let fail=true;
 axios.get.mockImplementation(url=>url.endsWith('/public/library')?Promise.resolve({data:[doc]}):fail?Promise.reject(new Error('busy')):Promise.resolve({data:new Blob(['image'])}));
 const view=render(<MemoryRouter initialEntries={['/library/1']}><Routes><Route path='/library/:id' element={<Library/>}/></Routes></MemoryRouter>);
 expect(await screen.findByRole('alert')).toHaveTextContent('The page failed to load.');
 fail=false;fireEvent.click(screen.getByRole('button',{name:'Retry'}));
 const img=await screen.findByRole('img');
 const before=axios.get.mock.calls.length;
 fireEvent.change(screen.getByLabelText('Zoom'),{target:{value:'3'}});
 expect(img).toHaveStyle({width:'300%'});expect(axios.get).toHaveBeenCalledTimes(before);
 view.unmount();expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:synthetic');
});

test('catalogue search and publication filters keep hidden records easy to find',async()=>{
 axios.get.mockResolvedValue({data:[{id:1,title:'Matematikë',subject:'Math',visible:true,available:true},{id:2,title:'Physics draft',subject:'Physics',visible:false,available:true}]});
 render(<MemoryRouter><AdminLibrary/></MemoryRouter>);
 await screen.findByRole('button',{name:/Matematikë/});
 fireEvent.change(screen.getByRole('searchbox',{name:'Search catalogue'}),{target:{value:'matematike'}});
 expect(screen.getByRole('button',{name:/Matematikë/})).toBeInTheDocument();
 expect(screen.queryByRole('button',{name:/Physics draft/})).not.toBeInTheDocument();
 fireEvent.change(screen.getByRole('searchbox',{name:'Search catalogue'}),{target:{value:''}});
 fireEvent.change(screen.getByLabelText('Publication status'),{target:{value:'hidden'}});
 expect(screen.getByRole('button',{name:/Physics draft/})).toBeInTheDocument();
 expect(screen.queryByRole('button',{name:/Matematikë/})).not.toBeInTheDocument();
});

test('library filters by kind, name and book difficulty and ranks only opened books', async()=>{
 const rows=[
   {id:1,title:'MONT',kind:'book',subject:'Math',discipline:'Mix',level:'Advance',available:true,student_click_count:6},
   {id:2,title:'Mathematical Circles',kind:'book',subject:'Math',discipline:'Mix',level:'Beginner',available:true,student_click_count:12},
   {id:3,title:'Çekia 2025',kind:'booklet',subject:'Math',discipline:'Mix',available:true,student_click_count:99}
 ];
 axios.get.mockResolvedValue({data:rows});
 render(<MemoryRouter><Library/></MemoryRouter>);
 await screen.findByRole('heading',{name:'Top 10 most opened books'});
 expect(screen.queryByLabelText('Difficulty')).not.toBeInTheDocument();
 const ranking=screen.getByRole('region',{name:'Top 10 most opened books'});
 expect(ranking.querySelectorAll('li')).toHaveLength(2);
 expect(ranking.querySelector('li')).toHaveTextContent('Mathematical Circles');
 fireEvent.change(screen.getByLabelText('Material type'),{target:{value:'booklet'}});
 expect(screen.getByRole('button',{name:'Çekia 2025'})).toBeInTheDocument();
 expect(screen.queryByLabelText('Difficulty')).not.toBeInTheDocument();
 fireEvent.change(screen.getByLabelText('Search the library'),{target:{value:'ceKia'}});
 expect(screen.getByRole('button',{name:'Çekia 2025'})).toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Clear filters'}));
 fireEvent.change(screen.getByLabelText('Material type'),{target:{value:'book'}});
 fireEvent.change(screen.getByLabelText('Difficulty'),{target:{value:'Advance'}});
 expect(screen.getByRole('status')).toHaveTextContent('1 results');
 fireEvent.change(screen.getByLabelText('Material type'),{target:{value:'booklet'}});
 expect(screen.queryByLabelText('Difficulty')).not.toBeInTheDocument();
 expect(screen.getByRole('status')).toHaveTextContent('1 results');
});
test('admin selects from the three difficulty levels only for books', async()=>{
 axios.get.mockResolvedValue({data:[]});
 render(<MemoryRouter><AdminLibrary/></MemoryRouter>);
 expect(screen.getByLabelText('Difficulty')).toBeRequired();
 fireEvent.change(screen.getByLabelText('Kind'),{target:{value:'booklet'}});
 expect(screen.queryByLabelText('Difficulty')).not.toBeInTheDocument();
 fireEvent.change(screen.getByLabelText('Kind'),{target:{value:'book'}});
 expect(Array.from(screen.getByLabelText('Difficulty').options).map(o=>o.value)).toEqual(['','Beginner','Intermediate','Advance']);
});

test('bookshelf is the default and card view is optional, persisted and respects active filters', async()=>{
 const rows=[
   {id:1,title:'MONT',kind:'book',subject:'Math',discipline:'Mix',level:'Advance',available:true},
   {id:2,title:'Mathematical Circles',kind:'book',subject:'Math',discipline:'Mix',level:'Beginner',available:true},
   {id:3,title:'Çekia 2025',kind:'booklet',subject:'Math',discipline:'Mix',available:true}
 ];
 axios.get.mockResolvedValue({data:rows});
 const first=render(<MemoryRouter><Library/></MemoryRouter>);
 expect(await screen.findByRole('button',{name:'Bookshelf'})).toHaveAttribute('aria-pressed','true');
 expect(screen.getByRole('button',{name:'MONT'})).toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'MONT'}));
 expect(screen.getByRole('link',{name:'Read'})).toHaveAttribute('href','/library/1');
 fireEvent.change(screen.getByLabelText('Material type'),{target:{value:'book'}});
 fireEvent.change(screen.getByLabelText('Difficulty'),{target:{value:'Advance'}});
 fireEvent.click(screen.getByRole('button',{name:'Cards'}));
 expect(screen.getByRole('button',{name:'Cards'})).toHaveAttribute('aria-pressed','true');
 expect(screen.getByRole('link',{name:/MONT/})).toBeInTheDocument();
 expect(screen.queryByRole('link',{name:/Mathematical Circles/})).not.toBeInTheDocument();
 expect(screen.getByLabelText('Difficulty')).toHaveValue('Advance');
 expect(localStorage.getItem('olimpiada.library.view')).toBe('cards');
 first.unmount();
 render(<MemoryRouter><Library/></MemoryRouter>);
 expect(await screen.findByRole('button',{name:'Cards'})).toHaveAttribute('aria-pressed','true');
 fireEvent.click(screen.getByRole('button',{name:'Bookshelf'}));
 expect(screen.getByRole('button',{name:'Bookshelf'})).toHaveAttribute('aria-pressed','true');
 expect(screen.getByRole('button',{name:'Mathematical Circles'})).toBeInTheDocument();
 expect(localStorage.getItem('olimpiada.library.view')).toBe('shelf');
});

test('subject shelves default to mathematics, normalize legacy subjects and keep filters scoped',async()=>{
 const rows=[
  {id:11,title:'Math legacy',kind:'book',subject:'Matematikë',discipline:'Algebra',level:'Beginner',available:true,student_click_count:9},
  {id:12,title:'Math English',kind:'book',subject:'Math',discipline:'Geometry',level:'Advance',available:true},
  {id:13,title:'Algoritme',kind:'book',subject:'Informatikë',discipline:'Programming',level:'Beginner',language:'sq',available:true,student_click_count:3},
  {id:14,title:'Competitive programming',kind:'book',subject:'Computer Science',discipline:'Programming',language:'en',level:'Advance',available:true},
  {id:15,title:'Physics tasks',kind:'booklet',subject:'Physics',discipline:'Mechanics',available:true},
  {id:16,title:'Custom topic',kind:'training',subject:'Economics',discipline:'Microeconomics',available:true}
 ];
 axios.get.mockResolvedValue({data:rows});
 render(<MemoryRouter><Library/></MemoryRouter>);
 expect(await screen.findByRole('button',{name:'Mathematics'})).toHaveAttribute('aria-pressed','true');
 expect(screen.getByRole('button',{name:'Math legacy'})).toBeInTheDocument();
 expect(screen.getByRole('button',{name:'Math English'})).toBeInTheDocument();
 expect(screen.queryByRole('button',{name:'Algoritme'})).not.toBeInTheDocument();
 fireEvent.change(screen.getByLabelText('Search the library'),{target:{value:'Math legacy'}});
 fireEvent.click(screen.getByRole('button',{name:'Computer Science'}));
 expect(screen.getByLabelText('Search the library')).toHaveValue('');
 expect(screen.getByRole('button',{name:'Algoritme'})).toBeInTheDocument();
 expect(screen.getByRole('button',{name:'Competitive programming'})).toBeInTheDocument();
 expect(screen.queryByRole('button',{name:'Math legacy'})).not.toBeInTheDocument();
 expect(screen.getByRole('region',{name:'Top 10 most opened books'})).toHaveTextContent('Algoritme');
 expect(screen.getByRole('region',{name:'Top 10 most opened books'})).not.toHaveTextContent('Math legacy');
 expect(Array.from(screen.getByLabelText('Topic').options).map(o=>o.value)).toEqual(['','Programming']);
 fireEvent.change(screen.getByLabelText('Language'),{target:{value:'sq'}});
 expect(screen.getByRole('button',{name:'Algoritme'})).toBeInTheDocument();
 expect(screen.queryByRole('button',{name:'Competitive programming'})).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Clear filters'}));
 expect(screen.getByRole('button',{name:'Computer Science'})).toHaveAttribute('aria-pressed','true');
 expect(screen.getByRole('button',{name:'Competitive programming'})).toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Geography'}));
 expect(screen.getByText('No materials have been added for this subject yet.')).toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Economics'}));
 expect(screen.getByRole('button',{name:'Custom topic'})).toBeInTheDocument();
});

test('linked resources open the publisher without touching the protected PDF reader',async()=>{
 const row={id:99,title:'Official informatics tasks',subject:'Computer Science',kind:'booklet',discipline:'Programming',language:'sq',available:true,has_file:false,is_external:true};
 const url='https://qsha.gov.al/olimpiadat/';
 axios.get.mockImplementation(path=>Promise.resolve({data:path.endsWith('/source')?{url}:[row]}));
 render(<MemoryRouter initialEntries={['/library/99']}><Routes><Route path='/library/:id' element={<Library/>}/></Routes></MemoryRouter>);
 expect(await screen.findByRole('link',{name:'Open source'})).toHaveAttribute('href',url);
 expect(screen.getByRole('link',{name:'Open source'})).toHaveAttribute('rel','noopener noreferrer');
 expect(screen.getByRole('link',{name:'Back to the library'})).toHaveAttribute('href','/library?subject=Computer%20Science');
 expect(axios.get.mock.calls.some(([url])=>url.includes('/pages/'))).toBe(false);
});

test('admin accepts an online source instead of requiring a PDF',async()=>{
 axios.get.mockResolvedValue({data:[]});
 render(<MemoryRouter><AdminLibrary/></MemoryRouter>);
 const file=screen.getByLabelText(/^PDF file/);
 expect(file).toBeRequired();
 fireEvent.change(screen.getByLabelText(/^Online source link/),{target:{value:'https://qsha.gov.al/olimpiadat/'}});
 expect(file).not.toBeRequired();
 expect(file).toBeDisabled();
 fireEvent.change(screen.getByLabelText(/^Online source link/),{target:{value:''}});
 expect(file).toBeRequired();
});

test('guests see external resource titles but must sign in before getting its source',async()=>{
 auth.currentUser=null;
 axios.get.mockResolvedValue({data:[{id:99,title:'Official informatics tasks',subject:'Computer Science',kind:'booklet',available:true,has_file:false,is_external:true}]});
 render(<MemoryRouter initialEntries={['/library/99']}><Routes><Route path='/library/:id' element={<Library/>}/></Routes></MemoryRouter>);
 expect(await screen.findByRole('link',{name:'Sign in to read'})).toBeInTheDocument();
 expect(screen.queryByRole('link',{name:'Open source'})).not.toBeInTheDocument();
 expect(axios.get.mock.calls.some(([url])=>url.endsWith('/source'))).toBe(false);
});
