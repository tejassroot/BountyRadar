/**
 * BountyRadar Feeds Aggregator & Normalizer
 * Ingests public, autonomous bug bounty feeds (ProjectDiscovery, Arkadiyt feeds)
 * without requiring the user to visit websites.
 */

if (typeof require !== "undefined") {
  try {
    const dns = require("dns");
    if (dns && dns.setDefaultResultOrder) {
      dns.setDefaultResultOrder("ipv4first");
    }
    const { Agent, setGlobalDispatcher } = require("undici");
    setGlobalDispatcher(new Agent({
      connect: {
        lookup: (hostname, options, callback) => {
          dns.lookup(hostname, { ...options, family: 4 }, (err, address, family) => {
            callback(err, address, family);
          });
        }
      }
    }));
  } catch (_) {}
}

function detectPlatform(url) {
  if (!url) return "Self-Hosted";
  const u = url.toLowerCase();
  if (u.includes("hackerone.com")) return "HackerOne";
  if (u.includes("bugcrowd.com")) return "Bugcrowd";
  if (u.includes("intigriti.com")) return "Intigriti";
  if (u.includes("yeswehack.com")) return "YesWeHack";
  if (u.includes("hackenproof.com")) return "HackenProof";
  if (u.includes("bugbounty.ch")) return "BugBounty.ch";
  if (u.includes("openbugbounty.org")) return "OpenBugBounty";
  if (u.includes("federacy.com")) return "Federacy";
  return "Self-Hosted";
}

// Known Canonical & Relocated Policy Overrides
const CANONICAL_POLICY_OVERRIDES = new Map([
  ["https://registry.internetnz.nz/about/vulnerability-disclosure-policy", "https://internetnz.nz/report-a-vulnerability/"],
  ["https://registry.internetnz.nz/about/vulnerability-disclosure-policy/", "https://internetnz.nz/report-a-vulnerability/"],
  ["registry.internetnz.nz", "https://internetnz.nz/report-a-vulnerability/"]
]);

function normalizeUrl(url) {
  if (!url) return "";
  let trimmed = String(url).trim();
  if (!trimmed || trimmed === "#" || trimmed.toLowerCase() === "null" || trimmed.toLowerCase() === "undefined") return "";

  // Check canonical overrides for relocated or defunct policy pages
  const cleanTrimmed = trimmed.replace(/\/$/, "");
  if (CANONICAL_POLICY_OVERRIDES.has(cleanTrimmed)) {
    return CANONICAL_POLICY_OVERRIDES.get(cleanTrimmed);
  }
  if (CANONICAL_POLICY_OVERRIDES.has(trimmed)) {
    return CANONICAL_POLICY_OVERRIDES.get(trimmed);
  }

  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    trimmed = "https://bugcrowd.com" + trimmed;
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    trimmed = "https://" + trimmed;
  }
  try {
    const u = new URL(trimmed);
    if (CANONICAL_POLICY_OVERRIDES.has(u.hostname)) {
      return CANONICAL_POLICY_OVERRIDES.get(u.hostname);
    }
    u.hash = "";
    if (u.pathname.endsWith("/") && u.pathname.length > 1) {
      u.pathname = u.pathname.slice(0, -1);
    }
    return u.href;
  } catch (_) {
    return trimmed;
  }
}

