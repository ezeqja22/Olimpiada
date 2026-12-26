import React from 'react';
import {beforeEach,test,expect,vi} from 'vitest';
import {render,screen,fireEvent,act} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import axios from 'axios';
import {TeacherApplicationPage,TeacherWorkspace} from './ExperiencePages';
let user={id:1,email:'test@example.org'};
beforeEach(()=>{sessionStorage.clear();axios.post.mockReset();user={id:1,email:'test@example.org'};});
vi.mock('axios',()=>({default:{get:vi.fn(),post:vi.fn()}}));
vi.mock('./context/AuthContext',()=>({useAuth:()=>({currentUser:user})}));
vi.mock('./context/LanguageContext',()=>({useLanguage:()=>({lang:'en'})}));
vi.mock('./components/SitePageIntro',()=>({default:()=>null,useSiteBlock:()=>null}));
test('application read failure does not offer a duplicate application and can retry',async()=>{
 axios.get.mockRejectedValueOnce(new Error('offline'));
 render(<MemoryRouter><TeacherApplicationPage/></MemoryRouter>);
 await screen.findByRole('alert');expect(screen.queryByRole('button',{name:'Send application'})).not.toBeInTheDocument();
 axios.get.mockResolvedValueOnce({data:{status:'pending'}});
 fireEvent.click(screen.getByRole('button',{name:'Try again'}));await screen.findByText('Your application was sent');
 expect(axios.post).not.toHaveBeenCalled();
});

test('grading view ignores an old course response after changing selection',async()=>{
 let resolveOld;
 axios.get.mockImplementation(url=>url.endsWith('/classes')?Promise.resolve({data:[]}):url.endsWith('/courses')?Promise.resolve({data:[{id:1,title:'One'},{id:2,title:'Two'}]}):url.includes('/1/submissions')?new Promise(r=>{resolveOld=r}):Promise.resolve({data:[{attempt_id:22,student_id:2,answers:'Second answer'}]}));
 render(<MemoryRouter><TeacherWorkspace/></MemoryRouter>);
 const buttons=await screen.findAllByRole('button',{name:'View submissions'});
 fireEvent.click(buttons[0]);fireEvent.click(buttons[1]);await screen.findByText(/Second answer/);
 await act(async()=>resolveOld({data:[{attempt_id:11,student_id:1,answers:'Old answer'}]}));
 expect(screen.queryByText(/Old answer/)).not.toBeInTheDocument();expect(screen.getByText(/Second answer/)).toBeInTheDocument();
});

const show=()=>render(<MemoryRouter><TeacherApplicationPage/></MemoryRouter>);
const type=(label,value)=>fireEvent.change(screen.getByLabelText(label),{target:{value}});
test('a visitor learns that an account comes first and is brought back after signing up',()=>{
 user=null;show();
 const steps=screen.getAllByRole('listitem').map(step=>step.textContent);
 expect(steps[0]).toMatch(/^Create a free account/);expect(steps).toHaveLength(5);
 expect(screen.getByRole('link',{name:'Create an account and apply'})).toHaveAttribute('href','/signup');
 expect(screen.queryByRole('button',{name:'Send application'})).not.toBeInTheDocument();
});
test('the form needs a level, keeps unsent answers and sends everything',async()=>{
 axios.get.mockResolvedValue({data:{status:'not_applied'}});
 const {unmount}=show();await screen.findByLabelText('First name');
 type('First name','Ana');type(/^Phone/,'+355 69 123 4567');type('Years of teaching','6');type(/^Link to your CV/,'example.org/ana');
 unmount();show();await screen.findByLabelText('First name');
 expect(screen.getByLabelText('First name')).toHaveValue('Ana');
 const form=screen.getByRole('button',{name:'Send application'}).closest('form');
 fireEvent.submit(form);expect(screen.getByRole('alert')).toHaveTextContent('Choose at least one level');expect(axios.post).not.toHaveBeenCalled();
 fireEvent.click(screen.getByLabelText('Grades 10–12'));
 axios.post.mockResolvedValueOnce({data:{status:'pending',submitted_at:'2026-12-26T10:00:00',answers:{first_name:'Ana',last_name:'Hoxha',subject:'Mathematics',levels:['upper_secondary'],years_teaching:0}}});
 fireEvent.submit(form);await screen.findByText('Your application was sent');
 expect(axios.post.mock.calls[0][1]).toMatchObject({first_name:'Ana',phone:'+355 69 123 4567',years_teaching:6,levels:['upper_secondary'],profile_link:'https://example.org/ana'});
 expect(screen.getByText('Ana Hoxha')).toBeInTheDocument();expect(sessionStorage).toHaveLength(0);
});
test('a rejected applicant sees the reason and corrects the same answers',async()=>{
 axios.get.mockResolvedValue({data:{status:'rejected',review_note:'Add your school',answers:{first_name:'Ana',city:'Tirana',phone:null,levels:null}}});
 show();await screen.findByText('Add your school');
 expect(screen.getByLabelText('City')).toHaveValue('Tirana');expect(screen.getByLabelText(/^Phone/)).toHaveValue('');
});
