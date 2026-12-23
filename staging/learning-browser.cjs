const {chromium}=require("playwright");
const assert=require("node:assert/strict"),fs=require("node:fs");
const api="http://127.0.0.1:8018",ui="http://127.0.0.1:5178",output="staging/.local-state/learning-browser";
async function json(path,opts){const r=await fetch(api+path,opts);assert.ok(r.ok,path+" "+r.status);return r.json();}
async function checkIcon(button){
 await button.waitFor({state:"visible"});
 const metrics=await button.evaluate(el=>{const b=el.getBoundingClientRect(),s=el.querySelector("svg")?.getBoundingClientRect();return s&&{dx:Math.abs(b.x+b.width/2-s.x-s.width/2),dy:Math.abs(b.y+b.height/2-s.y-s.height/2),padding:getComputedStyle(el).padding};});
 assert.ok(metrics&&metrics.dx<=1.5&&metrics.dy<=1.5, "Uncentered icon "+JSON.stringify(metrics));
 assert.equal(metrics.padding,"0px");
}
async function checkSelect(select){
 await select.waitFor({state:"visible"});
 const s=await select.evaluate(el=>{const c=getComputedStyle(el);return {appearance:c.appearance,arrow:c.backgroundImage,radius:c.borderRadius,height:el.getBoundingClientRect().height};});
 assert.equal(s.appearance,"none");assert.ok(s.arrow.includes("data:image/svg+xml"));assert.equal(s.radius,"7px");assert.ok(s.height>=40);
}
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
   await page.getByLabel("Email",{exact:true}).fill(creds.email);
   await page.locator("input[name=password]").fill(creds.password);
   await page.locator("form button[type=submit]").click();
   await page.getByRole("heading",{name:"Learning hub",exact:true}).waitFor();
   return page;
  }
  const teacher=await login("teacher",1440);
  await teacher.getByRole("button",{name:"+ Create classroom",exact:true}).click();
  await checkIcon(teacher.getByRole("button",{name:"Close / Mbyll",exact:true}));
  await checkSelect(teacher.getByRole("dialog").locator("select").first());
  await teacher.getByLabel("Title",{exact:true}).fill("Synthetic math group");
  await teacher.getByLabel("Level",{exact:true}).fill("School");
  await teacher.getByRole("button",{name:"Save",exact:true}).click();
  await teacher.getByRole("heading",{name:"Synthetic math group",exact:true}).waitFor();
  await teacher.getByLabel("Username",{exact:true}).fill("[UX-TEST] student");
  await teacher.getByRole("button",{name:"Invite student",exact:true}).click();
  await teacher.getByRole("status").filter({hasText:"Invitation processed"}).waitFor();
  await teacher.getByRole("button",{name:"+ Lesson",exact:true}).click();
  await teacher.getByLabel("Title",{exact:true}).fill("Synthetic lesson");
  await teacher.getByLabel("Publish for students").check();
  await teacher.getByRole("button",{name:"Save",exact:true}).click();
  await teacher.getByRole("heading",{name:"Synthetic lesson",exact:true}).waitFor();
  await teacher.screenshot({path:output+"/teacher-classroom-desktop.png"});
  const student=await login("student",390);
  await student.getByRole("heading",{name:"Classroom invitations",exact:true}).waitFor();
  assert.equal(await student.getByRole("heading",{name:"Synthetic lesson",exact:true}).count(),0);
  await student.getByRole("button",{name:"Accept",exact:true}).click();
  await student.getByRole("heading",{name:"Synthetic lesson",exact:true}).waitFor();
  assert.equal(await student.getByRole("button",{name:"Invite student",exact:true}).count(),0);
  await student.getByRole("link",{name:"Calendar",exact:true}).click();
  await student.getByRole("heading",{name:"Academic calendar",exact:true}).waitFor();
  await checkSelect(student.locator(".lr-root select").first());
  assert.ok(await student.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Mobile horizontal overflow");
  await student.screenshot({path:output+"/student-calendar-mobile.png"});
  await student.getByRole("link",{name:"Classrooms",exact:true}).click();
  await student.getByRole("button",{name:"Open",exact:true}).click();
  await student.getByRole("dialog").waitFor();
  await student.keyboard.press("Escape");
  await student.getByRole("dialog").waitFor({state:"hidden"});
  await student.screenshot({path:output+"/student-classroom-mobile.png"});
  // Exercise the shared search component and its body-portal modal at desktop and mobile sizes.
  for(const width of [1440,390]){
   await teacher.setViewportSize({width,height:900});
   await teacher.goto(ui+"/feed");
   const field=teacher.locator(".searchbar-input");
   await field.fill("algebra");
   const wrapper=teacher.locator(".searchbar-input-wrap");
   const focus=await wrapper.evaluate(el=>{const c=getComputedStyle(el);return {style:c.outlineStyle,width:c.outlineWidth,focused:el.matches(":focus-within")};});
   assert.equal(focus.focused,true);assert.equal(focus.style,"solid");assert.equal(focus.width,"2px");
   await checkIcon(teacher.getByRole("button",{name:"Clear search",exact:true}));
   await teacher.screenshot({path:output+"/search-focused-"+width+".png"});
   await teacher.getByRole("button",{name:"Clear search",exact:true}).click();
   assert.equal(await field.inputValue(),"");
   await teacher.getByRole("button",{name:"Advanced",exact:true}).click();
   const close=teacher.getByRole("button",{name:"Close advanced search",exact:true});
   await checkIcon(close);
   await teacher.screenshot({path:output+"/advanced-search-"+width+".png"});
   await close.click();await close.waitFor({state:"hidden"});
  }
  await teacher.close();await student.close();
  console.log("Authenticated classroom creation, invitation, acceptance, published lesson, mobile calendar and keyboard dismissal passed");
 }finally{
  await browser.close();
  const result=await json("/__ux/cleanup",{method:"POST"});assert.equal(result.remaining,0);
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