function getFavicon(url, size = 32) {
  if (!url) return "";
  try {
    const domain = new URL(url).hostname;
    return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=${size}`;
  } catch (_) {
    return "";
  }
}

const TLD_COUNTRY_MAP = {
  de: { code: "DE", flag: "🇩🇪", name: "Germany" },
  uk: { code: "UK", flag: "🇬🇧", name: "United Kingdom" },
  "co.uk": { code: "UK", flag: "🇬🇧", name: "United Kingdom" },
  fr: { code: "FR", flag: "🇫🇷", name: "France" },
  nl: { code: "NL", flag: "🇳🇱", name: "Netherlands" },
  "in": { code: "IN", flag: "🇮🇳", name: "India" },
  "co.in": { code: "IN", flag: "🇮🇳", name: "India" },
  ch: { code: "CH", flag: "🇨🇭", name: "Switzerland" },
  jp: { code: "JP", flag: "🇯🇵", name: "Japan" },
  "co.jp": { code: "JP", flag: "🇯🇵", name: "Japan" },
  au: { code: "AU", flag: "🇦🇺", name: "Australia" },
  "com.au": { code: "AU", flag: "🇦🇺", name: "Australia" },
  ca: { code: "CA", flag: "🇨🇦", name: "Canada" },
  br: { code: "BR", flag: "🇧🇷", name: "Brazil" },
  "com.br": { code: "BR", flag: "🇧🇷", name: "Brazil" },
  se: { code: "SE", flag: "🇸🇪", name: "Sweden" },
  no: { code: "NO", flag: "🇳🇴", name: "Norway" },
  fi: { code: "FI", flag: "🇫🇮", name: "Finland" },
  es: { code: "ES", flag: "🇪🇸", name: "Spain" },
  it: { code: "IT", flag: "🇮🇹", name: "Italy" },
  sg: { code: "SG", flag: "🇸🇬", name: "Singapore" },
  nz: { code: "NZ", flag: "🇳🇿", name: "New Zealand" },
  gov: { code: "GOV", flag: "🏛️", name: "Government" },
  edu: { code: "EDU", flag: "🎓", name: "Education" },
  eu: { code: "EU", flag: "🇪🇺", name: "European Union" }
};

const MULTI_PART_TLDS = new Set([
  "com.br", "co.uk", "com.au", "co.in", "co.jp", "com.mx", "co.kr", "co.za",
  "com.cn", "net.cn", "org.cn", "com.tw", "com.sv", "com.hr", "com.do", "co.br",
  "com.kw", "com.qa", "com.sa", "com.bh", "com.sg", "com.my", "com.ar", "com.co",
  "com.pe", "com.pk", "com.ng", "com.eg", "com.tr", "com.pl", "com.ua", "com.ro",
  "gov.uk", "gov.br", "gov.in", "gov.au", "edu.au", "ac.uk", "org.uk", "net.au",
  "co.nz", "com.nz", "org.nz", "govt.nz", "co.id", "com.ph", "co.th", "com.hk"
]);

const MULTI_PART_PREFIXES = new Set([
  "co", "com", "net", "org", "gov", "gob", "edu", "ac", "biz", "info", "me",
  "ltd", "plc", "ne", "or", "go", "asso", "nom", "web", "gen", "mil", "idv", "sch", "k12"
]);

// Shared Cloud, CDN, and Multi-Tenant SaaS providers to prevent false-positive fake organizations
const SHARED_INFRASTRUCTURE_ROOTS = new Set([
  "amazonaws.com", "cloudfront.net", "azurewebsites.net", "azureedge.net",
  "windows.net", "trafficmanager.net", "blob.core.windows.net",
  "github.io", "gitlab.io", "herokuapp.com", "herokussl.com",
  "fastly.net", "fastlylb.net", "akamaized.net", "akamaihd.net", "akamaitechnologies.com",
  "googleusercontent.com", "appspot.com", "pages.dev", "workers.dev",
  "netlify.app", "vercel.app", "firebaseapp.com", "wpengine.com", "myshopify.com",
  "zendesk.com", "hubspot.com", "salesforce.com", "freshdesk.com", "atlassian.net",
  "oraclecloud.com", "digitaloceanspaces.com", "aliyuncs.com", "myvnc.com", "duckdns.org",
  "medium.com", "notion.site", "notion.so", "gitbook.io",
  "readthedocs.io", "wordpress.com", "blogspot.com", "wixsite.com", "squarespace.com",
  "docs.google.com", "bit.ly", "t.me", "surveymonkey.com", "typeform.com", "formstack.com"
]);

// Verified IANA/ICANN Public Top-Level Domains (prevents Android package IDs and non-domains)
const VALID_TLDS = new Set("aaa,aarp,abb,abbott,abbvie,abc,able,abogado,abudhabi,ac,academy,accenture,accountant,accountants,aco,actor,ad,ads,adult,ae,aeg,aero,aetna,af,afl,africa,ag,agakhan,agency,ai,aig,airbus,airforce,airtel,akdn,al,alibaba,alipay,allfinanz,allstate,ally,alsace,alstom,am,amazon,americanexpress,americanfamily,amex,amfam,amica,amsterdam,analytics,android,anquan,anz,ao,aol,apartments,app,apple,aq,aquarelle,ar,arab,aramco,archi,army,arpa,art,arte,as,asda,asia,associates,at,athleta,attorney,au,auction,audi,audible,audio,auspost,author,auto,autos,aw,aws,ax,axa,az,azure,ba,baby,baidu,banamex,band,bank,bar,barcelona,barclaycard,barclays,barefoot,bargains,baseball,basketball,bauhaus,bayern,bb,bbc,bbt,bbva,bcg,bcn,bd,be,beats,beauty,beer,berlin,best,bestbuy,bet,bf,bg,bh,bharti,bi,bible,bid,bike,bing,bingo,bio,biz,bj,black,blackfriday,blockbuster,blog,bloomberg,blue,bm,bms,bmw,bn,bnpparibas,bo,boats,boehringer,bofa,bom,bond,boo,book,booking,bosch,bostik,boston,bot,boutique,box,br,bradesco,bridgestone,broadway,broker,brother,brussels,bs,bt,build,builders,business,buy,buzz,bv,bw,by,bz,bzh,ca,cab,cafe,cal,call,calvinklein,cam,camera,camp,canon,capetown,capital,capitalone,car,caravan,cards,care,career,careers,cars,casa,case,cash,casino,cat,catering,catholic,cba,cbn,cbre,cc,cd,center,ceo,cern,cf,cfa,cfd,cg,ch,chanel,channel,charity,chase,chat,cheap,chintai,christmas,chrome,church,ci,cipriani,circle,cisco,citadel,citi,citic,city,cl,claims,cleaning,click,clinic,clinique,clothing,cloud,club,clubmed,cm,cn,co,coach,codes,coffee,college,cologne,com,commbank,community,company,compare,computer,comsec,condos,construction,consulting,contact,contractors,cooking,cool,coop,corsica,country,coupon,coupons,courses,cpa,cr,credit,creditcard,creditunion,cricket,crown,crs,cruise,cruises,cu,cuisinella,cv,cw,cx,cy,cymru,cyou,cz,dad,dance,data,date,dating,datsun,day,dclk,dds,de,deal,dealer,deals,degree,delivery,dell,deloitte,delta,democrat,dental,dentist,desi,design,dev,dhl,diamonds,diet,digital,direct,directory,discount,discover,dish,diy,dj,dk,dm,dnp,do,docs,doctor,dog,domains,dot,download,drive,dtv,dubai,dupont,durban,dvag,dvr,dz,earth,eat,ec,eco,edeka,edu,education,ee,eg,email,emerck,energy,engineer,engineering,enterprises,epson,equipment,ericsson,erni,es,esq,estate,et,eu,eurovision,eus,events,exchange,expert,exposed,express,extraspace,fage,fail,fairwinds,faith,family,fan,fans,farm,farmers,fashion,fast,fedex,feedback,ferrari,ferrero,fi,fidelity,fido,film,final,finance,financial,fire,firestone,firmdale,fish,fishing,fit,fitness,fj,flickr,flights,flir,florist,flowers,fly,fm,fo,foo,food,football,ford,forex,forsale,forum,foundation,fox,fr,free,fresenius,frl,frogans,frontier,ftr,fujitsu,fun,fund,furniture,futbol,fyi,ga,gal,gallery,gallo,gallup,game,games,gap,garden,gay,gb,gbiz,gd,gdn,ge,gea,gent,genting,george,gf,gg,ggee,gh,gi,gift,gifts,gives,giving,gl,glass,gle,global,globo,gm,gmail,gmbh,gmo,gmx,gn,godaddy,gold,goldpoint,golf,goodyear,goog,google,gop,got,gov,gp,gq,gr,grainger,graphics,gratis,green,gripe,grocery,group,gs,gt,gu,gucci,guge,guide,guitars,guru,gw,gy,hair,hamburg,hangout,haus,hbo,hdfc,hdfcbank,health,healthcare,help,helsinki,here,hermes,hiphop,hisamitsu,hitachi,hiv,hk,hkt,hm,hn,hockey,holdings,holiday,homedepot,homegoods,homes,homesense,honda,horse,hospital,host,hosting,hot,hotel,hotels,hotmail,house,how,hr,hsbc,ht,hu,hughes,hyatt,hyundai,ibm,icbc,ice,icu,id,ie,ieee,ifm,ikano,il,im,imamat,imdb,immo,immobilien,in,inc,industries,infiniti,info,ing,ink,institute,insurance,insure,int,international,intuit,investments,io,ipiranga,iq,ir,irish,is,ismaili,ist,istanbul,it,itau,itv,jaguar,java,jcb,je,jeep,jetzt,jewelry,jio,jll,jmp,jnj,jo,jobs,joburg,jot,joy,jp,jpmorgan,jprs,juegos,kaufen,kddi,ke,kerryhotels,kerryproperties,kfh,kg,kh,ki,kia,kids,kim,kindle,kitchen,kiwi,km,kn,koeln,komatsu,kosher,kp,kpmg,kpn,kr,krd,kred,kuokgroup,kw,ky,kyoto,kz,la,lacaixa,lamborghini,lamer,land,landrover,lanxess,lasalle,lat,latino,latrobe,law,lawyer,lb,lc,lds,lease,leclerc,lefrak,legal,lego,lexus,lgbt,li,lidl,life,lifeinsurance,lifestyle,lighting,like,lilly,limited,limo,lincoln,link,live,living,lk,llc,llp,loan,loans,locker,locus,lol,london,lotte,lotto,love,lpl,lplfinancial,lr,ls,lt,ltd,ltda,lu,lundbeck,luxe,luxury,lv,ly,ma,madrid,maif,maison,makeup,man,management,mango,map,market,marketing,markets,marriott,marshalls,mattel,mba,mc,mckinsey,md,me,med,media,meet,melbourne,meme,memorial,men,menu,merck,merckmsd,mg,mh,miami,microsoft,mil,mini,mint,mit,mitsubishi,mk,ml,mlb,mls,mma,mn,mo,mobi,mobile,moda,moe,moi,mom,monash,money,monster,mormon,mortgage,moscow,moto,motorcycles,mov,movie,mp,mq,mr,ms,msd,mt,mtn,mtr,mu,museum,music,mv,mw,mx,my,mz,na,nab,nagoya,name,navy,nba,nc,ne,nec,net,netbank,netflix,network,neustar,new,news,next,nextdirect,nexus,nf,nfl,ng,ngo,nhk,ni,nico,nike,nikon,ninja,nissan,nissay,nl,no,nokia,norton,now,nowruz,nowtv,nr,nra,nrw,ntt,nu,nyc,nz,obi,observer,office,okinawa,olayan,olayangroup,ollo,om,omega,one,ong,onion,onl,online,ooo,open,oracle,orange,org,organic,origins,osaka,otsuka,ott,ovh,pa,page,panasonic,paris,pars,partners,parts,party,pay,pccw,pe,pet,pf,pfizer,ph,pharmacy,phd,philips,phone,photo,photography,photos,physio,pics,pictet,pictures,pid,pin,ping,pink,pioneer,pizza,pk,pl,place,play,playstation,plumbing,plus,pm,pn,pnc,pohl,poker,politie,porn,post,pr,praxi,press,prime,pro,prod,productions,prof,progressive,promo,properties,property,protection,pru,prudential,ps,pt,pub,pw,pwc,py,qa,qpon,quebec,quest,racing,radio,re,read,realestate,realtor,realty,recipes,red,redumbrella,rehab,reise,reisen,reit,reliance,ren,rent,rentals,repair,report,republican,rest,restaurant,review,reviews,rexroth,rich,richardli,ricoh,ril,rio,rip,ro,rocks,rodeo,rogers,room,rs,rsvp,ru,rugby,ruhr,run,rw,rwe,ryukyu,sa,saarland,safe,safety,sakura,sale,salon,samsclub,samsung,sandvik,sandvikcoromant,sanofi,sap,sarl,sas,save,saxo,sb,sbi,sbs,sc,scb,schaeffler,schmidt,scholarships,school,schule,schwarz,science,scot,sd,se,search,seat,secure,security,seek,select,sener,services,seven,sew,sex,sexy,sfr,sg,sh,shangrila,sharp,shell,shia,shiksha,shoes,shop,shopping,shouji,show,si,silk,sina,singles,site,sj,sk,ski,skin,sky,skype,sl,sling,sm,smart,smile,sn,sncf,so,soccer,social,softbank,software,sohu,solar,solutions,song,sony,soy,spa,space,sport,spot,sr,srl,ss,st,stada,staples,star,statebank,statefarm,stc,stcgroup,stockholm,storage,store,stream,studio,study,style,su,sucks,supplies,supply,support,surf,surgery,suzuki,sv,swatch,swiss,sx,sy,sydney,systems,sz,tab,taipei,talk,taobao,target,tatamotors,tatar,tattoo,tax,taxi,tc,tci,td,tdk,team,tech,technology,tel,temasek,tennis,teva,tf,tg,th,thd,theater,theatre,tiaa,tickets,tienda,tips,tires,tirol,tj,tjmaxx,tjx,tk,tkmaxx,tl,tm,tmall,tn,to,today,tokyo,tools,top,toray,toshiba,total,tours,town,toyota,toys,tr,trade,trading,training,travel,travelers,travelersinsurance,trust,trv,tt,tube,tui,tunes,tushu,tv,tvs,tw,tz,ua,ubank,ubs,ug,uk,unicom,university,uno,uol,ups,us,uy,uz,va,vacations,vana,vanguard,vc,ve,vegas,ventures,verisign,versicherung,vet,vg,vi,viajes,video,vig,viking,villas,vin,vip,virgin,visa,vision,viva,vivo,vlaanderen,vn,vodka,volvo,vote,voting,voto,voyage,vu,wales,walmart,walter,wang,wanggou,watch,watches,weather,weatherchannel,web,webcam,weber,website,wed,wedding,weibo,weir,wf,whoswho,wien,wiki,williamhill,win,windows,wine,winners,wme,woodside,work,works,world,wow,ws,wtc,wtf,xbox,xerox,xihuan,xin,xxx,xyz,yachts,yahoo,yamaxun,yandex,ye,yodobashi,yoga,yokohama,you,youtube,yt,yun,za,zappos,zara,zero,zip,zm,zone,zuerich,zw".split(","));

// Platform and distribution vendor ownership mapping (prevents app store links like apps.apple.com from being attached to unrelated programs)
const PLATFORM_VENDOR_MAP = {
  "apple.com": ["apple"],
  "google.com": ["google"],
  "microsoft.com": ["microsoft", "bing", "azure"],
  "mozilla.org": ["mozilla", "firefox"],
  "github.com": ["github"],
  "gitlab.com": ["gitlab"],
  "atlassian.com": ["atlassian", "jira", "trello", "confluence"],
  "npmjs.com": ["npm", "github"],
  "facebook.com": ["facebook", "meta"],
  "instagram.com": ["instagram", "meta"],
  "twitter.com": ["twitter", "x.com"],
  "x.com": ["twitter", "x.com"],
  "linkedin.com": ["linkedin"],
  "hackerone.com": ["hackerone"],
  "bugcrowd.com": ["bugcrowd"],
  "intigriti.com": ["intigriti"],
  "yeswehack.com": ["yeswehack"]
};

function isAllowedVendorDomain(rootDomain, progName) {
  const allowedVendors = PLATFORM_VENDOR_MAP[rootDomain];
  if (!allowedVendors) return true;
  if (!progName) return false;
  const lowerProg = String(progName).toLowerCase().trim();
  // Reject marketplace app descriptions or tenant subdomains (e.g. "... for Atlassian", "... for Jira", "... for Google", or tenant hosts)
  if (lowerProg.includes(" for ") || lowerProg.includes(" plugin") || lowerProg.includes(" extension") || lowerProg.endsWith(".net") || lowerProg.endsWith(".io")) {
    return false;
  }
  return allowedVendors.some(v => lowerProg.includes(v));
}

function getRootDomainAndOrg(hostOrWildcard) {
  if (!hostOrWildcard) return null;
  const clean = hostOrWildcard.replace(/^\*\.?/, "").replace(/^https?:\/\//, "").split("/")[0].split(":")[0].toLowerCase().trim();
  const parts = clean.split(".").filter(Boolean);
  if (parts.length < 2) return null;

  const secondLast = parts[parts.length - 2];
  const last = parts[parts.length - 1];

  // Prevent bare TLD or bare ccSLD (e.g. co.uk, com.br, biz.pl)
  if (parts.length === 2) {
    if (MULTI_PART_PREFIXES.has(parts[0]) || (last.length === 2 && MULTI_PART_PREFIXES.has(secondLast))) {
      return null;
    }
  }

  if (parts.length >= 3) {
    const last2 = `${secondLast}.${last}`;
    if (MULTI_PART_TLDS.has(last2) || (last.length === 2 && MULTI_PART_PREFIXES.has(secondLast))) {
      const root = `${parts[parts.length - 3]}.${last2}`;
      const rawName = parts[parts.length - 3];
      if (MULTI_PART_PREFIXES.has(rawName)) return null;
      return { root, rawName };
    }
  }

  const root = `${secondLast}.${last}`;
  const rawName = secondLast;

  if (MULTI_PART_PREFIXES.has(rawName) || ["io", "ai", "app", "dev", "int", "arpa"].includes(rawName)) {
    if (parts.length >= 3) {
      const realRaw = parts[parts.length - 3];
      if (MULTI_PART_PREFIXES.has(realRaw)) return null;
      return { root: `${realRaw}.${root}`, rawName: realRaw };
    }
    return null;
  }

  return { root, rawName };
}

function formatOrgName(raw) {
  if (!raw || raw.length < 2) return null;
  if (/^\d+$/.test(raw)) return null;
  const lower = raw.toLowerCase();
  if (MULTI_PART_PREFIXES.has(lower) || SHARED_INFRASTRUCTURE_ROOTS.has(lower)) return null;
  if (["io", "ai", "app", "dev", "mil", "int", "arpa", "www", "null", "undefined", "localhost", "amazonaws", "cloudfront", "azureedge", "azurewebsites", "fastly", "akamai", "herokuapp", "github", "gitlab"].includes(lower)) return null;
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function cleanDomain(raw, progName = "") {
  if (!raw || typeof raw !== "string") return null;
  let s = raw.trim();
  s = s.replace(/\[.*?\]\((.*?)\)/g, "$1");
  s = s.replace(/\s*\(.*?\)\s*/g, "").trim();
  // Reject strings containing whitespace (descriptions, SDK names, command line tools)
  if (/\s/.test(s)) return null;

  s = s.replace(/^[a-z]+:\/\//i, "");
  s = s.split("/")[0].split("?")[0].split("#")[0].split(":")[0];
  if (!s || s.includes("@")) return null;

  const isWildcard = s.startsWith("*.") || s.startsWith("*");
  s = s.replace(/^\*\.?/, "").replace(/\*+/g, "").toLowerCase().trim();

  // Reject pure numeric IP fragments or CIDRs
  if (/^[\d.]+$/.test(s)) return null;
  if (!s.includes(".") || s.endsWith(".") || s.startsWith(".")) return null;

  // Reject invalid label characters
  const parts = s.split(".");
  if (parts.length < 2) return null;
  for (const part of parts) {
    if (!part || part.length > 63) return null;
    if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/i.test(part)) return null;
  }

  // Validate that the TLD is an authentic public top-level domain
  const tld = parts[parts.length - 1];
  if (!VALID_TLDS.has(tld)) return null;

  if (MULTI_PART_TLDS.has(s)) return null;

  // Extract root/apex domain only (normalize subdomains to parent apex domain)
  const parsed = getRootDomainAndOrg(s);
  if (!parsed || !parsed.root) return null;
  const root = parsed.root.toLowerCase().trim();

  // False positive defense: Never allow bare shared multi-tenant hosts as program domains
  if (SHARED_INFRASTRUCTURE_ROOTS.has(root)) return null;

  // Prevent third-party app stores / vendor platforms from matching unrelated programs
  if (!isAllowedVendorDomain(root, progName)) return null;

  return isWildcard ? `*.${root}` : root;
}

function detectCountry(url, domains = []) {
  try {
    const list = [url, ...(domains || [])];
    for (const item of list) {
      if (!item) continue;
      let host = "";
      try {
        host = new URL(item).hostname.toLowerCase();
      } catch (_) {
        host = item.toLowerCase();
      }
      const parts = host.split(".");
      if (parts.length >= 2) {
        const tld2 = parts.slice(-2).join(".");
        const tld1 = parts.slice(-1)[0];
        if (TLD_COUNTRY_MAP[tld2]) return TLD_COUNTRY_MAP[tld2];
        if (TLD_COUNTRY_MAP[tld1]) return TLD_COUNTRY_MAP[tld1];
      }
    }
  } catch (_) {}
  return { code: "GL", flag: "🌐", name: "Global / US" };
}

function extractProgramTags(name, url, platform, domains, extra = {}) {
  const tags = new Set();
  const text = `${name || ""} ${url || ""} ${platform || ""} ${(domains || []).join(" ")} ${JSON.stringify(extra)}`.toLowerCase();

  if (extra.isSelfHosted || platform === "Self-Hosted") tags.add("self-hosted");
  if (extra.hasBounty) tags.add("bounty");
  if (extra.hasSwag) tags.add("swag");
  if (extra.isPrivate) tags.add("private");
  if (extra.hasSafeHarbor) tags.add("safe-harbor");
  if (extra.hasHallOfFame) tags.add("hall-of-fame");
  if (extra.hasSecurityTxt) tags.add("security.txt");
  if (extra.country) {
    tags.add(extra.country.code.toLowerCase());
    tags.add(extra.country.name.toLowerCase());
  }

  if (text.includes("api") || text.includes("rest") || text.includes("graphql")) tags.add("api");
  if (text.includes("crypto") || text.includes("web3") || text.includes("token") || text.includes("blockchain") || text.includes("contract") || text.includes("wallet")) tags.add("crypto");
  if (text.includes("mobile") || text.includes("android") || text.includes("ios") || text.includes("apk")) tags.add("mobile");
  if (text.includes("cloud") || text.includes("aws") || text.includes("azure") || text.includes("gcp")) tags.add("cloud");
  if (text.includes("finance") || text.includes("bank") || text.includes("pay") || text.includes("fintech")) tags.add("fintech");
  if (text.includes("shop") || text.includes("store") || text.includes("ecommerce") || text.includes("retail")) tags.add("ecommerce");

  return Array.from(tags);
}

const FEED_SOURCES = {
  diodb: "https://raw.githubusercontent.com/disclose/diodb/master/program-list.json",
  hackerone: "https://raw.githubusercontent.com/arkadiyt/bounty-targets-data/master/data/hackerone_data.json",
  projectdiscovery: "https://raw.githubusercontent.com/projectdiscovery/public-bugbounty-programs/main/dist/data.json",
  intigriti: "https://raw.githubusercontent.com/arkadiyt/bounty-targets-data/master/data/intigriti_data.json",
  yeswehack: "https://raw.githubusercontent.com/arkadiyt/bounty-targets-data/master/data/yeswehack_data.json",
  bugcrowd: "https://raw.githubusercontent.com/arkadiyt/bounty-targets-data/master/data/bugcrowd_data.json",
  wildcards: "https://raw.githubusercontent.com/arkadiyt/bounty-targets-data/master/data/wildcards.txt",
  domains: "https://raw.githubusercontent.com/arkadiyt/bounty-targets-data/master/data/domains.txt"
};

const LOCAL_FEED_DIRS = [
  "/tmp/bounty-data/data",
  "/tmp/bounty-data/diodb",
  "/tmp/bounty-data/projectdiscovery/dist",
  "/tmp/bounty-targets-data/data"
];

function ensureLocalFeedCache() {
  if (typeof require === "undefined") return;
  try {
    const fs = require("fs");
    const { execSync } = require("child_process");
    if (!fs.existsSync("/tmp/bounty-data/data/hackerone_data.json")) {
      execSync("git clone --depth 1 https://github.com/arkadiyt/bounty-targets-data.git /tmp/bounty-data", {
        stdio: "ignore",
        timeout: 25000
      });
    }
    if (!fs.existsSync("/tmp/bounty-data/diodb/program-list.json")) {
      execSync("git clone --depth 1 https://github.com/disclose/diodb.git /tmp/bounty-data/diodb", {
        stdio: "ignore",
        timeout: 25000
      });
    }
    if (!fs.existsSync("/tmp/bounty-data/projectdiscovery/dist/data.json")) {
      execSync("git clone --depth 1 https://github.com/projectdiscovery/public-bugbounty-programs.git /tmp/bounty-data/projectdiscovery", {
        stdio: "ignore",
        timeout: 25000
      });
    }
  } catch (_) {}
}

async function fetchLiveFeedText(filename, url, timeoutMs = 25000) {
  if (typeof require !== "undefined" && filename) {
    try {
      const fs = require("fs");
      const path = require("path");
      for (const d of LOCAL_FEED_DIRS) {
        const fullP = path.join(d, filename);
        if (fs.existsSync(fullP)) {
          return fs.readFileSync(fullP, "utf8");
        }
      }
    } catch (_) {}
  }

  const dynamicUrl = `${url}?_cb=${Date.now()}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(dynamicUrl, {
      signal: controller.signal,
      cache: "no-cache",
      headers: { "User-Agent": "BountyRadar-Pro/2.0" }
    });
    clearTimeout(timer);
    if (!res.ok) return "";
    return await res.text();
  } catch (_) {
    clearTimeout(timer);
    return "";
  }
}

