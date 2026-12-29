import React from 'react';
import {test,expect,vi,beforeEach} from 'vitest';
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import axios from 'axios';
import FamilyPage from './FamilyPage';
vi.mock('axios',()=>({default:{get:vi.fn(),post:vi.fn(),delete:vi.fn()}}));
const {confirm}=vi.hoisted(()=>({confirm:vi.fn()}));
vi.mock('./components/ConfirmProvider',()=>({useConfirm:()=>({confirm})}));
vi.mock('./context/LanguageContext',()=>({useLanguage:()=>({lang:'en'})}));
beforeEach(()=>{vi.clearAllMocks();localStorage.setItem('token','isolated-test-token');});
test('family controls preserve separate parent acceptance and student consent',async()=>{
 axios.get.mockImplementation(url=>Promise.resolve({data:url.includes('/student/')?[{id:9,parent_id:3,status:'parent_accepted'},{id:10,parent_id:4,status:'pending'}]:[{id:8,student_id:2,status:'pending'}]}));
 axios.post.mockResolvedValue({data:{}});
 render(<MemoryRouter><FamilyPage/></MemoryRouter>);
 await screen.findByRole('button',{name:'Accept'});
 expect(screen.getAllByRole('button',{name:'Approve'})).toHaveLength(1);
 fireEvent.click(screen.getByRole('button',{name:'Do not approve'}));
 await waitFor(()=>expect(axios.post).toHaveBeenCalledWith(expect.stringContaining('/experience/student/parent-links/9/approve?approve=false'),{},expect.anything()));
 await screen.findByText('Your answer was saved.');
 fireEvent.click(screen.getByRole('button',{name:'Accept'}));
 await waitFor(()=>expect(axios.post).toHaveBeenCalledWith(expect.stringContaining('/experience/parent/links/8/accept'),{},expect.anything()));
});
test('family loading failure offers a real retry without exposing stale invitations',async()=>{
 axios.get.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({data:[]});
 render(<MemoryRouter><FamilyPage/></MemoryRouter>);
 await screen.findByRole('alert');fireEvent.click(screen.getByRole('button',{name:'Try again'}));
 await screen.findByText('My parents');expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});
test('a student invites by email, sends a waiting invitation again and removes a parent only after confirming',async()=>{
 axios.get.mockImplementation(url=>Promise.resolve({data:url.includes('/student/')?[{id:1,parent:'mum@example.org',email:'mum@example.org',email_sent:true,status:'pending'},{id:2,parent:'dad@example.org',email:'dad@example.org',email_sent:true,status:'declined'}]:[]}));
 axios.post.mockResolvedValue({data:{}});axios.delete.mockResolvedValue({data:{}});
 render(<MemoryRouter><FamilyPage/></MemoryRouter>);
 fireEvent.change(await screen.findByLabelText("Parent's email"),{target:{value:'aunt@example.org'}});
 fireEvent.click(screen.getByRole('button',{name:'Invite parent'}));
 await screen.findByText('The invitation was sent to aunt@example.org.');
 expect(axios.post).toHaveBeenCalledWith(expect.stringContaining('/experience/student/parent-invitations'),{email:'aunt@example.org'},expect.anything());
 fireEvent.click(screen.getByRole('button',{name:'Send again'}));
 await screen.findByText('The invitation was sent to mum@example.org.');
 // A parent who declined can be neither removed nor invited again.
 expect(screen.getAllByRole('button',{name:'Remove'})).toHaveLength(1);
 confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
 fireEvent.click(screen.getByRole('button',{name:'Remove'}));await waitFor(()=>expect(confirm).toHaveBeenCalledTimes(1));
 expect(axios.delete).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:'Remove'}));
 await waitFor(()=>expect(axios.delete).toHaveBeenCalledWith(expect.stringContaining('/experience/student/parent-links/1'),expect.anything()));
});
test('a connected parent opens the progress of the child',async()=>{
 axios.get.mockImplementation(url=>Promise.resolve({data:url.includes('/student/')?[]:[{id:8,student_id:2,student:'anna',status:'approved'}]}));
 render(<MemoryRouter><FamilyPage/></MemoryRouter>);
 expect(await screen.findByRole('link',{name:'See progress'})).toHaveAttribute('href','/progress/2');
});
test('a parent who just signed up is told how to connect and is not asked for a parent',async()=>{
 axios.get.mockResolvedValue({data:[]});
 render(<MemoryRouter initialEntries={['/family?view=parent']}><FamilyPage/></MemoryRouter>);
 await screen.findByRole('heading',{name:'My children'});
 expect(screen.getByText(/not connected to a student yet/)).toBeInTheDocument();
 expect(screen.queryByLabelText("Parent's email")).not.toBeInTheDocument();
});
