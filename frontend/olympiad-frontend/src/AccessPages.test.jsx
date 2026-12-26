import React from 'react';
import { test, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import { Tutoring } from './AccessPages';
const language=vi.hoisted(()=>({lang:'sq'}));
vi.mock('./context/LanguageContext',()=>({useLanguage:()=>language}));
vi.mock('axios',()=>({default:{get:vi.fn(),post:vi.fn()}}));
vi.mock('./components/SitePageIntro',()=>({default:()=>null}));
vi.mock('./components/SectionIntro',()=>({default:()=>null}));
test('choosing a tutor sets subject and teacher in one action, and changing subject clears the teacher',async()=>{
 axios.get.mockResolvedValue({data:[{teacher_id:7,teacher:'Test Tutor',subject:'Mathematics'},{teacher_id:8,teacher:'Other Tutor',subject:'Physics'}]});
 render(<MemoryRouter><Tutoring/></MemoryRouter>);
 fireEvent.click(await screen.findByRole('button',{name:/Test Tutor/}));
 await waitFor(()=>expect(screen.getByLabelText('Mësuesi')).toHaveValue('7'));
 expect(screen.getByLabelText('Lënda')).toHaveDisplayValue('Matematikë');
 expect(screen.getByRole('button',{name:'Dërgo kërkesën'})).toBeEnabled();
 fireEvent.change(screen.getByLabelText('Lënda'),{target:{value:'Physics'}});
 expect(screen.getByLabelText('Mësuesi')).toHaveValue('');
 expect(screen.getByRole('button',{name:/Other Tutor/})).toBeInTheDocument();
 expect(screen.queryByRole('button',{name:/Test Tutor/})).not.toBeInTheDocument();
});
test('tutoring offers English labels',async()=>{
 language.lang='en';
 try {
  axios.get.mockResolvedValue({data:[]});
  render(<MemoryRouter><Tutoring/></MemoryRouter>);
  expect(await screen.findByLabelText('Subject')).toBeInTheDocument();
  expect(screen.getByRole('button',{name:'Send request'})).toBeDisabled();
 } finally {language.lang='sq';}
});