async function fetchLiveFeedJson(filename, url, timeoutMs = 25000) {
  const text = await fetchLiveFeedText(filename, url, timeoutMs);
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (_) {
    return null;
  }
}

async function fetchLiveFeed(url, timeoutMs = 25000) {
  const dynamicUrl = `${url}?_cb=${Date.now()}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(dynamicUrl, {
      signal: controller.signal,
      cache: "no-cache",
      headers: { "User-Agent": "BountyRadar-Pro/2.0" }
    });
    clearTimeout(timer);
    return res;
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

async function fetchDiscloseIO() {
  try {
    const list = await fetchLiveFeedJson("program-list.json", FEED_SOURCES.diodb);
    if (!Array.isArray(list)) return [];

    return list.map((p) => {
      // Exclude dead or defunct policy URLs to eliminate false-positive links
      if (String(p.policy_url_status || "").toLowerCase() === "dead") {
        return null;
      }
      const rawUrl = p.policy_url || p.securitytxt_url || p.contact_url || "";
      const normUrl = normalizeUrl(rawUrl);
      if (!normUrl) return null;
      const plat = detectPlatform(normUrl);
      const offersBounty = String(p.offers_bounty || "").toLowerCase() === "yes" || p.offers_bounty === true;
      const pd = String(p.public_disclosure || "").toLowerCase();
      const isPrivate = pd === "nda" || pd === "no" || pd === "discretionary" ||
        (p.program_name || "").toLowerCase().includes("private") ||
        (normUrl || "").toLowerCase().includes("private");
      const hasSafeHarbor = ["full", "partial", "yes"].includes(String(p.safe_harbor || "").toLowerCase());
      const hasHallOfFame = Boolean(p.hall_of_fame);
      const hasSecurityTxt = Boolean(p.securitytxt_url);
      const domains = [];
      const progName = p.program_name || "";
      if (normUrl && plat === "Self-Hosted") {
        try {
          const host = new URL(normUrl).hostname;
          const c = cleanDomain(host, progName);
          if (c && !domains.includes(c)) domains.push(c);
        } catch (_) {}
      }

      const country = detectCountry(normUrl, domains);
      const tags = extractProgramTags(p.program_name, normUrl, plat, domains, {
        isSelfHosted: plat === "Self-Hosted",
        hasBounty: offersBounty,
        hasSwag: Boolean(p.offers_swag),
        isPrivate,
        hasSafeHarbor,
        hasHallOfFame,
        hasSecurityTxt,
        country
      });

      return {
        id: normUrl || p.program_name,
        name: p.program_name || "Unknown Program",
        url: normUrl,
        platform: plat,
        isSelfHosted: plat === "Self-Hosted",
        hasBounty: offersBounty,
        hasSwag: Boolean(p.offers_swag),
        isPrivate,
        hasSafeHarbor,
        hasHallOfFame,
        hasSecurityTxt,
        country,
        tags,
        maxReward: null,
        domains,
        favicon: getFavicon(normUrl)
      };
    }).filter(Boolean);
  } catch (err) {
    console.warn("Failed to fetch Disclose.io feed:", err);
    return [];
  }
}

async function fetchHackerOne() {
  try {
    const list = await fetchLiveFeedJson("hackerone_data.json", FEED_SOURCES.hackerone);
    if (!Array.isArray(list)) return [];

    return list.map((p) => {
      const handle = p.handle || "";
      const normUrl = normalizeUrl(p.url || (handle ? `https://hackerone.com/${handle}` : ""));
      const progName = p.name || handle;
      const domains = [];
      if (p.targets && Array.isArray(p.targets.in_scope)) {
        const invalidH1Types = new Set([
          "APPLE_STORE_APP_ID", "GOOGLE_PLAY_APP_ID", "OTHER_APK", "OTHER_IPA",
          "TESTFLIGHT", "WINDOWS_APP_STORE_APP_ID", "DOWNLOADABLE_EXECUTABLES",
          "CIDR", "IP_ADDRESS", "HARDWARE", "SMART_CONTRACT", "AI_MODEL", "SOURCE_CODE"
        ]);
        for (const t of p.targets.in_scope) {
          if (t.asset_type && invalidH1Types.has(t.asset_type)) continue;
          const c = cleanDomain(t.asset_identifier, progName);
          if (c && !domains.includes(c)) {
            domains.push(c);
          }
        }
      }
      const isPrivate = (p.name || "").toLowerCase().includes("private") ||
        (handle || "").toLowerCase().includes("private") ||
        normUrl.toLowerCase().includes("private");
      const hasBounty = Boolean(p.offers_bounties);
      const hasSwag = Boolean(p.offers_swag);
      const country = detectCountry(normUrl, domains);
      const tags = extractProgramTags(p.name || handle, normUrl, "HackerOne", domains, {
        isSelfHosted: false,
        hasBounty,
        hasSwag,
        isPrivate,
        country
      });

      return {
        id: normUrl || p.name,
        name: p.name || handle,
        url: normUrl,
        platform: "HackerOne",
        isSelfHosted: false,
        hasBounty,
        hasSwag,
        isPrivate,
        country,
        tags,
        maxReward: null,
        domains: domains.slice(0, 150),
        favicon: getFavicon(normUrl)
      };
    });
  } catch (err) {
    console.warn("Failed to fetch HackerOne feed:", err);
    return [];
  }
}

