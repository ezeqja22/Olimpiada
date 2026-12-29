"""Original training exercises, not quotations from official contest papers."""
import json
from pathlib import Path

catalogue={}
def group(title,*items):
    assert len(items)==5,(title,len(items))
    return {"title":title,"items":[s.replace("§","$") for s in items]}
def put(slug,level,groups,sources=(),kind="problems"):
    assert len(groups)==4
    prompts=[x for g in groups for x in g["items"]]
    assert len(prompts)==len(set(prompts))==20,slug
    catalogue[slug]={"level":level,"kind":kind,"groups":groups,
       "archives":[{"title":t,"url":u} for t,u in sources]}

QS=("Tezat dhe skemat 2025–2026","https://qsha.gov.al/olimpiada-2025-2026/")
IM=("Arkivi zyrtar IMO","https://www.imo-official.org/problems/")
EG=("Edicionet dhe problemat EGMO","https://www.egmo.org/egmos/")
JB=("Teza JBMO 2026","https://jbmo2026.ssmr.ro/wp-content/uploads/2026/06/English_JBMO2026.pdf")
KA=("KAMO 2026 – teza VII–VIII","https://kms-ks.org/wp-content/uploads/2026/09/KAMO-2026-Klasa-VII-VIII.pdf")
KAS=("KAMO 2026 – zgjidhjet VII–VIII","https://kms-ks.org/wp-content/uploads/2026/09/KAMO-2026-Klasa-VII-VIII-Zgjidhjet.pdf")
EMC=("Problemat dhe zgjidhjet EMC","https://emc.mnm.hr/competition/problems/")
IOI=("Problemat, testet dhe zgjidhjet IOI 2024","https://ioinformatics.org/page/ioi-2024/59")
PH=("Arkivi i problemave IPhO","https://www.ipho-new.org/documentations/")
IJS=("Tezat dhe zgjidhjet IJSO","https://ijsoweb.org/downloads")
AI=("Detyrat zyrtare IOAI 2024","https://ioai-official.org/2024-tasks/")
HP=("Modelet zyrtare HIPPO","https://hippo-thecontest.org/sample-papers/")
NEO=("Pyetje model NEO","https://neoscience.org/sample_questions/")
BE=("Shembuj detyrash Bebras","https://www.bebras.org/task-examples")
MB=("Problemat IMBT 2026","https://imbt.si/competition.html")
IGO=("Broshura IGO 2017 – problema dhe zgjidhje","https://www.rl.kyiv.ua/wp-content/uploads/2017/09/4th_IGO_Problems-and-Solutions.pdf")

def senior(k):
    p=[5,7,11,13,17,19,23,29,31][k]
    n=6+k; a=2+k
    return [
    group("Algjebër dhe pabarazi",
      rf"Për numra pozitivë §x,y,z§ me §xyz=1§, vërteto se §\frac{{x^{a}}}{{1+x^{a}}}+\frac{{y^{a}}}{{1+y^{a}}}+\frac{{z^{a}}}{{1+z^{a}}}\ge1§. A mund të arrihet barazia?",
      rf"Gjej minimumin e §\frac{{x^2}}{{y+{a}z}}+\frac{{y^2}}{{z+{a}x}}+\frac{{z^2}}{{x+{a}y}}§ për §x,y,z>0§ dhe §x+y+z={3*a}§.",
      rf"Gjej të gjithë polinomet reale §P§ me §P(x+1)-P(x)={a}x^2+1§ dhe §P(0)=0§.",
      rf"Funksioni §f:\mathbb R\to\mathbb R§ plotëson §f(x+y)+f(x-y)=2f(x)+2f(y)§ dhe §f(1)={a}§. Vërteto §f(r)={a}r^2§ për çdo racional §r§. Çfarë kushti shtesë do të mjaftonte për çdo real?",
      rf"Le të jenë §x_1,\ldots,x_{{{n}}}>0§ me §\prod x_i=1§. Vërteto §\prod(1+x_i)\ge 2^{{{n}}}§. Përcakto barazinë; përgjithëso për §\prod(1+t x_i)§, §t>0§."),
    group("Teori numrash",
      rf"Gjej të gjitha çiftet e numrave të plotë pozitivë §(x,y)§ me §x^2-y^2={p*p}§. Përgjithëso për katrorin e një primi tek.",
      rf"Vërteto se për çdo numër të plotë §m§, §m^{p}-m§ plotpjesëtohet me §{p}§. Shpjego pse rezultati nuk vlen për çdo modul të përbërë.",
      rf"Gjej të gjithë numrat e plotë pozitivë §n§ për të cilët §n+{a}§ pjesëton §n^2+{a*a+1}§. Arsyeto pse lista është e plotë.",
      rf"Vërteto se nga §{n+1}§ numra të ndryshëm të bashkësisë §\{{1,2,\ldots,{2*n}\}}§ dy janë të tillë që njëri pjesëton tjetrin. Ndërto një bashkësi maksimale ku kjo nuk ndodh.",
      rf"Për primin §p={p}§, provo se midis mbetjeve jozero modulo §p§ ka saktësisht §(p-1)/2§ katrorë. Kur produkti i dy jokatrorëve është katror?"),
    group("Gjeometri sintetike",
      rf"Në trekëndëshin §ABC§, §D,E,F§ janë meset e brinjëve, ndërsa §O§ është qendra e rrethit të jashtëshkruar. Vërteto se rrethi i §DEF§ ka rreze sa gjysma e rrezes së §ABC§; nëse kjo e fundit është §{a}§, llogarit sipërfaqen.",
      rf"Në trekëndëshin akut §ABC§, tangjentet në §B,C§ takohen në §T§ dhe §AT§ pret §BC§ në §D§. Vërteto se nëse §AB:AC={a}:{a+1}§, atëherë §BD:DC={a*a}:{(a+1)**2}§.",
      rf"Në katërkëndëshin ciklik konveks §ABCD§, diagonalet priten në §P§. Nëse §PA={a}§, §PC={a+3}§, §PB={a+1}§, gjej §PD§. Vërteto formulën e përgjithshme me ngjashmëri.",
      rf"Në trekëndëshin me brinjë §AB={a+3}§, §AC={a+4}§, §BC={a+5}§, rrethi i brendashkruar prek §BC§ në §U§. Gjej §BU,CU§ dhe vërteto formulën për gjatësitë e tangjenteve.",
      rf"Në trekëndëshin akut §ABC§ me §\angle A={45+k}^\circ§, lartësitë nga §B,C§ takohen në §H§. Gjej §\angle BHC§ dhe provo se pasqyrimi i §H§ ndaj §BC§ shtrihet në rrethin e §ABC§."),
    group("Kombinatorikë dhe strategji",
      rf"Në një graf të thjeshtë me §{n}§ kulme vërteto se dy kulme kanë shkallë të barabartë. Përshkruaj grafet me saktësisht §{n-1}§ vlera të ndryshme shkallësh.",
      rf"Në tabelën §{2*n}\times{2*n}§ hiqen dy qoshe përballë. Provo se mbulimi me domino §1\times2§ është i pamundur. A mjafton numri çift i qelizave për mbulim në përgjithësi?",
      rf"Në rreth vendosen §{2*n+1}§ pika të kuqe ose blu. Provo se ekziston çift fqinjësh me të njëjtën ngjyrë dhe karakterizo konfigurimet kur ka saktësisht një çift të tillë.",
      rf"Nga §{n}§ numra të plotë provo se ekziston një nënbashkësi jo e zbrazët, shuma e së cilës pjesëtohet me §{n}§, duke përdorur shumat prefikse.",
      rf"Në turne me §{n}§ lojtarë pa barazime, provo se lojtarët mund të renditen që secili, përveç të fundit, të ketë mundur pasardhësin. Jep provë me induksion.")
    ]
