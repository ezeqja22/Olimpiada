import React from 'react';
import {test,expect,vi,beforeEach} from 'vitest';
import {render,screen,fireEvent} from '@testing-library/react';
import {MemoryRouter,Routes,Route} from 'react-router-dom';
import axios from 'axios';
import EmailVerification from './EmailVerification';
import Signup from './Signup';
import Login from './Login';
import {rememberPendingVerification,finishPendingVerification} from './verificationIntent';
const {loginWithToken,logout}=vi.hoisted(()=>({loginWithToken:vi.fn(),logout:vi.fn()}));
vi.mock('axios',()=>({default:{post:vi.fn()}}));
vi.mock('./context/AuthContext',()=>({useAuth:()=>({loginWithToken,logout})}));
vi.mock('./context/LanguageContext',()=>({useLanguage:()=>({lang:'en'})}));
vi.mock('./components/Layout',()=>({default:({children})=><main>{children}</main>}));
vi.mock('./components/ToastProvider',()=>({useToast:()=>({showToast:vi.fn()})}));
beforeEach(()=>{vi.resetAllMocks();finishPendingVerification('synthetic@example.org');localStorage.clear();sessionStorage.clear();});
function open(state={}){render(<MemoryRouter initialEntries={[{pathname:'/verify-email',state:{email:'synthetic@example.org',redirectTo:'/courses',loginIntentAt:Date.now(),...state}}]}><EmailVerification/></MemoryRouter>);}
async function verify(){fireEvent.change(screen.getByLabelText('Verification code'),{target:{value:'123456'}});fireEvent.click(screen.getByRole('button',{name:'Verify email'}));await screen.findByRole('heading',{name:'Email verified'});}
test('verification refreshes the authenticated user before offering the protected destination',async()=>{
 axios.post.mockResolvedValue({status:200});loginWithToken.mockResolvedValue({id:1});open({token:'synthetic-session'});await verify();
 expect(loginWithToken).toHaveBeenCalledWith('synthetic-session');expect(screen.getByRole('link',{name:'Continue'})).toHaveAttribute('href','/courses');
});
test('verification without a session offers sign in instead of sending users to a protected page',async()=>{
 axios.post.mockResolvedValue({status:200});open();await verify();expect(loginWithToken).not.toHaveBeenCalled();expect(screen.getByRole('link',{name:'Sign in'})).toHaveAttribute('href','/login');
});
test('failed verification retains the code and does not authenticate',async()=>{
 axios.post.mockRejectedValue({response:{data:{detail:'Invalid verification code'}}});open({token:'synthetic-session'});fireEvent.change(screen.getByLabelText('Verification code'),{target:{value:'654321'}});fireEvent.click(screen.getByRole('button',{name:'Verify email'}));
 expect(await screen.findByRole('alert')).toHaveTextContent('Invalid verification code');expect(screen.getByLabelText('Verification code')).toHaveValue('654321');expect(loginWithToken).not.toHaveBeenCalled();
});