async function fetchProjectDiscovery() {
  try {
    const json = await fetchLiveFeedJson("data.json", FEED_SOURCES.projectdiscovery);
    const list = Array.isArray(json && json.programs) ? json.programs : [];

    return list.map((p) => {
      const normUrl = normalizeUrl(p.url);
      const plat = detectPlatform(normUrl);
      const isPrivate = (p.name || "").toLowerCase().includes("private") || normUrl.toLowerCase().includes("private");
      const hasBounty = Boolean(p.bounty);
      const hasSwag = Boolean(p.swag);
      const progName = p.name || "";
      const domains = [];
      if (Array.isArray(p.domains)) {
        for (const d of p.domains) {
          const c = cleanDomain(d, progName);
          if (c && !domains.includes(c)) {
            domains.push(c);
          }
        }
      }
      const country = detectCountry(normUrl, domains);
      const tags = extractProgramTags(p.name, normUrl, plat, domains, {
        isSelfHosted: plat === "Self-Hosted",
        hasBounty,
        hasSwag,
        isPrivate,
        country
      });

      return {
        id: normUrl || p.name,
        name: p.name || "Unknown Program",
        url: normUrl,
        platform: plat,
        isSelfHosted: plat === "Self-Hosted",
        hasBounty,
        hasSwag,
        isPrivate,
        country,
        tags,
        maxReward: null,
        domains,
        favicon: getFavicon(normUrl)
      };
    });
  } catch (err) {
    console.warn("Failed to fetch ProjectDiscovery feed:", err);
    return [];
  }
}