def junior(k):
    p=[7,11,13,17,19][k]; a=k+3; n=k+6
    return [
    group("Algjebër",
      rf"Nëse §x+y={2*a+5}§ dhe §xy={a*(a+5)}§, gjej §x^2+y^2§ pa gjetur fillimisht §x,y§.",
      rf"Gjej të gjithë numrat realë §x§ për të cilët §(x-{a})^2=({a+2})^2§.",
      rf"Tre numra natyrorë të njëpasnjëshëm kanë shumën §{3*n+3}§. Gjej prodhimin e tyre.",
      rf"Për §x,y>0§ me §x+y={2*a+2}§, vërteto §xy\le {(a+1)**2}§.",
      rf"Vërteto se §(m+{a})^2-(m-{a})^2§ është shumëfish i §{4*a}§ për çdo §m§ të plotë."),
    group("Teori numrash",
      rf"Gjej mbetjen e §{a+2}^{{{n+9}}}§ kur pjesëtohet me §{p}§. Trego ciklin e fuqive.",
      rf"Gjej të gjitha çiftet §(x,y)§ të numrave natyrorë me §(x+1)(y+1)={2*p}§.",
      rf"Gjej shifrën e fundit të §1^{{{n}}}+2^{{{n}}}+\cdots+10^{{{n}}}§.",
      rf"Sa numra nga 1 deri në §{30*n}§ plotpjesëtohen me 3 ose 5, por jo me të dy?",
      rf"Trego se §n(n+1)(n+2)§ plotpjesëtohet me 6 për çdo të plotë §n§; gjej shembull kur nuk pjesëtohet me §{p}§."),
    group("Gjeometri",
      rf"Në trekëndëshin izoscel §ABC§, §AB=AC§ dhe §\angle A={40+2*k}^\circ§. Gjej këndet në bazë dhe vërteto se lartësia nga §A§ është edhe mesore.",
      rf"Drejtkëndëshi ka perimetër §{6*a+4}§ dhe brinjën e gjatë §{2*a+2}§. Gjej sipërfaqen dhe diagonalen.",
      rf"Trekëndëshi ka brinjë §{a+2}, {a+3}, {a+4}§. Gjej perimetrin. Provo se segmentet e mesit formojnë katër trekëndësha kongruentë.",
      rf"Në trekëndëshin kënddrejtë me katete §{3*a}§ dhe §{4*a}§, gjej lartësinë mbi hipotenuzë.",
      "Në një rreth, dy korda kanë gjatësi të barabartë. Provo me kongruencë se distancat e tyre nga qendra janë të barabarta."),
    group("Kombinatorikë dhe logjikë",
      rf"Sa fjalë me gjatësi 3 formohen nga §{n}§ shkronja të ndryshme, pa përsëritje?",
      rf"Në qese ka §{a}§ topa të kuq, §{a+3}§ blu dhe §{a+1}§ të gjelbër. Sa topa duhen nxjerrë pa parë për të siguruar dy, përkatësisht tre, me të njëjtën ngjyrë?",
      rf"Sa rrugë nga §(0,0)§ në §({a},3)§ ka kur lëvizet vetëm një hap djathtas ose lart?",
      rf"A mund të ndahen numrat §1,2,\ldots,{2*n}§ në dy grupe me shuma të barabarta? Jep një ndarje ose provo pamundësinë.",
      rf"Dy lojtarë heqin me radhë 1 ose 2 gurë nga §{2*n+1}§ gurë; fiton ai që heq të fundit. Përcakto strategjinë fituese.")
    ]
def geometry():
    return [
    group("Kënde dhe rrethe",
     r"Në trekëndëshin akut §ABC§ lartësitë nga §B,C§ kanë këmbë §E,F§. Provo se §BCEF§ është ciklik dhe §EF§ paralel me tangjenten në §A§ të rrethit të §ABC§.",
     r"Dy kordha §AB,CD§ priten në §P§. Provo §PA\cdot PB=PC\cdot PD§ me ngjashmëri.",
     r"Në trekëndëshin §ABC§, §X\in AB,Y\in AC§ me §AX\cdot AB=AY\cdot AC§. Për pika të ndryshme provo se §B,C,X,Y§ janë ciklike.",
     r"Tangjentet në §A,B§ të një rrethi takohen në §T§. Provo se §OT§ përgjysmon §\angle ATB§ dhe është pingule me §AB§.",
     r"Në katërkëndëshin ciklik §ABCD§ provo §\angle CAD=\angle CBD§ (kënde të orientuara). Jep edhe kushtin e anasjelltë."),
    group("Ngjashmëri dhe raporte",
     r"Përgjysmorja e §\angle A§ në trekëndëshin §ABC§ pret §BC§ në §D§. Provo §BD/DC=AB/AC§ duke krahasuar sipërfaqet.",
     r"Në trekëndëshin §ABC§, §D§ është mesi i §BC§. Provo §AB^2+AC^2=2(AD^2+BD^2)§ me një ndërtim pingul.",
     r"Rrethi i brendashkruar prek §AB,BC,CA§ në §F,D,E§. Shpreh §AF,BD,CE§ me brinjët.",
     r"Në trekëndëshin §ABC§, §D\in BC,E\in CA,F\in AB§. Provo kushtin e Ceva-s për bashkëprerjen duke krahasuar sipërfaqet.",
     r"Diagonalet e trapezit §ABCD§ (§AB\parallel CD§) priten në §P§. Provo §AP/PC=BP/PD=AB/CD§."),
    group("Qendra dhe konfigurime",
     r"Në trekëndëshin akut §ABC§ me ortoqendër §H§, provo se reflektimet e §H§ ndaj brinjëve shtrihen në rrethin e jashtëshkruar.",
     r"Në trekëndëshin jo barabrinjës me qendra §O,H,G§ (qendra e rrethit, ortoqendra dhe rëndesa), provo kolinearitetin dhe §GH=2GO§.",
     r"Incentri §I§ i trekëndëshit §ABC§ plotëson §\angle BIC=90^\circ+\frac12\angle A§. Provo dhe gjej analogët.",
     r"Dy rrethe priten në §A,B§. Një drejtëz nëpër §A§ i pret përsëri në §P,Q§. Provo se këndi i orientuar §PBQ§ nuk varet nga drejtëza.",
     "Provo se rrethi nëpër meset e brinjëve të një trekëndëshi akut kalon edhe nga këmbët e tri lartësive."),
    group("Ndërtime dhe vërtetime",
     r"Jepet segmenti §BC§ dhe këndet §\beta,\gamma>0§, §\beta+\gamma<180^\circ§. Ndërto trekëndëshin me kënde §B=\beta,C=\gamma§; provo kur është unik.",
     r"Tangjentja në §A§ e rrethit të §ABC§ pret drejtëzën §BC§ jashtë segmentit në §T§. Provo §TB\cdot TC=TA^2§.",
     "Provo se meset e brinjëve të një katërkëndëshi konveks formojnë paralelogram. Kur është drejtkëndësh? Kur është romb?",
     r"Në trekëndëshin §ABC§, §M,N§ janë meset e §AB,AC§. Një drejtëz nëpër §M§ paralel me §BC§ takon §AC§ në §X§. Provo §X=N§ pa përdorur koordinata.",
     r"Në trekëndëshin §ABC§ me §AB\ne AC§, përgjysmoret e brendshme dhe të jashtme në §A§ presin §BC§ në §D,E§. Provo §BD/DC=BE/CE§ me gjatësi pozitive.")
    ]
