import React from 'react';
import {test,expect,vi,beforeEach} from 'vitest';
import {render,screen,fireEvent} from '@testing-library/react';
import {MemoryRouter,Routes,Route,useLocation} from 'react-router-dom';
import axios from 'axios';
import Signup from './Signup';
const {logout}=vi.hoisted(()=>({logout:vi.fn()}));
vi.mock('axios',()=>({default:{post:vi.fn()}}));
vi.mock('./context/AuthContext',()=>({useAuth:()=>{React.useState(null);return {logout};}}));
vi.mock('./context/LanguageContext',()=>({useLanguage:()=>({lang:'en'})}));
vi.mock('./components/Layout',()=>({default:({children})=><main>{children}</main>}));
vi.mock('./components/ToastProvider',()=>({useToast:()=>({showToast:vi.fn()})}));
beforeEach(()=>{vi.clearAllMocks();localStorage.clear();});
function Destination(){const location=useLocation();return <h1>Verify {location.state.email}</h1>;}
test('registration calls hooks only during render and preserves notification consent',async()=>{
 axios.post.mockResolvedValue({data:{}});
 render(<MemoryRouter initialEntries={['/signup']}><Routes><Route path="/signup" element={<Signup/>}/><Route path="/verify-email" element={<Destination/>}/></Routes></MemoryRouter>);
 fireEvent.change(screen.getByLabelText('Username'),{target:{value:'synthetic'}});fireEvent.change(screen.getByLabelText('Email'),{target:{value:'synthetic@example.org'}});fireEvent.change(screen.getByLabelText('Password'),{target:{value:'test-only-password'}});
 fireEvent.change(screen.getByLabelText("Parent's email"),{target:{value:'parent@example.org'}});
 fireEvent.click(screen.getByRole('checkbox',{name:'Email about likes, comments and follows'}));fireEvent.click(screen.getByRole('button',{name:'Create account'}));
 await screen.findByRole('heading',{name:'Verify synthetic@example.org'});
 expect(logout).toHaveBeenCalledTimes(1);expect(axios.post).toHaveBeenCalledWith(expect.stringContaining('/auth/register'),expect.objectContaining({email_notifications:true,marketing_emails:false,parent_email:"parent@example.org"}));
});
function Verified(){const {state}=useLocation();return <h1>Next {state.redirectTo}</h1>;}
const page=(state)=><MemoryRouter initialEntries={[{pathname:'/signup',state}]}><Routes><Route path="/signup" element={<Signup/>}/><Route path="/verify-email" element={<Verified/>}/></Routes></MemoryRouter>;
const fill=(name)=>{for(const [label,value] of [['Username',name],['Email',name+'@example.org'],['Password','test-only-password']])fireEvent.change(screen.getByLabelText(label),{target:{value}});};
test('students are the default and must give a parent email',()=>{
 render(page());
 expect(screen.getByRole('radio',{name:'Student'})).toBeChecked();
 expect(screen.getByLabelText("Parent's email")).toBeRequired();
});
test.each([['Teacher','teacher','/teacher/apply'],['Parent','parent','/family?view=parent']])('%s signs up without a parent email or school details',async(name,type,next)=>{
 axios.post.mockResolvedValue({data:{}});
 render(page());
 fireEvent.change(screen.getByLabelText("Parent's email"),{target:{value:'left-behind@example.org'}});
 fireEvent.click(screen.getByRole('radio',{name}));
 expect(screen.queryByLabelText("Parent's email")).not.toBeInTheDocument();
 expect(screen.queryByLabelText('Grade')).not.toBeInTheDocument();
 fill('adult');fireEvent.click(screen.getByRole('button',{name:'Create account'}));
 await screen.findByRole('heading',{name:'Next '+next});
 const sent=axios.post.mock.calls[0][1];
 expect(sent.account_type).toBe(type);
 expect(sent).not.toHaveProperty('parent_email');expect(sent).not.toHaveProperty('student_grade');
});
test('coming from the teacher application chooses teacher',()=>{
 render(page({redirectTo:'/teacher/apply',loginIntentAt:Date.now()}));
 expect(screen.getByRole('radio',{name:'Teacher'})).toBeChecked();
});
test('the parent email must differ from the student email',async()=>{
 render(<MemoryRouter initialEntries={['/signup']}><Signup/></MemoryRouter>);
 fireEvent.change(screen.getByLabelText('Username'),{target:{value:'studenttest'}});
 fireEvent.change(screen.getByLabelText('Email'),{target:{value:'studenttest@example.org'}});
 fireEvent.change(screen.getByLabelText('Password'),{target:{value:'test-only-password'}});
 fireEvent.change(screen.getByLabelText("Parent's email"),{target:{value:'StudentTest@example.org'}});
 fireEvent.click(screen.getByRole('button',{name:'Create account'}));
 expect(await screen.findByRole('alert')).toHaveTextContent("Enter your parent's email, not your own.");
 expect(axios.post).not.toHaveBeenCalled();
});

test('student registration includes school, grade and city and the profile photo is optional',async()=>{
 axios.post.mockResolvedValue({data:{}});
 render(<MemoryRouter initialEntries={['/signup']}><Routes><Route path="/signup" element={<Signup/>}/><Route path="/verify-email" element={<Destination/>}/></Routes></MemoryRouter>);
 fireEvent.change(screen.getByLabelText('Username'),{target:{value:'studenttest'}});
 fireEvent.change(screen.getByLabelText('Email'),{target:{value:'studenttest@example.org'}});
 fireEvent.change(screen.getByLabelText('Password'),{target:{value:'test-only-password'}});
 fireEvent.change(screen.getByLabelText('School'),{target:{value:'Example school'}});
 fireEvent.change(screen.getByLabelText('Grade'),{target:{value:'9'}});
 fireEvent.change(screen.getByLabelText('City'),{target:{value:'Tirana'}});
 expect(screen.getByLabelText('Profile photo (optional)')).not.toBeRequired();
 fireEvent.change(screen.getByLabelText("Parent's email"),{target:{value:'mum@example.org'}});
 fireEvent.click(screen.getByRole('button',{name:'Create account'}));
 await screen.findByRole('heading',{name:'Verify studenttest@example.org'});
 expect(axios.post).toHaveBeenCalledWith(expect.stringContaining('/auth/register'),expect.objectContaining({parent_email:'mum@example.org',student_school:'Example school',student_grade:9,student_city:'Tirana'}));
});