async function fetchIntigriti() {
  try {
    const list = await fetchLiveFeedJson("intigriti_data.json", FEED_SOURCES.intigriti);
    if (!Array.isArray(list)) return [];

    return list.map((p) => {
      const normUrl = normalizeUrl(p.url);
      const progName = p.name || "";
      const domains = [];
      if (p.targets && Array.isArray(p.targets.in_scope)) {
        const invalidIntiTypes = new Set(["ios", "android", "device", "iprange"]);
        for (const t of p.targets.in_scope) {
          if (t.type && invalidIntiTypes.has(String(t.type).toLowerCase())) continue;
          if (t.endpoint && t.endpoint !== "all") {
            const c = cleanDomain(t.endpoint, progName);
            if (c && !domains.includes(c)) {
              domains.push(c);
            }
          }
        }
      }
      const maxVal = p.max_bounty?.value;
      const hasBounty = typeof maxVal === "number" && maxVal > 0;
      const isPrivate = (p.name || "").toLowerCase().includes("private") || normUrl.toLowerCase().includes("private");
      const country = detectCountry(normUrl, domains);
      const tags = extractProgramTags(p.name, normUrl, "Intigriti", domains, {
        isSelfHosted: false,
        hasBounty,
        hasSwag: false,
        isPrivate,
        country
      });

      return {
        id: normUrl || p.name,
        name: p.name,
        url: normUrl,
        platform: "Intigriti",
        isSelfHosted: false,
        hasBounty,
        hasSwag: false,
        isPrivate,
        country,
        tags,
        maxReward: hasBounty ? `${maxVal} ${p.max_bounty?.currency || "EUR"}` : null,
        domains,
        favicon: getFavicon(normUrl)
      };
    });
  } catch (err) {
    console.warn("Failed to fetch Intigriti feed:", err);
    return [];
  }
}