for slug,k,level,archives in [
 ("imo",7,"Senior – aftësi bazë dhe vërtetime përgatitore",(IM,)),("bmo",5,"Senior – probleme me vërtetim",()),("egmo",4,"Senior – probleme me vërtetim",(EG,)),
 ("emo",6,"Senior – probleme me vërtetim",()),("emc",3,"Senior – praktikë me vërtetim",(EMC,)),("imbt",2,"Beteja matematike – diskutoni dhe mbroni provën",(MB,)),
 ("imsc",1,"Përgatitje për kamp – vërtetime",(IM,)),("okm",0,"Gjimnaz – praktikë kombëtare",(QS,)),("omk-kosove",8,"Niveli kombëtar – praktikë",())]:
    put(slug,level,senior(k),archives)
for slug,k,level,archives in [
 ("jbmo",4,"Junior – përgatitje për vërtetime",(JB,)),("kamo",3,"Klasa VII–IX – arsyetim dhe përgjigje të shkurtra",(KA,KAS)),
 ("fest-matematika-7",0,"Klasa VII – model orientues",()),("qkf-durres-matematike",1,"Cikli nëntëvjeçar – model orientues",()),
 ("kangaroo-albania",2,"Klasa VII–VIII – model orientues me përgjigje të shkurtra",())]:
    put(slug,level,junior(k),archives)
put("igo","Gjeometri – nga metodat themelore te vërtetimi",geometry(),(IGO,))

def pack(title,body):
    return group(title,*[s.strip() for s in body.strip().split("|")])

def physics(k):
    return [
    group("Mekanikë", f"Një trup me masë {2+k} kg niset nga qetësia në një plan 30° pa fërkim. Gjej shpejtësinë pas 3 s dhe energjinë kinetike.", f"Një top hidhet vertikalisht me shpejtësi {15+5*k} m/s. Gjej lartësinë maksimale dhe kohën e fluturimit (g=10 m/s²).", f"Dy masa {2+k} kg dhe 5 kg lidhen me fije mbi një rrotull ideale. Gjej nxitimin dhe tensionin.", f"Një trup {1+k} kg godet një trup 3 kg në qetësi me 6 m/s; pas goditjes ngjiten. Gjej shpejtësinë dhe energjinë e humbur.", f"Një satelit lëviz në rreth me rreze {2+k}R nga qendra e Tokës. Nxirr raportin e periodës me atë të një sateliti në rrezen R."),
    group("Termodinamikë", f"Përziej {100+50*k} g ujë 80°C me 200 g ujë 20°C, pa humbje nxehtësie. Gjej temperaturën.", "Një mol gaz ideal zgjerohet izotermikisht nga V në 3V në 300 K. Nxirr punën, nxehtësinë dhe ndryshimin e energjisë së brendshme.", f"Sa energji duhet për të ngrohur {1+k} kg ujë nga 10 në 60°C? Përdor c=4200 J/(kg·K).", "Dy mure identike izolimi vendosen në seri. Krahasoni fluksin termik me një mur të vetëm kur ndryshimi i temperaturës mbetet i njëjtë.", "Një motor merr 800 J nga burimi i nxehtë dhe lëshon 500 J te burimi i ftohtë. Llogarit punën dhe rendimentin."),
    group("Elektricitet dhe optikë", f"Tre rezistenca 2 Ω, {4+k} Ω dhe 6 Ω lidhen paralelisht me 12 V. Gjej rrymën e përgjithshme.", "Një kondensator 20 μF karikohet në 10 V dhe shkëputet nga burimi; dyfishohet largësia e pllakave. Krahaso tensionin dhe energjinë.", f"Një thjerrëz konvergjente f={10+5*k} cm ka objekt 3f larg. Gjej pozicionin dhe zmadhimin e figurës.", "Një rreze kalon nga uji (n=4/3) në ajër. Gjej këndin kritik dhe shpjego reflektimin e plotë.", "Një tel me rezistencë R shtrihet deri në dyfishin e gjatësisë me vëllim konstant. Gjej rezistencën e re."),
    group("Eksperiment dhe analizë", "Projekto matjen e g nga periodat e një lavjerrësi për disa gjatësi. Çfarë grafiku duhet vizatuar?", f"Një matës tregon {4+k}.20 ± 0.05 cm për diametrin e sferës. Vlerëso pasigurinë relative të vëllimit.", "Matjet e një rezistence japin (1 V,0.2 A), (2 V,0.4 A), (4 V,0.79 A). Vlerëso R dhe kontrollo ligjin e Ohmit.", "Ndërto një metodë për të gjetur dendësinë e një trupi të parregullt pa e dëmtuar. Si reduktohet gabimi?", "Një objekt ftohet nga 80°C në 50°C për 10 min në dhomë 20°C. Sipas ligjit të ftohjes së Njutonit, parashiko temperaturën pas 20 min.")]
