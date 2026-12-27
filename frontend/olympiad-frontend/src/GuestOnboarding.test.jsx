import React from "react";
import {test,expect,vi,beforeEach} from "vitest";
import {render,screen,fireEvent} from "@testing-library/react";
import {MemoryRouter,Routes,Route,useLocation} from "react-router-dom";
import axios from "axios";
import PublicProblem from "./PublicProblem";
import {educationPayload} from "./EducationFields";
import {rememberSignupPhoto,takeSignupPhoto,validSignupPhoto} from "./signupPhoto";

vi.mock("axios",()=>({default:{get:vi.fn()}}));
vi.mock("./context/LanguageContext",()=>({useLanguage:()=>({lang:"en"})}));
vi.mock("./components/RoutePage",()=>({default:({children})=><main>{children}</main>}));
beforeEach(()=>{vi.clearAllMocks();sessionStorage.clear();});
function Destination(){const {state}=useLocation();return <p>Return to {state.redirectTo}</p>;}
test("visitors see a public statement, and signing in preserves the problem destination",async()=>{
 axios.get.mockResolvedValue({data:{id:4,title:"Public problem",description:"Read the statement",subject:"Mathematics",figures:[],pictures:[]}});
 render(<MemoryRouter initialEntries={["/problem/4"]}><Routes><Route path="/problem/:id" element={<PublicProblem/>}/><Route path="/login" element={<Destination/>}/></Routes></MemoryRouter>);
 expect(await screen.findByText("Read the statement")).toBeInTheDocument();
 expect(axios.get).toHaveBeenCalledWith(expect.stringContaining("/auth/problems/public/4"),expect.anything());
 expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole("link",{name:"Sign in to solve"}));
 expect(screen.getByText("Return to /problem/4")).toBeInTheDocument();
});
test("education payload includes only private school fields and a pending photo stays tied to its email",()=>{
 expect(educationPayload({student_school:"  Test school  ",student_grade:"9",student_city:" Tirana "})).toEqual({student_school:"Test school",student_grade:9,student_city:"Tirana"});
 expect(educationPayload({student_school:"",student_grade:"",student_city:""})).toEqual({student_school:null,student_grade:null,student_city:null});
 const photo=new File(["image"],"avatar.webp",{type:"image/webp"});
 expect(validSignupPhoto(photo)).toBe(true);
 expect(validSignupPhoto(new File(["unsafe"],"x.html",{type:"text/html"}))).toBe(false);
 rememberSignupPhoto("Test@example.org",photo);expect(takeSignupPhoto("other@example.org")).toBeNull();
 rememberSignupPhoto("Test@example.org",photo);expect(takeSignupPhoto("test@example.org")).toBe(photo);
 expect(takeSignupPhoto("test@example.org")).toBeNull();
});