async function fetchBugcrowd() {
  try {
    const list = await fetchLiveFeedJson("bugcrowd_data.json", FEED_SOURCES.bugcrowd);
    if (!Array.isArray(list)) return [];

    return list.map((p) => {
      const normUrl = normalizeUrl(p.url);
      const progName = p.name || "";
      const domains = [];
      if (p.targets && Array.isArray(p.targets.in_scope)) {
        const invalidBcTypes = new Set(["ios", "android", "hardware", "network", "ip_address", "iot"]);
        for (const t of p.targets.in_scope) {
          if (t.type && invalidBcTypes.has(String(t.type).toLowerCase())) continue;
          if (t.category && invalidBcTypes.has(String(t.category).toLowerCase())) continue;
          const target = t.target || t.uri || "";
          const c = cleanDomain(target, progName);
          if (c && !domains.includes(c)) {
            domains.push(c);
          }
        }
      }
      const hasBounty = typeof p.max_payout === "number" && p.max_payout > 0;
      const isPrivate = (p.name || "").toLowerCase().includes("private") || normUrl.toLowerCase().includes("private");
      const country = detectCountry(normUrl, domains);
      const tags = extractProgramTags(p.name, normUrl, "Bugcrowd", domains, {
        isSelfHosted: false,
        hasBounty,
        hasSwag: false,
        isPrivate,
        country
      });

      return {
        id: normUrl || p.name,
        name: p.name?.trim(),
        url: normUrl,
        platform: "Bugcrowd",
        isSelfHosted: false,
        hasBounty,
        hasSwag: false,
        isPrivate,
        country,
        tags,
        maxReward: hasBounty ? `$${p.max_payout}` : null,
        domains,
        favicon: getFavicon(normUrl)
      };
    });
  } catch (err) {
    console.warn("Failed to fetch Bugcrowd feed:", err);
    return [];
  }
}