put("ok-fizike","Gjimnaz – model kombëtar përgatitor",physics(0),(QS,))
put("ipho","Gjimnaz – teori dhe analizë eksperimentale, nivel përgatitor",physics(2),(PH,))
put("ok-biologji","Gjimnaz – biologji",[
pack("Qeliza dhe metabolizëm","Shpjego rolin e mitokondrive dhe parashiko çfarë ndodh kur mungon oksigjeni.|Përshkruaj si ndryshon një qelizë bimore në tretësirë hipertonike.|Një reaksion enzimatik ngadalësohet mbi 55°C. Propozo një shpjegim dhe kontroll eksperimental.|Krahaso transportin aktiv me difuzionin e lehtësuar.|Si ndryshon ritmi i fotosintezës kur vetëm drita bëhet faktor kufizues?"),
pack("Gjenetikë","Për Aa × Aa gjej raportet gjenotipike e fenotipike me dominim të plotë.|Nga AaBb × aabb, gjej probabilitetin e pasardhësit aabb me gjene të pavarura.|Përshkruaj ndryshimet mes mitozës dhe mejozës dhe rolin e crossing-over.|Një familje ka dy prindër të shëndetshëm dhe fëmijë me tipar recesiv autosomal. Çfarë kupton për gjenotipet?|Në një popullatë Hardy–Weinberg, frekuenca aa është 0.09. Gjej frekuencën e heterozigotëve."),
pack("Fiziologji","Shpjego shkëmbimin e gazeve në alveola dhe rolin e gradientit.|Përshkruaj përgjigjen hormonale pas ngritjes së glukozës në gjak.|Shpjego filtrimin dhe ripërthithjen në nefron.|Pse rriten pulsi dhe frymëmarrja gjatë aktivitetit fizik?|Si përgjigjet bima ndaj dritës së njëanshme?"),
pack("Ekologji dhe eksperimente","Në një zinxhir me 10000 kJ te prodhuesit dhe kalim 10%, vlerëso energjinë te konsumatori i tretë.|Shpjego përzgjedhjen natyrore në një popullatë bakteresh me rezistencë.|Projekto eksperiment për ndikimin e dritës te mbirja.|Përshkruaj një mënyrë të matjes së biodiversitetit në dy habitate.|Dy popullata rriten me norma të ndryshme nën kufizim ushqimor. Propozo grafik dhe interpretim.")],(QS,))
put("ok-kimi","Gjimnaz – kimi",[
pack("Stekiometri","Barazo Al + O₂ → Al₂O₃.|Gjej masën e CO₂ nga djegia e plotë e 16 g CH₄.|Për 0.25 mol NaCl të tretur në 500 mL, gjej përqendrimin molar.|Reagojnë 2 mol H₂ dhe 2 mol O₂; gjej reaktantin kufizues dhe molët e ujit.|Një përbërje ka 40% C, 6.7% H dhe 53.3% O. Gjej formulën empirike."),
pack("Strukturë dhe lidhje","Shkruaj konfigurimin elektronik të Mg dhe Mg²⁺.|Krahaso formën dhe polaritetin e CO₂ dhe H₂O.|Shpjego ndryshimin e pikave të vlimit të etanolit dhe eterit dimetilik.|Rendit Na, Mg dhe Cl sipas elektronegativitetit.|Përcakto numrin e oksidimit të Mn në KMnO₄."),
pack("Ekuilibër dhe tretësira","Gjej pH e HCl 0.001 M.|Sa mL NaOH 0.1 M neutralizojnë 25 mL H₂SO₄ 0.1 M?|Për N₂ + 3H₂ ⇌ 2NH₃, analizo ndryshimin e presionit.|Shpjego efektin e katalizatorit në shpejtësi dhe ekuilibër.|Parashiko precipitatin kur përzihen AgNO₃ dhe NaCl."),
pack("Kimi organike dhe laborator","Shkruaj izomerët strukturorë të C₄H₁₀.|Shpjego esterifikimin e etanolit me acid acetik dhe shkruaj ekuacionin.|Projekto një titrim acid-bazë me kontroll të pasigurisë.|Si mund të ndash një përzierje rëre, kripe dhe uji?|Përcakto rendimentin kur priten 12 g produkt dhe merren 9 g.")],(QS,))

def algorithms(k):
    m=10**(4+k)
    return [
    group("Struktura të dhënash dhe kërkim",f"Jepen n≤{m} numra të plotë. Kthe numrin e çifteve i<j me aᵢ+aⱼ=S; trajto dublikatat.",f"Jepen n≤{m} intervale [l,r]. Gjej numrin maksimal që mbivendosen në një pikë (skajet përfshihen).","Për një tekst të gjatë dhe q pyetje [l,r], kthe numrin e zanoreve në çdo nënvarg me O(1) për pyetje pas përpunimit.","Jepen n pikë në vijë; zgjidh k të tilla që distanca minimale ndërmjet çdo dysheje të jetë sa më e madhe. Jep algoritmin dhe provën.","Implemento një radhë me prioritet me operacionet shto, hiq minimumin dhe ndrysho prioritetin. Jep kompleksitetet."),
    group("Grafet", "Graf i papeshuar me n kulme, m brinjë. Kthe distancat dhe një rrugë më të shkurtër nga s.","Graf i drejtuar: gjej nëse ka cikël; në mungesë të tij kthe një rend topologjik.","Graf i peshëzuar me kosto jonegative: kthe distancën minimale s→t dhe rrugën; trajto t të paarritshëm.","Jepen lidhje që shtohen gradualisht. Pas çdo lidhjeje kthe numrin e komponentëve të lidhur.","Në një pemë me n kulme me peshë njësi gjej diametrin dhe dy skajet. Provo algoritmin."),
    group("Programim dinamik", "Jepen monedha me vlera pozitive dhe shuma S≤100000. Gjej numrin minimal të monedhave ose -1, me përdorim të pakufizuar.","Jepen n numra; gjej gjatësinë e nënvargut rritës jo domosdoshmërisht të njëpasnjëshëm në O(n log n).","Në rrjetë n×m me qeliza të bllokuara, numëro rrugët nga (1,1) në (n,m) duke lëvizur poshtë/djathtas modulo 1000000007.","Jepen n objekte me peshë dhe vlerë, kapacitet W≤10000. Gjej vlerën maksimale duke marrë çdo objekt maksimumi një herë.","Dy vargje me gjatësi ≤1000: gjej gjatësinë e nënvargut të përbashkët më të gjatë jo të njëpasnjëshëm."),
    group("Strategji dhe algoritme",f"Jepen n≤{m} çifte (afat,kohëzgjatje), çdo punë bëhet një herë. Gjej numrin maksimal të punëve të përfunduara brenda afatit individual.","Jepen n numra jonegativë dhe S; gjej segmentin më të shkurtër të njëpasnjëshëm me shumë ≥S ose -1.","Jepen n intervale gjysmë të hapura. Gjej numrin minimal të sallave për t'i zhvilluar pa përplasje.","Jepen n numra pozitivë. Për shumë pyetje [l,r] kthe GCD-në e segmentit duke përdorur një strukturë statike.","Testo një algoritëm që gjen maksimumin në një varg. Ndërto raste kufitare për n=1, dublikatat, numrat negativë dhe kufirin e madhësisë.")]
for slug,k,lev,arc in [("ok-informatike",0,"Gjimnaz – algoritme përgatitore",(QS,)),("ioi",2,"Algoritme – përgatitje, jo simulim i plotë IOI",(IOI,)),("boi",1,"Gjimnaz – algoritme dhe prova korrektësie",())]:
    put(slug,lev,algorithms(k),arc)

def ict(k):
    return [
    group("Logjikë",f"Një robot niset në (0,0), ecën {3+k} hapa lindje, 2 veri, 1 perëndim. Ku përfundon?","Tre kuti mbajnë etiketat A, B dhe C, të gjitha të gabuara. Kutia A përmban B. Përcakto dy të tjerat.","Një kod shifror përdor 0–9, ka 3 shifra dhe nuk lejon përsëritje. Sa kode ka nëse mund të fillojë me 0?","Një varg ka rregullin: dyfisho dhe shto 1. Gjej tre termat pas 2.","Katër nxënës duan të kalojnë një urë me një elektrik dore, maksimumi dy njëherësh. Kohët janë 1,2,7,10 minuta. Gjej kohën minimale."),
    group("Algoritme", "Përshkruaj me hapa si gjen maksimumin në një listë.","Sa krahasime duhen në rastin më të keq për kërkim në 16 elemente të renditura me përgjysmim?","Ekzekuto ciklin: nis x=1 dhe përsërit x=2x+1 katër herë. Çfarë afishon?","Jepen kapacitetet e 5 kutive. Si kontrollon nëse ekziston një kuti me kapacitet të paktën X?","Një program numëron elementet çift. Testoje me listat bosh, vetëm tek, vetëm çift dhe me numra negativë."),
    group("Të dhëna dhe përfaqësim",f"Shndërro {19+k} nga dhjetor në binar.","Sa ngjyra mund të kodohen me 6 bita?","Një figurë 10×10 përdor 8 bita për piksel. Sa bajte zë pa kompresim?","Ndërto një pemë vendimmarrjeje që dallon katrorin, drejtkëndëshin jokatror dhe trekëndëshin.","Në një tabelë notash me kolonat emër, lëndë, pikë, përshkruaj si gjen mesataren për një lëndë."),
    group("Zgjidhje digjitale", "Përshkruaj si do të klasifikoje emailet sipas dërguesit dhe datës pa humbur të dhënat.","Një faqe kërkon fjalëkalimin përmes një emaili të dyshimtë. Identifiko tri shenja dhe përshkruaj veprimin e sigurt.","Krijo formulën e një tabele llogaritëse për mesataren e pesë pikëve dhe kontrollin e pragut 50.","Një rrjet rrugësh lidh A-B, A-C, B-D, C-D dhe D-E. Gjej rrugën me më pak brinjë nga A në E.","Propozo rregulla për të planifikuar një orar me tre lëndë dhe dy salla pa përplasje.")]