function direct(path='/verify-email') {
  render(<MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/verify-email" element={<EmailVerification/>}/>
    <Route path="/signup" element={<Signup/>}/>
    <Route path="/login" element={<Login/>}/>
  </Routes></MemoryRouter>);
}
function fillSignup(){
  fireEvent.change(screen.getByLabelText('Username'),{target:{value:'synthetic'}});
  fireEvent.change(screen.getByLabelText('Email'),{target:{value:'synthetic@example.org'}});
  fireEvent.change(screen.getByLabelText('Password'),{target:{value:'Test-only-password!'}});
  fireEvent.change(screen.getByLabelText("Parent's email"),{target:{value:'parent@example.org'}});
  fireEvent.click(screen.getByRole('button',{name:'Create account'}));
}
test('the verification form is always available on a direct link without navigation state',async()=>{
  direct();
  expect(screen.getByLabelText('Email')).toBeRequired();
  expect(screen.getByLabelText('Verification code')).toBeRequired();
  fireEvent.change(screen.getByLabelText('Email'),{target:{value:'synthetic@example.org'}});
  axios.post.mockResolvedValue({data:{}});
  await verify();
  expect(axios.post).toHaveBeenCalledWith(expect.stringContaining('/auth/verify-email'),{email:'synthetic@example.org',verification_code:'123456'});
});
test('a saved email is restored when the navigation state is lost',async()=>{
  rememberPendingVerification('synthetic@example.org');
  direct();
  expect(screen.getByLabelText('Email')).toHaveValue('synthetic@example.org');
  expect(screen.getByLabelText('Verification code')).toBeVisible();
  axios.post.mockResolvedValue({data:{}});
  await verify();
  expect(sessionStorage.getItem('olimpiada_pending_verification')).toBeNull();
});
test('pasted codes keep leading zeros and ignore formatting; short codes cannot submit',async()=>{
  open();
  const input=screen.getByLabelText('Verification code');
  fireEvent.change(input,{target:{value:'012'}});
  fireEvent.click(screen.getByRole('button',{name:'Verify email'}));
  expect(axios.post).not.toHaveBeenCalled();
  fireEvent.change(input,{target:{value:' 0 1-2 3 4 5 '}});
  expect(input).toHaveValue('012345');
  axios.post.mockResolvedValue({data:{}});
  fireEvent.click(screen.getByRole('button',{name:'Verify email'}));
  await screen.findByRole('heading',{name:'Email verified'});
  expect(axios.post).toHaveBeenCalledWith(expect.stringContaining('/auth/verify-email'),{email:'synthetic@example.org',verification_code:'012345'});
});
test('a failed resend and an expired code keep the form available for recovery',async()=>{
  open();
  axios.post.mockRejectedValueOnce({response:{status:400,data:{detail:'Verification code has expired'}}});
  fireEvent.change(screen.getByLabelText('Verification code'),{target:{value:'123456'}});
  fireEvent.click(screen.getByRole('button',{name:'Verify email'}));
  expect(await screen.findByRole('alert')).toHaveTextContent('Verification code has expired');
  axios.post.mockRejectedValueOnce({response:{status:503,data:{detail:'The email could not be sent. Please try again later.'}}});
  fireEvent.click(screen.getByRole('button',{name:'Send it again'}));
  expect(await screen.findByRole('alert')).toHaveTextContent('The email could not be sent');
  expect(screen.getByLabelText('Verification code')).toHaveValue('123456');
  axios.post.mockResolvedValueOnce({data:{message:'If this account still needs verification, a new code has been sent.'}});
  fireEvent.click(screen.getByRole('button',{name:'Send it again'}));
  expect(await screen.findByRole('status')).toHaveTextContent('a new code has been sent');
  expect(screen.getByLabelText('Verification code')).toHaveValue('');
  expect(axios.post).toHaveBeenLastCalledWith(expect.stringContaining('/auth/send-verification'),{email:'synthetic@example.org'});
});
test('a different signed-in session is never used after direct verification',async()=>{
  localStorage.setItem('token','unrelated-session');
  axios.post.mockResolvedValue({data:{}});
  open();await verify();
  expect(loginWithToken).not.toHaveBeenCalled();
  expect(screen.getByRole('link',{name:'Sign in'})).toHaveAttribute('href','/login');
});
test('a successful verification is not lost when automatic sign-in fails',async()=>{
  axios.post.mockResolvedValue({data:{}});
  loginWithToken.mockRejectedValue(new Error('offline'));
  open({token:'synthetic-session'});await verify();
  expect(screen.getByRole('link',{name:'Sign in'})).toHaveAttribute('href','/login');
});
test('registration opens the real code form and authenticates only after code verification',async()=>{
  direct('/signup');
  axios.post.mockResolvedValueOnce({data:{email:'synthetic@example.org',email_sent:true,access_token:'pending-session'}}).mockResolvedValueOnce({data:{}});
  loginWithToken.mockResolvedValue({id:1,email:'synthetic@example.org'});
  fillSignup();
  expect(await screen.findByLabelText('Verification code')).toBeVisible();
  expect(localStorage.getItem('token')).toBeNull();
  expect(loginWithToken).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Email')).toHaveValue('synthetic@example.org');
  await verify();
  expect(loginWithToken).toHaveBeenCalledWith('pending-session');
});
test('an existing unverified registration recovers directly to code entry',async()=>{
  direct('/signup');
  axios.post.mockRejectedValueOnce({response:{status:400,data:{detail:'This email is waiting for verification. Enter the code we sent, or try again in 15 minutes.'}}});
  fillSignup();
  expect(await screen.findByLabelText('Verification code')).toBeVisible();
  expect(screen.getByLabelText('Email')).toHaveValue('synthetic@example.org');
  expect(loginWithToken).not.toHaveBeenCalled();
});
test('initial delivery failure still opens the code entry and offers resend',async()=>{
  direct('/signup');
  axios.post.mockResolvedValueOnce({data:{email:'synthetic@example.org',email_sent:false}});
  fillSignup();
  expect(await screen.findByRole('alert')).toHaveTextContent('email could not be sent');
  expect(screen.getByLabelText('Verification code')).toBeVisible();
  expect(screen.getByRole('button',{name:'Send it again'})).toBeEnabled();
});
test('signing in with an unverified account opens the code form',async()=>{
  direct('/login');
  axios.post.mockRejectedValueOnce({response:{status:403,data:{detail:'Email not verified. Please check your email for verification code.'}}});
  fireEvent.change(screen.getByLabelText('Email'),{target:{value:'synthetic@example.org'}});
  fireEvent.change(screen.getByLabelText('Password'),{target:{value:'Test-only-password!'}});
  fireEvent.click(screen.getByRole('button',{name:'Sign in'}));
  expect(await screen.findByLabelText('Verification code')).toBeVisible();
  expect(screen.getByLabelText('Email')).toHaveValue('synthetic@example.org');
});

test('changing the email cannot authenticate using the signup token for another account',async()=>{
  rememberPendingVerification('synthetic@example.org','pending-session');
  open({token:'legacy-pending-session'});
  fireEvent.change(screen.getByLabelText('Email'),{target:{value:'another@example.org'}});
  axios.post.mockResolvedValue({data:{}});
  await verify();
  expect(loginWithToken).not.toHaveBeenCalled();
});