async function fetchYesWeHack() {
  try {
    const list = await fetchLiveFeedJson("yeswehack_data.json", FEED_SOURCES.yeswehack);
    if (!Array.isArray(list)) return [];

    return list.map((p) => {
      const normUrl = normalizeUrl(p.url || `https://yeswehack.com/programs/${p.id}`);
      const progName = p.name || "";
      const domains = [];
      if (p.targets && Array.isArray(p.targets.in_scope)) {
        const invalidYwhTypes = new Set(["mobile-application-ios", "mobile-application-android", "mobile-application", "challenge"]);
        for (const t of p.targets.in_scope) {
          if (t.type && invalidYwhTypes.has(String(t.type).toLowerCase())) continue;
          const c = cleanDomain(t.target, progName);
          if (c && !domains.includes(c)) {
            domains.push(c);
          }
        }
      }
      const hasBounty = typeof p.max_bounty === "number" && p.max_bounty > 0;
      const hasSwag = false;
      const isPrivate = (p.name || "").toLowerCase().includes("private") || normUrl.toLowerCase().includes("private");
      const country = detectCountry(normUrl, domains);
      const tags = extractProgramTags(p.name, normUrl, "YesWeHack", domains, {
        isSelfHosted: false,
        hasBounty,
        hasSwag,
        isPrivate,
        country
      });

      return {
        id: normUrl || p.name,
        name: p.name,
        url: normUrl,
        platform: "YesWeHack",
        isSelfHosted: false,
        hasBounty,
        hasSwag,
        isPrivate,
        country,
        tags,
        maxReward: hasBounty ? `€${p.max_bounty}` : null,
        domains,
        favicon: getFavicon(normUrl)
      };
    });
  } catch (err) {
    console.warn("Failed to fetch YesWeHack feed:", err);
    return [];
  }
}

