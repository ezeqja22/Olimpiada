import React from 'react';
import {test,expect,vi,beforeEach} from 'vitest';
import {render,screen,within} from '@testing-library/react';
import {MemoryRouter,Routes,Route} from 'react-router-dom';
import axios from 'axios';
import ProgressPage from './ProgressPage';
vi.mock('axios',()=>({default:{get:vi.fn()}}));
vi.mock('./context/LanguageContext',()=>({useLanguage:()=>({lang:'en'})}));
const work=(id,state,score=null,extra={})=>({id,title:'Work '+id,kind:'homework',subject:'Mathematics',state,score,feedback:score?'Well done':null,due_at:null,submitted_at:['graded','waiting'].includes(state)?`2026-12-0${id}T10:00:00`:null,...extra});
const data={student:{id:2,username:'anna'},viewer:'parent',average:80,subjects:[{subject:'Mathematics',average:80,count:3}],weekly:[{id:1,week_date:'2026-12-07',title:'Primes',state:'waiting',score:null}],
 coursework:[work(1,'graded',70),work(2,'graded',80),work(3,'graded',90),work(4,'waiting'),work(5,'missed'),work(6,'open')]};
const open=(path)=>render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/progress/:studentId?" element={<ProgressPage/>}/></Routes></MemoryRouter>);
beforeEach(()=>vi.clearAllMocks());
test('a parent sees results, what is missing and the weekly challenge',async()=>{
 axios.get.mockResolvedValue({data});open('/progress/2');
 await screen.findByRole('heading',{name:'Progress of anna'});
 expect(axios.get).toHaveBeenCalledWith(expect.stringMatching(/\/experience\/progress\/2$/),expect.anything());
 screen.getByText('The average is 80 out of 100, from 3 graded pieces of work. 1 is waiting for a grade. 1 was not handed in on time.');
 const chart=screen.getByRole('heading',{name:'Scores over time'}).parentElement;
 expect(within(chart).getAllByRole('listitem').map(item=>item.getAttribute('aria-label').split(':')[1].trim().slice(0,2))).toEqual(['70','80','90']);
 screen.getByText('Waiting for a grade');screen.getByText(/waiting for the result/);
});
test('an own page without results invites the student to start',async()=>{
 axios.get.mockResolvedValue({data:{...data,viewer:'self',average:null,subjects:[],coursework:[],weekly:[]}});open('/progress');
 await screen.findByRole('heading',{name:'My progress'});
 expect(axios.get).toHaveBeenCalledWith(expect.stringMatching(/\/experience\/progress$/),expect.anything());
 screen.getByRole('link',{name:'See homework and tests'});expect(screen.queryByText('Scores over time')).not.toBeInTheDocument();
});
test('someone without permission is told why',async()=>{
 axios.get.mockRejectedValue({response:{status:404}});open('/progress/2');
 expect(await screen.findByRole('alert')).toHaveTextContent('You cannot see');
});
