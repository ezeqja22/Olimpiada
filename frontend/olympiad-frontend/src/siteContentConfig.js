// Registry shared by the site editor and rendered website sections.
// Empty values in storage mean "use the existing translated default".
export const SITE_SECTIONS = [
  {group:"Kreu",key:"hero",label:"Hyrja e kryefaqes",labelEn:"Homepage opening",url:"/homepage",image:true,link:false},
  {group:"Kreu",key:"home_feature_weekly",label:"Rruga: nisja",labelEn:"Route: setting off",url:"/homepage",image:true,link:false},
  {group:"Kreu",key:"home_feature_courses",label:"Rruga: klasa",labelEn:"Route: the classroom",url:"/homepage",image:true,link:false},
  {group:"Kreu",key:"home_feature_support",label:"Suporti në kryefaqe",labelEn:"Support on the homepage",url:"/homepage",image:true,link:false},
  {group:"Kreu",key:"competition",label:"Rruga: skena",labelEn:"Route: the stage",url:"/homepage",image:true,link:false},
  {group:"Kreu",key:"community",label:"Rruga: forumet",labelEn:"Route: the forums",url:"/homepage",image:true,link:false},
  {group:"Kreu",key:"home_mentors",label:"Seancat individuale",labelEn:"Individual sessions",url:"/homepage",image:true,link:false},
  {group:"Kreu",key:"partner",label:"Partneri SPARK",labelEn:"SPARK partner",url:"/homepage",image:true,link:false},
  {group:"Kreu",key:"cta",label:"Ftesa në fund",labelEn:"Closing invitation",url:"/homepage",image:true,link:true},
  {group:"Faqet",key:"page_explore",label:"Eksploro",labelEn:"Explore",url:"/explore",image:true,link:false},
  {group:"Faqet",key:"page_weekly",label:"Problema e javës",labelEn:"Problem of the week",url:"/weekly",image:true,link:false},
  {group:"Faqet",key:"page_forums",label:"Forumet",labelEn:"Forums",url:"/forum-catalog",image:true,link:false},
  {group:"Faqet",key:"page_courses",label:"Materialet dhe testet",labelEn:"Materials and tests",url:"/courses",image:true,link:false},
  {group:"Faqet",key:"page_tutoring",label:"Seancat individuale",labelEn:"Individual sessions",url:"/tutoring",image:true,link:false},
  {group:"Faqet",key:"page_faq",label:"Pyetjet e shpeshta",labelEn:"Frequent questions",url:"/faq",image:true,link:false},
  {group:"Faqet",key:"page_support",label:"Suporti",labelEn:"Support",url:"/support",image:true,link:false},
  {group:"Faqet",key:"page_teacher_application",label:"Aplikimi si mësues",labelEn:"Teacher application",url:"/teacher/apply",image:true,link:false},
];

export const SECTION_DEFAULTS = {
 hero:{"title_sq": "Probleme, zgjidhje dhe diskutime.", "title_en": "Problems, solutions and discussion.", "subtitle_sq": "Ushtro matematikën dhe shkencat me probleme olimpike, materiale mësimore dhe diskutime me nxënës të tjerë.", "subtitle_en": "Practise mathematics and science with olympiad problems, learning materials and discussions with other students."},
 home_feature_weekly:{title_sq:"Nisja",title_en:"Setting off",subtitle_sq:"Një problem i ri çdo javë, me zgjidhje të publikuar pas afatit.",subtitle_en:"A new problem every week, with a solution published after the deadline."},
 home_feature_courses:{title_sq:"Klasa",title_en:"The classroom",subtitle_sq:"Materiale sipas lëndës dhe teste me orar.",subtitle_en:"Materials by subject and scheduled tests."},
 home_feature_support:{title_sq:"Suport",title_en:"Support",subtitle_sq:"Ndihmë e shpejtë kur të duhet.",subtitle_en:"Help when you need it."},
 competition:{title_sq:"Skena",title_en:"The stage",subtitle_sq:"Shiko si zhvillohet çdo olimpiadë dhe si kualifikohesh.",subtitle_en:"See how each olympiad works and how to qualify."},
 community:{title_sq:"Pyet dhe diskuto",title_en:"Ask and discuss",subtitle_sq:"Në forume mund të pyesësh, të shpjegosh dhe të krahasosh zgjidhje.",subtitle_en:"Ask, explain and compare solutions in the forums."},
 home_mentors:{"title_sq": "Seanca individuale", "title_en": "Individual sessions", "subtitle_sq": "Sqaro pyetjet dhe puno me një mësues në lëndën që po studion.", "subtitle_en": "Discuss questions and work with a teacher in the subject you are studying."},
 partner:{"title_sq": "Spark Education", "title_en": "Spark Education", "subtitle_sq": "Partner në edukimin matematikor dhe shkencor.", "subtitle_en": "A partner in mathematics and science education."},
 cta:{"title_sq": "Gjej materialin që të duhet", "title_en": "Find your next learning resource", "subtitle_sq": "Shfleto problemet, materialet dhe diskutimet sipas interesit tënd.", "subtitle_en": "Browse problems, learning materials and discussions at your own pace."},
 page_explore:{title_sq:"Eksploro Olimpiada",title_en:"Explore Olimpiada",subtitle_sq:"Zbulo problemen e javës dhe forumet.",subtitle_en:"Explore the weekly problem and forums."},
 page_weekly:{title_sq:"Problema e Javës",title_en:"Problem of the Week",subtitle_sq:"Çdo të hënë në 08:00 publikohet problemi i ri. Dërgimet mbyllen të dielën në 20:00. Pas vlerësimit dalin 5 më të mirët dhe zgjidhja zyrtare.",subtitle_en:"A new problem every Monday at 08:00. Submissions close Sunday at 20:00. After grading come the top 5 and the official solution."},
 page_forums:{title_sq:"Forumet",title_en:"Forums",subtitle_sq:"Pyet, shpjego dhe krahaso zgjidhje me të tjerët.",subtitle_en:"Ask, explain and compare solutions with others."},
 page_courses:{title_sq:"Materiale, detyra dhe teste",title_en:"Materials, homework and tests",subtitle_sq:"Materialet janë të ndara sipas lëndës. Disa teste kanë kohë të kufizuar.",subtitle_en:"Subject resources and timed tests for focused practice."},
 page_materials:{title_sq:"Burime mësimore",title_en:"Learning resources",subtitle_sq:"Materiale mësimore për përdoruesit e regjistruar.",subtitle_en:"Learning resources for registered users."},
 page_tutoring:{title_sq:"Seanca individuale",title_en:"One-to-one sessions",subtitle_sq:"Zgjidh lëndën dhe mësuesin. Administratori e konfirmon seancën.",subtitle_en:"Request an individual session with a teacher for administrator approval."},
 page_faq:{title_sq:"Pyetje të shpeshta",title_en:"Frequently asked questions",subtitle_sq:"Përgjigje për llogarinë, problemat dhe forumet.",subtitle_en:"Answers about accounts, problems and the forums."},
 page_support:{title_sq:"Jemi këtu për të ndihmuar",title_en:"How can we help?",subtitle_sq:"Na shkruaj për probleme teknike ose materialet.",subtitle_en:"Contact us about technical issues or learning resources."},
 page_teacher_application:{title_sq:"Apliko si mësues",title_en:"Apply as a teacher",subtitle_sq:"Aplikimet shqyrtohen nga administratori. Deri në miratim, nuk ke akses mësuesi.",subtitle_en:"Applications are manually reviewed before teacher access is granted."},
};
export const SITE_CONTENT_KEYS = SITE_SECTIONS.map(section=>section.key);