async function fetchAllFeeds() {
  ensureLocalFeedCache();
  const results = await Promise.allSettled([
    fetchDiscloseIO(),
    fetchProjectDiscovery(),
    fetchHackerOne(),
    fetchIntigriti(),
    fetchBugcrowd(),
    fetchYesWeHack(),
    fetchLiveFeedText("wildcards.txt", FEED_SOURCES.wildcards),
    fetchLiveFeedText("domains.txt", FEED_SOURCES.domains)
  ]);

  const map = new Map();
  const domainIndex = new Map();

  // Ingest base programs (first 6 sources)
  for (let i = 0; i < 6; i++) {
    const res = results[i];
    if (res.status === "fulfilled" && Array.isArray(res.value)) {
      for (const item of res.value) {
        if (!item.url && !item.name) continue;
        const key = (item.url || item.name).toLowerCase();
        if (!map.has(key)) {
          map.set(key, item);
        } else {
          const existing = map.get(key);
          if (!existing.maxReward && item.maxReward) existing.maxReward = item.maxReward;
          if (!existing.hasBounty && item.hasBounty) existing.hasBounty = true;
          if (item.isPrivate) existing.isPrivate = true;
          if (item.hasSafeHarbor) existing.hasSafeHarbor = true;
          if (item.hasHallOfFame) existing.hasHallOfFame = true;
          if (item.hasSecurityTxt) existing.hasSecurityTxt = true;
          if (item.country && (!existing.country || existing.country.code === "GL")) {
            existing.country = item.country;
          }
          if (Array.isArray(item.tags) && Array.isArray(existing.tags)) {
            existing.tags = Array.from(new Set([...existing.tags, ...item.tags]));
          }
          if (item.domains && item.domains.length > existing.domains.length) {
            existing.domains = item.domains;
          }
        }
      }
    }
  }

  const PLATFORM_HOSTS = new Set([
    "hackerone.com", "bugcrowd.com", "intigriti.com", "yeswehack.com",
    "hackenproof.com", "bugbounty.ch", "openbugbounty.org", "federacy.com"
  ]);

  // Index base programs by cleaned domains, root domains, and self-hosted hostnames
  for (const p of map.values()) {
    if (Array.isArray(p.domains)) {
      for (const d of p.domains) {
        const clean = cleanDomain(d);
        if (clean) {
          const unstarred = clean.replace(/^\*\.?/, "");
          domainIndex.set(clean, p);
          domainIndex.set(unstarred, p);
          const rootObj = getRootDomainAndOrg(unstarred);
          if (rootObj && rootObj.root && !SHARED_INFRASTRUCTURE_ROOTS.has(rootObj.root) && !domainIndex.has(rootObj.root)) {
            domainIndex.set(rootObj.root, p);
          }
        }
      }
    }
    // Only index program URL if it is self-hosted (NOT a multi-tenant platform)
    if (p.url && (p.isSelfHosted || p.platform === "Self-Hosted")) {
      try {
        const host = new URL(p.url).hostname.replace(/^www\./, "").toLowerCase();
        if (host && !PLATFORM_HOSTS.has(host) && !SHARED_INFRASTRUCTURE_ROOTS.has(host)) {
          domainIndex.set(host, p);
          const rootObj = getRootDomainAndOrg(host);
          if (rootObj && rootObj.root && !SHARED_INFRASTRUCTURE_ROOTS.has(rootObj.root) && !domainIndex.has(rootObj.root)) {
            domainIndex.set(rootObj.root, p);
          }
        }
      } catch (_) {}
    }
  }

  // Ingest In-Scope Wildcards (Result #6) - Normalize to apex wildcards
  if (results[6] && results[6].status === "fulfilled" && typeof results[6].value === "string") {
    const wildcards = results[6].value.split("\n").map(s => s.trim()).filter(Boolean);
    for (const w of wildcards) {
      const parsed = getRootDomainAndOrg(w);
      if (!parsed || !parsed.root) continue;
      if (SHARED_INFRASTRUCTURE_ROOTS.has(parsed.root)) continue;

      const matched = domainIndex.get(parsed.root);
      if (matched && isAllowedVendorDomain(parsed.root, matched.name)) {
        const wildcardRoot = `*.${parsed.root}`;
        if (!matched.domains.includes(wildcardRoot)) matched.domains.push(wildcardRoot);
        matched.isWildcard = true;
      }
    }
  }

  // Ingest In-Scope Domains (Result #7) - Ensure apex domain presence only (no subdomains)
  if (results[7] && results[7].status === "fulfilled" && typeof results[7].value === "string") {
    const domains = results[7].value.split("\n").map(s => s.trim()).filter(Boolean);
    for (const d of domains) {
      const parsed = getRootDomainAndOrg(d);
      if (!parsed || !parsed.root) continue;
      if (SHARED_INFRASTRUCTURE_ROOTS.has(parsed.root)) continue;

      const matched = domainIndex.get(parsed.root);
      if (matched && isAllowedVendorDomain(parsed.root, matched.name)) {
        if (!matched.domains.includes(parsed.root)) {
          matched.domains.push(parsed.root);
        }
      }
    }
  }

  // Ensure isWildcard and tag consistency + eliminate false-positive bare TLDs
  const cleanList = [];
  const invalidNames = new Set([
    "com", "co", "org", "net", "io", "gov", "gob", "edu", "ac", "biz", "info", "me",
    "ai", "app", "dev", "mil", "int", "arpa", "www", "ltd", "plc", "null", "undefined"
  ]);

  for (const prog of map.values()) {
    // Defense: Disallow any Target Asset fake programs
    if (prog.isTargetAsset || prog.platform === "Target Asset") continue;
    const n = (prog.name || "").toLowerCase().trim();
    const u = (prog.url || "").toLowerCase().trim();

    // Skip false-positive bare TLDs or invalid names
    if (invalidNames.has(n) || n.length < 2) continue;
    if (u === "https://com" || u === "https://co.uk" || u === "https://com.au" || u === "https://com.br" || u === "https://biz.pl" || u === "https://me.uk" || u.endsWith(".com/.") || u.endsWith(".co/.")) continue;
    try {
      const parsedUrl = new URL(u);
      const hParts = parsedUrl.hostname.split(".").filter(Boolean);
      if (hParts.length <= 1) continue;
      if (hParts.length === 2 && (invalidNames.has(hParts[0]) || MULTI_PART_PREFIXES.has(hParts[0]))) continue;
      if (SHARED_INFRASTRUCTURE_ROOTS.has(parsedUrl.hostname)) continue;
    } catch (_) {
      continue;
    }

    // Retain strictly root apex domains and wildcard apex domains (filter out all subdomains)
    if (Array.isArray(prog.domains)) {
      const rootSet = new Set();
      for (const d of prog.domains) {
        const c = cleanDomain(d, prog.name);
        if (c) rootSet.add(c);
      }
      prog.domains = Array.from(rootSet);
    }

    if (prog.domains && prog.domains.some(d => d.startsWith("*"))) {
      prog.isWildcard = true;
      if (Array.isArray(prog.tags) && !prog.tags.includes("wildcard")) {
        prog.tags.push("wildcard");
      }
    }

    cleanList.push(prog);
  }

  return cleanList;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    detectPlatform,
    normalizeUrl,
    detectCountry,
    cleanDomain,
    getRootDomainAndOrg,
    isAllowedVendorDomain,
    TLD_COUNTRY_MAP,
    SHARED_INFRASTRUCTURE_ROOTS,
    VALID_TLDS,
    PLATFORM_VENDOR_MAP,
    fetchLiveFeed,
    getFavicon,
    fetchAllFeeds
  };
}