put("qkf-durres-une-dhe-kompjuteri","Cikli nëntëvjeçar – arsyetim kompjuterik",ict(0))
put("bebras-kosove","Mendim kompjuterik – model orientues",ict(3),(BE,))
put("ioai","Gjimnaz – bazat e AI dhe eksperimente",[
pack("Të dhëna dhe metrika","Një klasifikues ka TP=72, FP=18, FN=8, TN=102. Gjej accuracy, precision, recall dhe F1.|Një dataset ka 95% klasë negative. Pse accuracy 95% mund të jetë mashtruese?|Ndaj 1000 shembuj në 70% train, 15% validation, 15% test. Shpjego pse testi mbahet i paprekur.|Identifiko rrjedhjen e të dhënave kur shkallëzimi llogaritet përpara ndarjes train/test.|Propozo metrikë dhe ndarje të shtresëzuar për një problem me tri klasa të pabalancuara."),
pack("Modele dhe optimizim","Jepen pikat (0,1), (1,3), (2,5). Gjej regresionin linear të saktë.|Për y=3 dhe parashikim 2.4, gjej humbjen kuadratike dhe derivatin kundrejt parashikimit.|Shpjego overfitting me grafikun e gabimit në train dhe validation.|Për peshën w=2, gradientin 0.5 dhe learning rate 0.1, gjej peshën pas një hapi.|Shpjego si k-NN ndryshon kur k rritet dhe si do ta zgjidhje k."),
pack("Gjuhë dhe pamje","Ndërto një vektor bag-of-words për dy fjali të shkurtra dhe krahaso ngjashmërinë.|Për një imazh 28×28 me 1 kanal, sa elemente ka hyrja e sheshuar?|Shpjego pse augmentimi duhet aplikuar vetëm në trajnimin e një klasifikuesi imazhesh.|Në një detektues objektesh, dy drejtkëndësha me sipërfaqe 20 dhe 30 kanë prerje 10. Gjej IoU.|Propozo mënyrë për të testuar modelin e gjuhës me fjali që kanë të njëjtin kuptim, por fjalë të ndryshme."),
pack("Detyra praktike","Ndërto një baseline me regresion logjistik për një dataset publik të klasifikimit; raporto metrikat.|Krahaso pemë vendimmarrjeje me k-NN nën të njëjtën ndarje të dhënash.|Projekto eksperiment për të matur ndikimin e zhurmës në tipare.|Krijo matricën e konfuzionit për një model dhe analizo tri gabime tipike.|Shkruaj një raport të riprodhueshëm me seed, ndarjen, parametrat, metrikat dhe kufizimet.")],(AI,))
put("ok-gjeografi","Gjimnaz – gjeografi fizike dhe humane",[
pack("Hartografi","Në hartën 1:250000 dy qytete janë 8 cm larg. Gjej largësinë reale.|Shpjego çfarë përfaqësojnë izohipset e dendura dhe të rralla.|Gjej ndryshimin orar teorik midis 15° lindje dhe 45° lindje.|Përshkruaj si gjen drejtimin nga një hartë me shigjetën e veriut.|Një rrugë ngjitet 400 m në 4 km horizontalisht. Gjej pjerrësinë në përqindje."),
pack("Gjeografi fizike","Shpjego dallimin mes motit dhe klimës duke dhënë shembuj.|Krahaso kufijtë konvergjentë dhe divergjentë të pllakave tektonike.|Përshkruaj ciklin e ujit dhe ndikimin e urbanizimit.|Analizo pse brigjet kanë amplitudë termike më të vogël se brendësia.|Pse lumenjtë krijojnë meandre në fusha?"),
pack("Popullsi dhe ekonomi","Në 800 km² jetojnë 120000 banorë. Gjej dendësinë.|Një qytet ka 1200 lindje, 900 vdekje, 500 ardhje dhe 800 largime. Gjej ndryshimin e popullsisë.|Analizo dy faktorë të migrimit rural-urban.|Shpjego dallimet mes sektorëve primar, sekondar dhe terciar.|Propozo dy masa për transport të qëndrueshëm në një qytet bregdetar."),
pack("Shqipëri dhe analizë","Krahaso klimën e bregdetit shqiptar me zonat malore lindore.|Shpjego rolin e Drinit për energjinë dhe menaxhimin ujor.|Përzgjidh tregues për të vlerësuar turizmin e qëndrueshëm në Durrës.|Interpreto një seri reshjesh mujore 80,60,35,20,10,15 mm: gjej mesataren dhe prirjen.|Projekto një hartë për të identifikuar zonat me rrezik përmbytjeje duke emërtuar shtresat e nevojshme.")],(QS,))
put("ok-histori","Gjimnaz – kronologji dhe analizë burimesh",[
pack("Histori e hershme","Krahaso organizimin politik të Athinës së lashtë dhe Spartës.|Përshkruaj dy pasoja të romanizimit në Ballkan.|Shpjego ndryshimet ndërmjet burimit material dhe burimit të shkruar.|Ndërto një vijë kohore nga antikiteti në mesjetë me katër ngjarje të argumentuara.|Analizo marrëdhëniet mes tregtisë dhe zhvillimit të qyteteve mesjetare."),
pack("Shqipëria","Shpjego qëllimin e Besëlidhjes së Lezhës të vitit 1444.|Analizo dy synime të Lidhjes së Prizrenit të vitit 1878.|Vendos në rend kronologjik Kongresin e Manastirit, shpalljen e pavarësisë dhe Kongresin e Lushnjës.|Shpjego rëndësinë e Kongresit të Manastirit për arsimin.|Krahaso dy sfida të ndërtimit të shtetit shqiptar pas vitit 1912."),
pack("Histori botërore","Shpjego dy shkaqe dhe dy pasoja të Revolucionit Industrial.|Krahaso idetë kryesore të Iluminizmit me absolutizmin.|Analizo rolin e sistemit të aleancave në fillimin e Luftës së Parë Botërore.|Shpjego kontekstin e themelimit të Kombeve të Bashkuara.|Krahaso rolin e integrimit rajonal dhe globalizimit pas Luftës së Ftohtë."),
pack("Punë me burime","Një kujtim personal dhe një dokument administrativ përshkruajnë të njëjtën ngjarje. Si i vlerëson?|Për një dokument hipotetik të vitit 1912, harto pesë pyetje për autorin, qëllimin dhe kontekstin.|Shpjego pse kronologjia nuk mjafton për të vërtetuar shkakun e një ngjarjeje.|Përzgjidh dy lloje burimesh për historinë e shkollimit në qytetin tënd.|Shkruaj 150 fjalë argumentuese mbi rëndësinë e kritikës së burimeve.")],(QS,))
put("ok-gjuhe-shqipe","Gjimnaz – gjuhë dhe letërsi",[
pack("Gramatikë","Në fjalinë «Nxënësit që punuan me kujdes e zgjidhën problemin», identifiko kryefjalën, kallëzuesin dhe fjalinë e varur.|Kthe «Mësuesja shpjegoi ushtrimin» në diatezën pësore.|Përcakto pjesët e ligjëratës në «Sot disa nxënës lexuan shumë me vëmendje».|Shkruaj nga një fjali me përemër vetor, dëftor, pronor dhe lidhor.|Korrigjo drejtshkrimin: «ne durres, nxenesit do te marrin pjese ne olimpiade»."),
pack("Kuptim dhe stil","Lexo: «Era shtyu retë dhe qyteti u zgjua nën një dritë të zbehtë.» Identifiko atmosferën dhe elementet përshkruese.|Shpjego dallimin mes metaforës dhe krahasimit me shembuj të krijuar prej teje.|Kthe një paragraf përshkrues për shkollën në regjistër formal.|Gjej dhe shpjego figurën në «Librat janë dritare drejt botës».|Shkruaj dy fjali ku e njëjta fjalë ka dy kuptime të ndryshme."),
pack("Lexim kritik","Lexo: «Një bibliotekë e re nuk vlerësohet vetëm nga numri i librave, por nga numri i lexuesve që kthehen.» Formulo tezën.|Jep dy argumente dhe një kundërargument ndaj tezës së mësipërme.|Dallo opinionin nga fakti në «Biblioteka ka 300 libra dhe është vendi më i bukur në qytet».|Shkruaj një përmbledhje me dy fjali të një tregimi që ke lexuar.|Krahaso këndvështrimin e rrëfimtarit në vetën e parë dhe të tretë."),
pack("Shkrim","Shkruaj një paragraf argumentues për përdorimin e teknologjisë në arsim.|Përshkruaj një ditë dimri me pesë shqisa, pa përsëritur të njëjtin mbiemër.|Shkruaj një letër formale për një aktivitet shkollor.|Rishkruaj: «Ai shkoi te shoku dhe ai i dha librin» në mënyrë të qartë, pa dykuptimësi.|Krijo një ese të shkurtër me hyrje, tezë, dy argumente dhe përfundim mbi këmbënguljen.")],(QS,))
put("ok-gjuhe-huaj","Gjimnaz – modele sipas gjuhës së zgjedhur",[
pack("English","Complete: If I ___ (know) the answer, I would tell you.|Rewrite in reported speech: «I have finished my homework,» Maya said.|Choose the correct form: Neither the teachers nor the student (was/were) ready.|Read: «The club grew because its members shared their skills.» Explain the main idea and infer one benefit.|Write 100 words explaining why cooperation matters."),
pack("Français","Complète : Si j'avais le temps, je ___ (venir).|Transforme au passé composé : «Nous allons au musée.»|Choisis : Je parle à Marie. Je (lui/la) parle.|Lis : «Le jardin accueille des élèves qui observent les plantes chaque semaine.» Résume l'objectif.|Rédige 80 mots sur un projet scolaire."),
pack("Italiano","Completa: Se avessi tempo, ___ (studiare) di più.|Trasforma al passato prossimo: «Noi leggiamo il libro.»|Scegli il pronome: Parlo a Luca. (Gli/Lo) parlo.|Leggi: «La scuola ha aperto un laboratorio per imparare attraverso gli esperimenti.» Qual è lo scopo?|Scrivi 80 parole su un'attività che ti piace."),
pack("Deutsch","Ergänze: Wenn ich Zeit hätte, ___ ich mehr lesen (würde/werde).|Bilde das Perfekt: «Wir besuchen das Museum.»|Ergänze den Artikel: Ich helfe ___ Kind (dem/das).|Lies: «Die Schüler pflanzen Bäume, um den Schulhof grüner zu machen.» Was ist ihr Ziel?|Schreibe 80 Wörter über ein Schulprojekt.")],(QS,))
put("hippo-english","English – practice across skills (not an official paper)",[
pack("Reading comprehension","Read: «A school opened a repair club where volunteers help students fix broken objects instead of buying replacements.» What is its purpose?|In the same passage, what environmental benefit can you infer?|Read: «Lena missed her bus but arrived early because her neighbour offered a lift.» Why was she early?|Read: «The museum is free on Sundays but visitors must book in advance.» What must a visitor do?|Read: «Although the team was inexperienced, it finished the project on time.» Explain the contrast."),
pack("Grammar","Complete: By next June, I ___ (finish) the course.|Choose: I have known him (since/for) 2020.|Rewrite in the passive: The students solved the puzzle.|Choose: There are (fewer/less) books on this shelf.|Complete: If it rains tomorrow, we ___ (stay) indoors."),
pack("Vocabulary","Choose the closest meaning of reluctant: unwilling, excited, silent, generous.|Complete: The scientist carried ___ an experiment (out/off/on).|Give an antonym for reliable and use it in a sentence.|Choose: Her explanation was so (clear/clearly) that everyone understood.|Explain the difference between borrow and lend with two examples."),
pack("Use of English and writing","Combine: The road was closed. We found another route. Use although.|Correct the error: She suggested to go by train.|Rewrite using too: The box is so heavy that I cannot lift it.|Write a polite email requesting information about an English competition (60–80 words).|Write a 100-word response: Is learning a language easier with friends? Give reasons.")],(HP,))

