// Registry shared by the site editor and rendered website sections.
// Empty values in storage mean "use the existing translated default".
export const SITE_SECTIONS = [
  {group:"Kreu",key:"hero",label:"Hyrja e kryefaqes",labelEn:"Homepage opening",url:"/homepage",image:true,link:false},
  {group:"Kreu",key:"home_feature_weekly",label:"Problema e javës në kryefaqe",labelEn:"Homepage weekly problem",url:"/homepage",image:true,link:false},
  {group:"Kreu",key:"home_feature_courses",label:"Mësimi në kryefaqe",labelEn:"Homepage learning",url:"/homepage",image:true,link:false},
  {group:"Kreu",key:"home_feature_support",label:"Ndihma në kryefaqe",labelEn:"Support on the homepage",url:"/homepage",image:true,link:false},
  {group:"Kreu",key:"competition",label:"Olimpiadat në kryefaqe",labelEn:"Homepage olympiads",url:"/homepage",image:true,link:false},
  {group:"Kreu",key:"community",label:"Forumet në kryefaqe",labelEn:"Homepage forums",url:"/homepage",image:true,link:false},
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
 hero:{title_sq:"Përgatitu për olimpiada.",title_en:"Prepare for olympiads.",subtitle_sq:"Zgjidh problema olimpike, shfleto materiale mësimore dhe diskuto me nxënës të tjerë që kanë pasion matematikën dhe shkencat.",subtitle_en:"Solve olympiad problems, explore learning resources and discuss ideas with students who share your passion for mathematics and science."},
 home_feature_weekly:{title_sq:"Problema e javës",title_en:"Problem of the week",subtitle_sq:"Çdo të hënë publikohet një problem i ri. Provo ta zgjidhësh dhe shiko zgjidhjen zyrtare pas vlerësimit.",subtitle_en:"A new problem is published every Monday. Give it a try and read the official solution after grading."},
 home_feature_courses:{title_sq:"Mësimi",title_en:"Learning",subtitle_sq:"Përgatitu hap pas hapi me mësues dhe ndiq përparimin tënd.",subtitle_en:"Build your skills step by step with teachers and track your progress."},
 home_feature_support:{title_sq:"Ke nevojë për ndihmë?",title_en:"Need help?",subtitle_sq:"Na shkruaj nëse ke pyetje për platformën, materialet ose llogarinë tënde.",subtitle_en:"Get in touch if you have questions about the platform, its resources or your account."},
 competition:{title_sq:"Olimpiadat",title_en:"Olympiads",subtitle_sq:"Informohu rreth olimpiadave kombëtare dhe ndërkombëtare, si zhvillohen dhe si mund të marrësh pjesë.",subtitle_en:"Learn about national and international olympiads, how they work and how you can take part."},
 community:{title_sq:"Pyet dhe diskuto",title_en:"Ask and discuss",subtitle_sq:"Në forume mund të bësh pyetje, të ndash idetë e tua dhe të krahasosh zgjidhjet me të tjerët.",subtitle_en:"Ask questions, share your ideas and compare solutions with others in the forums."},
 home_mentors:{title_sq:"Seanca individuale",title_en:"Individual sessions",subtitle_sq:"Puno individualisht me një mësues, sqaro pyetjet dhe përqendrohu te temat ku ke nevojë për ndihmë.",subtitle_en:"Work one-to-one with a teacher, ask questions and focus on the topics where you need help."},
 partner:{title_sq:"SPARK Education",title_en:"SPARK Education",subtitle_sq:"Partneri ynë në përgatitjen e nxënësve në matematikë dhe shkenca.",subtitle_en:"Our partner in helping students prepare in mathematics and science."},
 cta:{title_sq:"Gjej materialet e duhura për ty",title_en:"Find the right resources for you",subtitle_sq:"Shfleto problemat, materialet mësimore dhe diskutimet sipas interesave të tua.",subtitle_en:"Explore problems, learning resources and discussions that match your interests."},
 page_explore:{title_sq:"Eksploro Olimpiada",title_en:"Explore Olimpiada",subtitle_sq:"Zbulo problemen e javës dhe forumet.",subtitle_en:"Explore the weekly problem and forums."},
 page_weekly:{title_sq:"Problema e Javës",title_en:"Problem of the Week",subtitle_sq:"Çdo të hënë në 08:00 publikohet problemi i ri. Dërgimet mbyllen të dielën në 20:00. Pas vlerësimit dalin 5 më të mirët dhe zgjidhja zyrtare.",subtitle_en:"A new problem every Monday at 08:00. Submissions close Sunday at 20:00. After grading come the top 5 and the official solution."},
 page_forums:{title_sq:"Forumet",title_en:"Forums",subtitle_sq:"Pyet, shpjego dhe krahaso zgjidhje me të tjerët.",subtitle_en:"Ask, explain and compare solutions with others."},
 page_courses:{title_sq:"Materiale, detyra dhe teste",title_en:"Materials, homework and tests",subtitle_sq:"Materialet janë të ndara sipas lëndës. Disa teste kanë kohë të kufizuar.",subtitle_en:"Subject resources and timed tests for focused practice."},
 page_tutoring:{title_sq:"Seanca individuale",title_en:"One-to-one sessions",subtitle_sq:"Zgjidh lëndën dhe mësuesin. Administratori e konfirmon seancën.",subtitle_en:"Request an individual session with a teacher for administrator approval."},
 page_faq:{title_sq:"Pyetje të shpeshta",title_en:"Frequently asked questions",subtitle_sq:"Përgjigje për llogarinë, problemat dhe forumet.",subtitle_en:"Answers about accounts, problems and the forums."},
 page_support:{title_sq:"Jemi këtu për të ndihmuar",title_en:"How can we help?",subtitle_sq:"Na shkruaj për probleme teknike ose materialet.",subtitle_en:"Contact us about technical issues or learning resources."},
 page_teacher_application:{title_sq:"Apliko si mësues",title_en:"Apply as a teacher",subtitle_sq:"Ndihmo nxënësit që përgatiten për olimpiada. Të duhen një llogari falas dhe një aplikim.",subtitle_en:"Help students who are preparing for olympiads. You need a free account and an application."},
};
export const SITE_CONTENT_KEYS = SITE_SECTIONS.map(section=>section.key);
