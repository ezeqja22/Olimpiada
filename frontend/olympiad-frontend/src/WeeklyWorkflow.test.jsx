import React from 'react';
import { test,expect,vi,beforeEach } from 'vitest';
import { render,screen,fireEvent,waitFor,act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import WeeklyPage,{AdminWeekly} from './WeeklyPage';
vi.mock('./context/LanguageContext',()=>({useLanguage:()=>({lang:'sq'})}));
vi.mock('axios',()=>({default:{get:vi.fn(),post:vi.fn()}}));
vi.mock('./context/AuthContext',()=>({useAuth:()=>({currentUser:{id:1}})}));
vi.mock('./components/SitePageIntro',()=>({default:()=>null}));
vi.mock('./MathRenderer',()=>({default:({text})=><div>{text}</div>}));
beforeEach(()=>vi.clearAllMocks());
test('failed weekly submission keeps the answer and permits retry; pending submission cannot repeat',async()=>{
 axios.get.mockResolvedValue({data:{challenge:{id:1,status:'open',problem:{title:'Test',description:'Question'}}}});
 let reject;axios.post.mockImplementationOnce(()=>new Promise((_,r)=>{reject=r}));
 render(<MemoryRouter><WeeklyPage/></MemoryRouter>);
 const answer=await screen.findByLabelText('Zgjidhja jote');fireEvent.change(answer,{target:{value:'My reasoning'}});
 fireEvent.submit(answer.closest('form'));expect(screen.getByRole('button',{name:'Duke dërguar…'})).toBeDisabled();
 fireEvent.submit(answer.closest('form'));expect(axios.post).toHaveBeenCalledTimes(1);
 await act(async()=>reject(new Error('offline')));
 expect(answer).toHaveValue('My reasoning');expect(screen.getByRole('button',{name:'Dërgo zgjidhjen'})).toBeEnabled();
});
test('changing weekly review never shows submissions from an earlier request',async()=>{
 let resolveOld;
 axios.get.mockImplementation(url=>url.endsWith('/queue')?Promise.resolve({data:[{id:1,week_date:'2026-10-05',status:'closed',problem_title:'First problem'},{id:2,week_date:'2026-10-12',status:'closed',problem_title:'Second problem'}]}):url.includes('/1/submissions')?new Promise(r=>{resolveOld=r}):url.endsWith('/detail')?Promise.resolve({data:{problem:{description:'Statement'},official_solution:'Solution'}}):Promise.resolve({data:[{id:22,answer:'Second week',status:'pending'}]}));
 render(<MemoryRouter><AdminWeekly/></MemoryRouter>);
 fireEvent.click(await screen.findByRole('button',{name:/First problem/}));
 fireEvent.click(screen.getByRole('button',{name:/Second problem/}));await screen.findByText('Second week');
 await act(async()=>resolveOld({data:[{id:11,answer:'Old week',status:'pending'}]}));
 expect(screen.queryByText('Old week')).not.toBeInTheDocument();expect(screen.getByText('Second week')).toBeInTheDocument();
});

const rankings=(week)=>({data:week?{weeks:['2026-10-12','2026-10-05'],rankings:[{rank:1,username:'Student',points:week==='2026-10-05'?8:7}],problem:{title:'Problem '+week,description:'Statement'},official_solution:'Solution '+week}
 :{weeks:['2026-10-12','2026-10-05'],rankings:[{rank:1,username:'Student',points:15}]}});
test('the newest published week, its solution and the overall table show while a new problem is open', async () => {
 axios.get.mockImplementation((url,config)=>Promise.resolve(url.endsWith('/rankings')?rankings(config.params.week)
  :{data:{challenge:{id:2,status:'open',week_date:'2026-10-19',problem:{title:'Test',description:'Question'}}}}));
 render(<MemoryRouter><WeeklyPage/></MemoryRouter>);
 expect(await screen.findByText('15')).toBeInTheDocument();
 expect(await screen.findByText('7')).toBeInTheDocument();
 expect(screen.getByText('Solution 2026-10-12')).toBeInTheDocument();
 fireEvent.change(screen.getByLabelText('Java'),{target:{value:'2026-10-05'}});
 expect(await screen.findByText('8')).toBeInTheDocument();
 expect(screen.getByText('Solution 2026-10-05')).toBeInTheDocument();
});

test('an unscored answer is not saved as 0, while a chosen 0 is', async () => {
 axios.get.mockImplementation(url=>Promise.resolve({data:url.endsWith('/queue')?[{id:1,week_date:'2026-10-05',status:'closed',problem_title:'Reviewed problem'}]:url.endsWith('/detail')?{problem:{description:'Statement'},official_solution:'Solution'}:[{id:5,answer:'Answer',status:'pending',score:null}]}));
 axios.post.mockResolvedValue({data:{}});
 render(<MemoryRouter><AdminWeekly/></MemoryRouter>);
 fireEvent.click(await screen.findByRole('button',{name:/Reviewed problem/}));
 fireEvent.click(await screen.findByRole('button',{name:'Ruaj pikët'}));
 expect(axios.post).not.toHaveBeenCalled();
 fireEvent.change(screen.getByLabelText('Pikët'),{target:{value:'0'}});
 fireEvent.click(screen.getByRole('button',{name:'Ruaj pikët'}));
 await waitFor(()=>expect(axios.post).toHaveBeenCalledWith(expect.stringContaining('/submissions/5/review'),expect.objectContaining({approve:true,score:0}),expect.any(Object)));
});

test('a problem file is previewed before it is scheduled', async () => {
 axios.get.mockResolvedValue({data:[]});
 const weeks=[{week_date:'2027-01-04',title:'Prepared',subject:'Mathematics'}];
 axios.post.mockResolvedValueOnce({data:{scheduled:false,skipped:[],weeks}}).mockResolvedValueOnce({data:{scheduled:true,skipped:[],weeks}});
 render(<MemoryRouter><AdminWeekly/></MemoryRouter>);
 const problems=[{title:'Prepared',subject:'Mathematics',statement:'S',solution:'Z'}];
 const file=new File([JSON.stringify({problems})],'weekly.json',{type:'application/json'});
 file.text=()=>Promise.resolve(JSON.stringify({problems}));
 fireEvent.click(await screen.findByRole('button',{name:'Importo JSON'}));
 fireEvent.change(screen.getByLabelText('Skedari JSON'),{target:{files:[file]}});
 fireEvent.click(await screen.findByRole('button',{name:'Programo 1 javë'}));
 await screen.findByText('U programuan 1 javë.');
 expect(axios.post.mock.calls.map(call=>call[1])).toEqual([{problems,preview:true},{problems,preview:false}]);
});

test('a photographed solution is sent without text, and an oversized file is refused before sending', async () => {
 URL.createObjectURL=vi.fn(()=>'blob:figure');URL.revokeObjectURL=vi.fn();
 axios.get.mockResolvedValue({data:{challenge:{id:3,status:'open',accepts_files:true,problem:{title:'Test',description:'Question',pictures:[{id:9,name:'drawing.png'}]}}}});
 axios.post.mockResolvedValue({data:{status:'pending'}});
 render(<MemoryRouter><WeeklyPage/></MemoryRouter>);
 const input=await screen.findByLabelText('Foto ose PDF e zgjidhjes');
 expect((await screen.findByAltText('Figura 1')).src).toContain('blob:figure');
 expect(axios.get).toHaveBeenCalledWith(expect.stringContaining('/core/weekly/files/9'),expect.objectContaining({responseType:'blob',headers:expect.any(Object)}));
 const photo=new File(['x'],'page.jpg',{type:'image/jpeg'}),large=new File(['x'],'large.pdf',{type:'application/pdf'});
 Object.defineProperty(large,'size',{value:11*1024*1024});
 fireEvent.change(input,{target:{files:[photo,large]}});
 expect(screen.getByText('large.pdf është mbi 10 MB.')).toBeInTheDocument();
 fireEvent.submit(screen.getByLabelText('Zgjidhja jote').closest('form'));
 await screen.findByText('Zgjidhja u dërgua për shqyrtim.');
 const [url,form]=axios.post.mock.calls[0];
 expect(url).toContain('/core/weekly/3/submit-with-files');
 expect(form.getAll('files').map(file=>file.name)).toEqual(['page.jpg']);
 expect(screen.queryByText('page.jpg')).not.toBeInTheDocument();
});
