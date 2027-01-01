const {chromium}=require("playwright");
const assert=require("node:assert/strict"),fs=require("node:fs");
const api="http://127.0.0.1:8018",ui="http://127.0.0.1:5178",output="staging/.local-state/learning-browser";
async function json(path,opts){const r=await fetch(api+path,opts);assert.ok(r.ok,path+" "+r.status);return r.json();}
(async()=>{
 fs.mkdirSync(output,{recursive:true});
 const browser=await chromium.launch({headless:true});
 try{
  await json("/__ux/teacher-fixture",{method:"POST"});
  async function login(role,width){
   const creds=await json("/__ux/credentials/"+role);
   const page=await browser.newPage({viewport:{width,height:900}});
   await page.route("https://**",route=>route.abort());
   await page.addInitScript(()=>localStorage.setItem("olimpiada_language","en"));
   await page.goto(ui+"/learning");
   // Visitors read about Learning first; its login brings them back here as members.
   await page.locator("main").getByRole("link",{name:"Log in",exact:true}).click();
   await page.getByLabel("Email",{exact:true}).fill(creds.email);
   await page.locator("input[name=password]").fill(creds.password);
   await page.locator("form button[type=submit]").click();
   await page.getByRole("heading",{name:"Learning hub",exact:true}).waitFor();
   return page;
  }
  const teacher=await login("teacher",1440);
  await teacher.getByRole("button",{name:"Create classroom",exact:true}).click();
  await teacher.getByLabel("Title",{exact:true}).fill("Synthetic math group");
  await teacher.getByLabel("Level",{exact:true}).fill("School");
  await teacher.getByRole("button",{name:"Save",exact:true}).click();
  await teacher.getByRole("heading",{name:"Synthetic math group",exact:true}).waitFor();
  await teacher.getByLabel("Username",{exact:true}).fill("[UX-TEST] student");
  await teacher.getByRole("button",{name:"Invite student",exact:true}).click();
  await teacher.getByRole("status").filter({hasText:"Invitation processed"}).waitFor();
  await teacher.getByRole("button",{name:"Add lesson",exact:true}).click();
  await teacher.getByLabel("Title",{exact:true}).fill("Synthetic lesson");
  await teacher.getByLabel("Publish for students").check();
  await teacher.getByRole("button",{name:"Save",exact:true}).click();
  await teacher.getByRole("heading",{name:"Synthetic lesson",exact:true,level:3}).waitFor();
  await teacher.screenshot({path:output+"/teacher-classroom-desktop.png"});
  const student=await login("student",390);
  await student.getByRole("heading",{name:"Classroom invitations",exact:true}).waitFor();
  assert.equal(await student.getByRole("heading",{name:"Synthetic lesson",exact:true}).count(),0);
  await student.getByRole("button",{name:"Accept",exact:true}).click();
  await student.getByRole("heading",{name:"Synthetic lesson",exact:true,level:3}).waitFor();
  assert.equal(await student.getByRole("button",{name:"Invite student",exact:true}).count(),0);
  await student.getByRole("link",{name:"Calendar",exact:true}).click();
  await student.getByRole("heading",{name:"Academic calendar",exact:true}).waitFor();
  assert.ok(await student.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Mobile horizontal overflow");
  await student.screenshot({path:output+"/student-calendar-mobile.png"});
  await student.getByRole("link",{name:"Classrooms",exact:true}).click();
  await student.getByRole("button",{name:"Open",exact:true}).click();
  await student.getByRole("dialog").waitFor();
  await student.keyboard.press("Escape");
  await student.getByRole("dialog").waitFor({state:"hidden"});
  await student.screenshot({path:output+"/student-classroom-mobile.png"});
  // Exercise the actual bookshelf CSS at phone width with a synthetic catalogue.
  await student.route("**/public/library**", route => route.fulfill({headers:{"Access-Control-Allow-Origin":ui},json:[{id:1,title:"Synthetic algebra book",subject:"Mathematics",kind:"book",level:"Beginner",available:true,page_count:12}]}));
  await student.goto(ui+"/library");
  const spine=student.locator(".bookshelf button").filter({hasText:"Synthetic algebra book"});
  await spine.waitFor();
  assert.equal(await spine.evaluate(el=>getComputedStyle(el).rotate),"none","Mobile book titles must not be upside down");
  assert.equal(await spine.locator("span").evaluate(el=>getComputedStyle(el).direction),"ltr");
  await student.screenshot({path:output+"/library-mobile.png"});
  await teacher.close();await student.close();
  console.log("Authenticated classroom creation, invitation, acceptance, published lesson, mobile calendar and keyboard dismissal passed");
 }finally{
  await browser.close();
  const result=await json("/__ux/cleanup",{method:"POST"});assert.equal(result.remaining,0);
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