def integrated(k):
    return [
    group("Fizikë",f"Një biçikletë përshkon {120+20*k} m në 15 sekonda. Gjej shpejtësinë mesatare.",f"Një trup ka masë {300+50*k} g dhe vëllim 100 cm³. Gjej dendësinë dhe parashiko nëse fundoset në ujë.","Dy llamba identike lidhen në seri dhe më pas paralelisht me të njëjtin burim ideal. Krahaso tensionin në secilën.","Shpjego pse një lugë metalike duket më e ftohtë se një lugë druri në të njëjtën dhomë.","Nga një forcë 12 N një trup zhvendoset 5 m në drejtimin e forcës. Gjej punën."),
    group("Kimi","Përcakto nëse shkrirja e akullit, djegia e letrës dhe tretja e kripës janë ndryshime fizike apo kimike.","Barazo reaksionin Mg + O₂ → MgO.","Një tretësirë ka 10 g kripë në 90 g ujë. Gjej përqindjen në masë.","Përshkruaj si ndan hekurin pluhur nga rëra dhe kripa.","Një tregues ndryshon ngjyrën në acid. Propozo si dallon tretësirën acide, bazike dhe neutrale me tregues universal."),
    group("Biologji","Përshkruaj rolin e klorofilit në fotosintezë.","Gjej probabilitetin e fenotipit recesiv te Aa × aa me dominim të plotë.","Përshkruaj rrugën e oksigjenit nga mushkëritë deri te qeliza.","Në një ekosistem zvogëlohen insektet. Propozo dy pasoja për rrjetin ushqimor.","Projekto eksperiment për ndikimin e temperaturës te mbirja; emërto kontrollin."),
    group("Matematikë dhe metoda shkencore",f"Një sasi rritet nga {100+10*k} në {125+15*k}. Gjej rritjen në përqindje.","Matjet e gjatësisë janë 12.1, 12.4 dhe 12.2 cm. Gjej mesataren dhe diapazonin.","Në një eksperiment rritet vetëm sasia e dritës. Identifiko variablën e pavarur, të varur dhe dy variabla kontrolli.","Për një grafik që rritet në mënyrë lineare nga (0,2) në (4,10), gjej pjerrësinë dhe vlerën në x=7.","Një rezultat bie ndesh me hipotezën. Përshkruaj si do të kontrollosh metodën dhe do të raportosh rezultatin.")]
