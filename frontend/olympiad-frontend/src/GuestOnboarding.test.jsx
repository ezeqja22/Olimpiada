import React from "react";
import {test,expect,vi,beforeEach} from "vitest";
import {render,screen} from "@testing-library/react";
import {MemoryRouter,Routes,Route,useLocation} from "react-router-dom";
import ProtectedRoute from "./ProtectedRoute";
import {educationPayload} from "./EducationFields";
import {rememberSignupPhoto,takeSignupPhoto,validSignupPhoto} from "./signupPhoto";

vi.mock("./context/LanguageContext",()=>({useLanguage:()=>({lang:"en"})}));
vi.mock("./context/AuthContext",()=>({useAuth:()=>({currentUser:null,authLoading:false})}));
beforeEach(()=>{vi.clearAllMocks();sessionStorage.clear();});
function Destination(){const {state}=useLocation();return <p>Return to {state.redirectTo}</p>;}
test("a visitor who opens a problem is asked to log in, and then returns to it",()=>{
 render(<MemoryRouter initialEntries={["/problem/4"]}><Routes><Route path="/problem/:id" element={<ProtectedRoute><p>Statement</p></ProtectedRoute>}/><Route path="/login" element={<Destination/>}/></Routes></MemoryRouter>);
 expect(screen.getByText("Return to /problem/4")).toBeInTheDocument();
 expect(screen.queryByText("Statement")).not.toBeInTheDocument();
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