put("ijso","Junior – shkenca të integruara",integrated(0),(IJS,))
put("neo-science","Junior – science practice in English",[
pack("Physics","A cyclist travels 240 m in 20 s. Calculate the average speed.|A block has mass 150 g and volume 50 cm³. Calculate its density.|Two identical bulbs are connected in parallel to a 6 V ideal battery. Find the voltage across each bulb.|Explain why a metal spoon feels colder than a wooden spoon at the same temperature.|A force of 25 N moves a box 4 m in its direction. Calculate the work."),
pack("Chemistry","Classify melting ice and burning paper as physical or chemical changes.|Balance: H₂ + O₂ → H₂O.|A solution contains 15 g salt and 85 g water. Find its mass percent of salt.|Describe a method to separate sand and salt.|Explain how universal indicator distinguishes an acid from a base."),
pack("Biology","Explain the function of chlorophyll.|In a cross Aa × aa, find the probability of aa.|Describe the path of oxygen from lungs to body cells.|Predict one consequence of a decline in pollinating insects.|Design a fair test of the effect of light on seedling growth."),
pack("Scientific reasoning","A population increases from 200 to 250. Find the percentage increase.|Three measurements are 5.1, 5.0 and 5.2 cm. Calculate the mean.|Identify the independent and dependent variables when testing how water temperature affects dissolving time.|A graph passes through (0,1) and (3,7). Determine its slope.|Explain why repeating an experiment improves the reliability of the result.")],(NEO,))
put("cogito","Junior – logjikë, shkencë dhe komunikim",[
integrated(2)[0],integrated(2)[2],ict(1)[0],pack("Anglisht dhe komunikim","Complete: She ___ (visit) her grandmother every Sunday.|Choose the synonym of clever: smart, slow, weak, empty.|Read: «The children shared tools to finish the model.» Why did they share the tools?|Write five sentences explaining how to save water at school.|Correct the sentence: They was happy with their result.")])
put("western-balkans-stem","Junior dhe gjimnaz – model ndërdisiplinor",[
integrated(3)[0],integrated(3)[3],ict(4)[1],pack("Inxhinieri dhe projektim","Projekto një urë prej letre që mban 200 g. Përcakto kriterin e suksesit.|Skico një sistem që mbledh ujë shiu dhe llogarit sa ujë mbledhin 10 m² në 5 mm reshje.|Për një sensor drite, përshkruaj si kalibron pragun e ndezjes së një LED.|Ndërto skemën logjike të një alarmi që ndizet kur dera hapet dhe është errësirë.|Përzgjidh material për një kuti izoluese duke argumentuar koston, masën dhe izolimin.")])
put("asef","Kërkim shkencor – 20 detyra për projekt",[
pack("Nga ideja te hipoteza","Formulo një pyetje kërkimore të matshme mbi një problem të komunitetit.|Gjej pesë burime të besueshme dhe përmblidh çfarë dihet.|Shkruaj hipotezën dhe një parashikim të testueshëm.|Identifiko variablat e pavarura, të varura dhe kontrolluese.|Hartëzo kufizimet, sigurinë dhe kërkesat etike të projektit."),
pack("Metodologji","Hartim i një protokolli me hapa që mund të përsëritet.|Propozo madhësi kampioni dhe mënyrën e përzgjedhjes.|Ndërto një tabelë për regjistrimin e matjeve me njësitë përkatëse.|Përzgjidh një grup kontrolli ose pikë reference dhe shpjego pse.|Planifiko një pilot për të identifikuar probleme para eksperimentit kryesor."),
pack("Matje dhe analizë","Për 12 matje të krijuara nga një eksperiment simulues, gjej mesataren dhe shpërndarjen.|Zgjidh grafik të përshtatshëm për dy variabla numerike dhe argumento zgjedhjen.|Identifiko një vlerë ekstreme dhe shpjego si do ta trajtosh pa e fshehur.|Përshkruaj pasiguritë sistematike dhe të rastësishme.|Krahaso rezultatin me hipotezën pa ngatërruar korrelacionin me shkakun."),
pack("Raporti dhe prezantimi","Përgatit abstrakt 150 fjalë me pyetjen, metodën, rezultatin dhe përfundimin.|Krijo poster me vetëm një grafik kryesor dhe tri përfundime.|Përshkruaj kufizimet e projektit dhe dy hapa të ardhshëm.|Përgatit përgjigje për tri pyetje kritike nga juria.|Shkruaj listën e burimeve dhe përshkruaj si mund të riprodhohet studimi.")],kind="projects")
put("first-global","Robotikë – 20 sfida model për ekipin",[
pack("Mekanikë","Projekto një shasi që kalon një pengesë 3 cm, me kufizim mase 2 kg.|Llogarit raportin e ingranazheve për motor 300 rpm dhe rrotë 100 rpm.|Krahaso dy modele të kapëses për objekte me forma të ndryshme.|Shpjego si ndikon qendra e masës te stabiliteti në kthesë.|Propozo një metodë të shpejtë për zëvendësimin e një moduli të dëmtuar."),
pack("Sensorë dhe kontroll","Përshkruaj kalibrimin e një sensori distance në 10, 20 dhe 50 cm.|Shkruaj pseudokod për robot që ndalon 15 cm para pengesës.|Projekto rregull kontrolli për ndjekjen e vijës me dy sensorë.|Shpjego si do të identifikoje lexime të pasakta nga një sensor drite.|Krijo një kontroll të thjeshtë proporcional për kthim në këndin e synuar."),
pack("Strategji ekipore","Projekt model: transporto 5 objekte në një zonë brenda 90 sekondave; përzgjidh rrugën.|Krahaso robot të shpejtë me kapacitet 1 objekt me robot të ngadaltë me 3 objekte.|Ndaj rolet e mekanikës, kodimit, operimit dhe testimit.|Projekto një strategji rezervë nëse mekanizmi i kapjes dështon.|Planifiko bashkëpunimin e dy robotëve pa përplasje në një arenë të përbashkët."),
pack("Testim dhe përmirësim","Përcakto tre metrika për të matur performancën e robotit.|Përsërit një provë pesë herë dhe regjistro medianën e kohës.|Hartim i një liste kontrolli para çdo gare.|Analizo një dështim hipotetik ku rrota rrëshqet dhe propozo test për shkakun.|Dokumento një ndryshim projektimi dhe provo nëse sjell përmirësim të matshëm.")],kind="projects")

# Competition-specific extension questions: proof-oriented rather than just numerical drills.
catalogue["imo"]["groups"][0]["items"][3] = r"Gjej të gjitha funksionet e vazhdueshme $f:\mathbb R\to\mathbb R$ që plotësojnë $f(x+y)+f(x-y)=2f(x)+2f(y)$ dhe $f(f(x))=x^4$ për çdo $x,y$ real."
catalogue["imo"]["groups"][1]["items"][1] = r"Gjej të gjithë numrat e plotë pozitivë $m$ të tillë që $m\mid 2^m-1$. Arsyeto duke shqyrtuar faktorin prim më të vogël të $m$."
catalogue["imo"]["groups"][1]["items"][2] = r"Për numra të plotë pozitivë $a,b$ me $\gcd(a,b)=1$, provo se $\gcd(a^m-b^m,a^n-b^n)=a^{\gcd(m,n)}-b^{\gcd(m,n)}$ kur $a>b$."
catalogue["imo"]["groups"][2]["items"][0] = r"Në trekëndëshin akut $ABC$, $D,E,F$ janë këmbët e lartësive dhe $H$ ortoqendra. Provo se $H$ është incentri i trekëndëshit $DEF$, duke përdorur vetëm kënde."
catalogue["imo"]["groups"][3]["items"][1] = r"Në një tabelë $2n\times2n$ hiqen dy qeliza të ngjyrave të kundërta në ngjyrosjen shah. Provo se qelizat e mbetura mund të mbulohen me domino $1\times2$, duke ndërtuar një cikël që përshkon çdo qelizë."
catalogue["bmo"]["groups"][0]["items"][2] = r"Gjej të gjitha polinomet reale $P$ që plotësojnë $P(x^2+1)=P(x)^2+1$ për çdo real $x$, duke krahasuar koeficientët e fuqive udhëheqëse."
catalogue["bmo"]["groups"][1]["items"][0] = r"Gjej të gjithë numrat e plotë pozitivë $n$ për të cilët $n^2+2n+13$ është katror i një numri të plotë."
catalogue["bmo"]["groups"][2]["items"][3] = r"Rrethi i brendashkruar i trekëndëshit $ABC$ prek $AB,AC,BC$ në $F,E,D$. Provo se drejtëzat $AD,BE,CF$ kalojnë nëpër një pikë. Shpreh raportet e ndarjes me gjysmëperimetrin."
catalogue["bmo"]["groups"][3]["items"][1] = r"Në një tabelë me $n$ rreshta dhe $n$ kolona vendosen numrat $1,2,\ldots,n^2$ nga një herë. Provo se ekziston një rresht ose kolonë që përmban dy numra me diferencë të paktën $n$ (për $n\ge2$)."
catalogue["jbmo"]["groups"][0]["items"][1] = r"Për $x,y,z$ realë me $x+y+z=0$ provo se $x^3+y^3+z^3=3xyz$. Kur është kjo shumë zero?"
catalogue["jbmo"]["groups"][1]["items"][1] = r"Gjej të gjitha çiftet pozitive $(x,y)$ për të cilat $xy=3x+5y+11$."
catalogue["jbmo"]["groups"][2]["items"][1] = r"Në një trekëndësh $ABC$, përgjysmorja e këndit $A$ pret $BC$ në $D$. Nëse $AB=8$, $AC=12$ dhe $BC=15$, gjej $BD,DC$ dhe vërteto raportin e përdorur përmes sipërfaqeve."
catalogue["jbmo"]["groups"][3]["items"][0] = r"Në katrorin $6\times6$, zgjidhen 19 qeliza. Provo se dy prej tyre kanë një brinjë të përbashkët."
put("kangaroo-albania","Klasa VII–VIII – 20 pyetje me alternativa",[
pack("Numra dhe algjebër","Cili numër ka mbetje 2 kur ndahet me 5 dhe mbetje 1 kur ndahet me 3? A) 7; B) 8; C) 11; D) 12; E) 17.|Sa është 25% e 80% të 200? A) 20; B) 25; C) 30; D) 40; E) 50.|Një numër i plotë pozitiv shtohet me të dyfishin e vet dhe jep 51. Cili është? A) 15; B) 16; C) 17; D) 18; E) 19.|Nëse a+b=12 dhe a−b=4, sa është ab? A) 24; B) 28; C) 30; D) 32; E) 36.|Sa numra nga 1 deri në 50 plotpjesëtohen me 4 ose 6? A) 16; B) 17; C) 18; D) 19; E) 20."),
pack("Gjeometri","Një katror me perimetër 36 cm ka sipërfaqe: A) 36; B) 72; C) 81; D) 90; E) 144 cm².|Këndet e trekëndëshit janë në raport 2:3:4. Sa është këndi më i madh? A) 60°; B) 70°; C) 80°; D) 90°; E) 100°.|Një drejtkëndësh 8×6 paloset përgjatë vijës që bashkon meset e brinjëve 8 cm. Sa është sipërfaqja e gjysmës? A) 12; B) 18; C) 24; D) 32; E) 48.|Sa diagonale ka një gjashtëkëndësh konveks? A) 6; B) 7; C) 8; D) 9; E) 12.|Një kub me brinjë 3 cm lyhet dhe ndahet në kube 1 cm. Sa kanë saktësisht 2 faqe të lyera? A) 6; B) 8; C) 12; D) 18; E) 24."),
pack("Logjikë dhe numërim","Një kod ka dy shkronja të ndryshme nga A,B,C,D. Sa kode ka? A) 6; B) 8; C) 10; D) 12; E) 16.|Sa mënyra ka për të zgjedhur dy nga pesë libra të ndryshëm? A) 5; B) 8; C) 10; D) 15; E) 20.|Në një qese ka topa me tri ngjyra, të paktën 4 nga secila. Sa duhen nxjerrë për të siguruar 3 të së njëjtës ngjyrë? A) 5; B) 6; C) 7; D) 8; E) 9.|Në një rresht janë 11 nxënës. Ana është e katërta nga e majta. E sata është nga e djathta? A) 6; B) 7; C) 8; D) 9; E) 10.|Një shteg kërkon 3 hapa djathtas dhe 2 lart. Sa renditje hapash ka? A) 5; B) 6; C) 8; D) 10; E) 12."),
pack("Pyetje të përziera","Një orë nxiton 3 minuta çdo orë reale. Sa minuta nxiton pas 8 orësh reale? A) 11; B) 16; C) 20; D) 24; E) 30.|Mesatarja e 4 numrave është 15. Kur shtohet 25, mesatarja bëhet: A) 15; B) 16; C) 17; D) 18; E) 20.|Në vargun 2,5,11,23, ... çdo term është dyfishi i mëparshmit plus 1. Cili është tjetri? A) 44; B) 45; C) 46; D) 47; E) 48.|Një rezervuar plotësohet për 6 orë me ritëm të pandryshueshëm. Ç'pjesë plotësohet në 90 minuta? A) 1/6; B) 1/5; C) 1/4; D) 1/3; E) 1/2.|Një numër dyshifror ka shifrën e dhjetësheve dyfishin e njësheve dhe shumat e shifrave 9. Cili është? A) 36; B) 45; C) 54; D) 63; E) 81.")])
if __name__ == "__main__":
    expected=json.loads(Path(__file__).with_name("olympiad_editorial_sq.json").read_text())
    assert set(catalogue)==set(expected),(set(expected)-set(catalogue),set(catalogue)-set(expected))
    Path(__file__).with_name("olympiad_preparation.json").write_text(json.dumps(catalogue,ensure_ascii=False,indent=2)+"\n")
