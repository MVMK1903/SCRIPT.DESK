'use strict';
// Parser extracted verbatim from the approved browser source. No DOM or persistence.
function parseDraft(els){
const U=s=>String(s||'').trim().toUpperCase();
const newScene=o=>({...o,flags:[]});
const TIMES=['MOMENTS LATER','CONTINUOUS','MIDNIGHT','AFTERNOON','MORNING','EVENING','SUNRISE','SUNSET','MAGIC HOUR','NIGHT','DAWN','DUSK','NOON','AFTN','MRNG','EVNG','EVE','MNG','DAY','LATER','SAME TIME'];
const IE_RE=/^\s*(?:\d+[A-Z]?[.)]?\s+)?(INT\.?\s*\/\s*EXT|EXT\.?\s*\/\s*INT|INT\s*\.\s*EXT|INT\s*-\s*EXT|I\s*[\/.]\s*E|E\s*[\/.]\s*I|INT|EXT|EST)\b\.?\s*[\/\-–.]?\s*(.*)$/i;
const SCN_RE=/^\s*(?:SCENE|SCN|SC)\s*\.?\s*(?:NO|NUMBER|NUM|#)?\s*[.:#\-]*\s*(\d+(?:\s?[A-Z](?![A-Z]))?(?:\s*(?:&|,|AND|\/)\s*\d+(?:\s?[A-Z](?![A-Z]))?)*)(?![0-9])\s*[.:)\-–]*\s*(.*)$/i;
const SCN_IN_RE=/^\s*(?:సీన్|సీను|దృశ్యం|సన్నివేశం|दृश्य|सीन|காட்சி|രംഗം|ದೃಶ್ಯ)\s*(?:నెం|నంబర్|నెంబర్|सं|संख्या|எண்)?\s*[.:#\-]*\s*(\d+(?:\s?[A-Z](?![A-Z]))?(?:\s*(?:&|,)\s*\d+(?:\s?[A-Z](?![A-Z]))?)*)\s*[.:)\-–]*\s*(.*)$/i;
const NOT_CHAR=/^(CUT TO|FADE|DISSOLVE|INTERCUT|INTER CUT|CONTINUED|CONT'?D|THE END|BLACK|SONG|MONTAGE|SUPER|TITLE|FLASH ?BACK|BACK TO|END OF|INTERVAL|LATER|MORNING|NIGHT|DAY|EXT|INT|SCENE|SMASH CUT|MATCH CUT|V\.?O\.?|O\.?S\.?)\b/;
function parseRest(rest){let r=' '+U(rest).replace(/[–—]/g,'-')+' ';let time='';let note='';
  const ic=r.match(/[,(]?\s*(INTER ?CUTS?(?: OF| WITH)?[^,)]*)\)?/);if(ic){note=ic[1].trim();r=r.replace(ic[0],' ')}
  for(const t of TIMES){const re=new RegExp('(^|[\\s\\-/.,(])'+t.replace(/ /g,'\\s+')+'(?=$|[\\s\\-/.,)])');const m=r.match(re);if(m){time=t;r=r.slice(0,m.index)+m[1]+' '+r.slice(m.index+m[0].length);break}}
  let loc=r.replace(/\s+\d+[A-Z]?\s*$/,'').replace(/^[\s\-\/.,:]+|[\s\-\/.,:]+$/g,'').replace(/\s*-\s*$/,'').replace(/\s{2,}/g,' ').replace(/\s+-\s+-\s+/g,' - ').trim();
  loc=loc.replace(/^-\s*|\s*-$/g,'').trim();
  return {time,loc,note}}
function parseIE(line){const t=line.trim();if(!t||t.length>140)return null;const m=t.match(IE_RE);if(!m)return null;
  const raw=m[1];const isUpper=raw===raw.toUpperCase();if(!isUpper&&t.length>70)return null;
  let ie=U(raw).replace(/\s|\./g,'').replace('INT-EXT','INT/EXT').replace('INTEXT','INT/EXT');if(ie==='IE')ie='I/E';if(ie==='EI')ie='E/I';if(ie==='I/E'||ie==='E/I'||ie==='EXT/INT')ie=ie==='EXT/INT'?'EXT/INT':ie==='E/I'?'EXT/INT':'INT/EXT';
  const r=parseRest(m[2]||'');return Object.assign({ie},r)}
const APPS_RE='celtx|final\\s*draft|writerduet|writer\\s*duet|fade\\s*in(?:\\s*pro)?|highland(?:\\s*2)?|scrivener|arc\\s*studio|trelby|fountain|movie\\s*magic(?:\\s*screenwriter)?|screenwriter|studiobinder|studio\\s*binder|writersolo|writer\\s*solo|amazon\\s*storywriter|storywriter|kit\\s*scenarist|scenarist|scriptation|slugline|savage|quoll\\s*writer|screenplay\\.com|filmustage|nolan\\s*ai|chatgpt|sudowrite|google\\s*docs?|microsoft\\s*word|ms\\s*word|wps\\s*office|libreoffice|pages';
const APP_MARK_RE=new RegExp('^\\W*(?:(?:created|written|made|generated|exported|printed|typed|formatted|produced|prepared|powered|converted|downloaded|saved|edited)\\s+(?:using|with|in|by|from|on|via)\\s+(?:the\\s+)?(?:'+APPS_RE+')(?:\\s+[\\d.]+)?(?:\\s+(?:demo|trial|free|mobile|app|version|software))*|(?:'+APPS_RE+')\\s+(?:demo|trial|free\\s+version|watermark)|(?:www\\.)?(?:celtx|writerduet|finaldraft|fadeinpro|studiobinder|arcstudiopro|scrivener)\\.(?:com|io|co|app)(?:\\/\\S*)?|screenplay\\s+(?:created|written|made)\\s+(?:using|with|in)\\s+(?:'+APPS_RE+'))\\W*$','i');
/* lines a writing app leaves in the text: "Created using Celtx", "Written in Final Draft", page "CONTINUED:" / "(MORE)", "Page 3 of 90", bare page numbers */
function stripAppMarks(text){let n=0;const keep=[];
  String(text||'').split('\n').forEach(l=>{const s=l.trim();
    if(s&&s.length<90&&(APP_MARK_RE.test(s)||/^\(?(?:CONTINUED|MORE)\)?:?$/i.test(s)||/^page\s+\d+(?:\s*(?:of|\/)\s*\d+)?$/i.test(s))){n++;return}
    keep.push(l)});
  return {text:keep.join('\n'),n}}
function detectScenes(text){
  const _sm=stripAppMarks(String(text||'').replace(/\r\n?/g,'\n'));text=_sm.text;
  text=String(text||'').replace(/\r\n?/g,'\n').replace(/\t/g,'    ').replace(/ /g,' ').replace(/[​﻿]/g,'');
  /* "12.INT. ROOM" (number glued to the heading) is read as "12 INT. ROOM" */
  text=text.replace(/^([ ]*)(\d+[A-Z]?)[.)](?=(?:INT|EXT|I\/E|E\/I|EST)\b)/gim,'$1$2 ');
  /* when nearly every numbered heading prints its number twice ("11 EXT. ..." for scene 1, "1010 INT. ..." for scene 10), read each once */
  {const re=/^([ ]*)(\d+[A-Z]?)([ ]+(?:INT|EXT|I\/E|E\/I|EST)\b)/gim;let tot=0,dbl=0,m2;const isD=n=>n.length%2===0&&n.slice(0,n.length/2)===n.slice(n.length/2);
   while((m2=re.exec(text))){tot++;if(isD(m2[2]))dbl++}
   if(tot>=5&&dbl>=tot*0.8)text=text.replace(re,(x,sp,n,rest)=>sp+(isD(n)?n.slice(0,n.length/2):n)+rest)}
  /* scenes 1 to 9 can print as 11, 22 ... 99 while later numbers are normal: "22" right after scene 1 is scene 2 (a scene or two may be missing in between), but "11" after scene 10 is really 11 */
  {let last=0;text=text.replace(/^([ ]*)(\d+)([A-Z]?)([ ]+(?:INT|EXT|I\/E|E\/I|EST)\b)/gim,(x,sp,n,sfx,rest)=>{let v=parseInt(n,10);
    if(/^([1-9])\1$/.test(n)&&last<10&&parseInt(n[0],10)>last&&parseInt(n[0],10)<=last+3&&!sfx){v=parseInt(n[0],10);n=n[0]}
    last=v;return sp+n+sfx+rest})}
  const L=text.split('\n');mineCues(L);const scenes=[];let cur=null;const front=[];
  const nextNon=(i)=>{for(let j=i+1;j<L.length&&j<i+5;j++){if(L[j].trim())return j}return -1};
  for(let i=0;i<L.length;i++){let line=L[i];
    /* scene numbers printed on both sides ("1 1 EXT. ..." or "1 EXT. ... 1") are read as one number */
    line=line.replace(/^(\s*)(\d+[A-Z]?)[.)]?\s+\2[.)]?\s+(?=\S)/,'$1$2 ');{const mt=line.trim().match(/^(\d+[A-Z]?)[.)]?\s+((?:INT|EXT|I\/E|E\/I|EST)\b.*?)\s+\1[.)]?$/i);if(mt)line=mt[1]+' '+mt[2]}
    const t=line.trim();
    let m=t.length<=150?(t.match(SCN_RE)||t.match(SCN_IN_RE)):null;
    if(m&&!/^\s*\w+\s+\d+\s+[a-z]{3,}\s+[a-z]/.test(t)){
      const no=U(m[1]).replace(/\s+/g,' ').replace(/\s*(&|AND|,|\/)\s*/g,' & ');let rest=(m[2]||'').trim();let h={ie:'',time:'',loc:'',note:''};
      const ie=rest?parseIE(rest):null;
      if(ie)h=ie;else if(rest){const r=parseRest(rest);h.time=r.time;h.loc=r.loc;h.note=r.note}
      let heading=t;
      if(!h.ie){const j=nextNon(i);if(j>0){const ie2=parseIE(L[j]);if(ie2){h=Object.assign(h,{ie:ie2.ie,time:ie2.time||h.time,loc:ie2.loc||h.loc,note:ie2.note||h.note});heading+='  '+L[j].trim();i=j}}}
      if(h.ie&&!h.loc){const j=nextNon(i);if(j>0&&L[j].trim().length<60&&!/[.!?]$/.test(L[j].trim())&&!parseIE(L[j])&&!SCN_RE.test(L[j].trim())){h.loc=U(L[j].trim().replace(/[()]/g,' ').replace(/\s+/g,' '));heading+='  '+L[j].trim();i=j}}
      cur=newScene({no,ie:h.ie,time:h.time,loc:h.loc,notes:h.note,heading});cur._lines=[];scenes.push(cur);continue}
    const ie=parseIE(line);
    if(ie&&(ie.loc||ie.time)&&U(t.split(/\s/)[0]).match(/^(\d+[A-Z]?[.)]?|INT|EXT|EST|I\/E|E\/I|INT\.?\/EXT\.?|EXT\.?\/INT\.?|INT\.EXT\.?)/)){
      const num=(t.match(/^(\d+[A-Z]?)[.)]?\s/)||[])[1]||'';
      cur=newScene({no:num,ie:ie.ie,time:ie.time,loc:ie.loc,notes:ie.note,heading:t});cur._lines=[];scenes.push(cur);continue}
    const bk=t.length<=170?t.match(/^(\d+[A-Z]?)\s+(\S.*?)\s+\1$/):null;
    if(bk&&!/^\(?(CONTINUED|CONT'?D|MORE)\b/i.test(bk[2])&&/^[A-Z][A-Z'’.:\-]+(\s|$)/.test(bk[2])){const tm=(U(bk[2]).match(/^(DAY|NIGHT|DAWN|DUSK|MORNING|EVENING|AFTERNOON|SUNRISE|SUNSET|MAGIC HOUR|CONTINUOUS|LATER)\b/)||[])[1]||'';
      cur=newScene({no:U(bk[1]),time:tm,heading:t,flags:['This heading has no INT/EXT or location. Add them in Scene list check.']});cur._lines=[];scenes.push(cur);continue}
    {const nm=t.length<=110?t.match(/^(\d+[A-Z]?)[.)]?\s+([A-Z][A-Z0-9 ,.'’()&\/]*?)\s*[-–]\s*((?:DAY|NIGHT|MORNING|EVENING|AFTERNOON|DAWN|DUSK|SUNRISE|SUNSET|LATER|CONTINUOUS)(?:\s*\/\s*(?:DAY|NIGHT|MORNING|EVENING|AFTERNOON|DAWN|DUSK))?)$/):null;
     /* "26  GROCERY SUPER MARKET, HYDERABAD - DAY/NIGHT": a numbered heading that has a place and a time but no INT or EXT */
     if(nm&&nm[2].length>2&&!/^(CONTINUED|CONT'?D|MORE)\b/.test(nm[2])){cur=newScene({no:U(nm[1]),time:U(nm[3]).replace(/\s+/g,''),loc:U(nm[2]).replace(/\s+/g,' ').trim(),heading:t,flags:['This heading has no INT/EXT. Add it in Scene list check.']});cur._lines=[];scenes.push(cur);continue}}
    if(cur)cur._lines.push(line);else front.push(line)}
  /* pages after "THE END" (publisher's notes, essays, credits) are not part of the last scene */
  let back='';
  {const last=scenes[scenes.length-1];if(last){const ls=last._lines;let e=-1;
    for(let i=0;i<ls.length;i++){const t=ls[i].trim();if(t&&t.length<40&&t===t.toUpperCase()&&/^[-–—*\s]*(?:THE\s+END|END(?:\s+OF\s+(?:THE\s+)?(?:SCRIPT|SCREENPLAY|FILM|MOVIE|DRAFT))?|FIN)[.\s\-–—*]*$/.test(t)){e=i;break}}
    if(e>=0){const rest=ls.slice(e+1);if(rest.filter(x=>x.trim()).length>=40){back=rest.join('\n').trim();last._lines=ls.slice(0,e+1)}}}}
  const numbered=scenes.filter(s=>s.no).length;const mixed=numbered>=scenes.length/2;let last=0,lastNo='';const used=new Set(scenes.map(s=>U(s.no)).filter(Boolean));
  scenes.forEach(s=>{while(s._lines.length&&!s._lines[0].trim())s._lines.shift();while(s._lines.length&&!s._lines[s._lines.length-1].trim())s._lines.pop();
    s.text=s._lines.join('\n');delete s._lines;
    if(!s.no){if(mixed&&lastNo){const b=(lastNo.match(/\d+/)||[''])[0]||String(last);let c=65;while(used.has(b+String.fromCharCode(c))&&c<90)c++;s.no=b+String.fromCharCode(c);used.add(s.no);s.flags=['This heading had no scene number in the script, so it was numbered '+s.no+'. Check it.']}
      else{last=Math.floor(last)+1;s.no=String(last)}}
    else{const n=parseInt(s.no);if(!isNaN(n))last=n}
    lastNo=s.no;s.cues=extractCues(s.text)});
  /* a number used twice: the script either comes back to that scene after a cutaway, or two scenes share a number */
  {const first={};scenes.forEach(s=>{const k=U(s.no),f=first[k];if(!f){first[k]=s;return}
    const back=f.loc&&U(f.loc)===U(s.loc);
    s.flags=[...(s.flags||[]),back?`The script comes back to scene ${s.no} here (same number and place). Merge it into scene ${s.no} in Full script, or give it its own number.`:`Scene number ${s.no} is used twice in the script. Give one of them a new number.`]})}
  return {front:front.join('\n').trim(),scenes,removed:_sm.n,back}}
/* Lines in capitals that are not character names: sound effects, screen or phone text, editing notes, shouted lines */
const NOT_CUE_W=/(^|[\s'-])(CALLING|CALLS|SCREEN|CUTS?|IMPACT|STOP|SOUNDS?|SFX|NOISE|MUSIC|BGM|TITLES?|CARD|TEXT|INSERT|ANGLE|POV|CLOSE ?UP|SHOTS?|MONTAGE|VFX|SLOW MOTION|FREEZE|BLACKOUT|SILENCE|PAUSE|BEAT|BANG|BOOM|CRASH|THUD|BEEP|KNOCK|HONK|SCREAMS?|RINGING|RINGS|LATER|CONTINUOUS|FLASHBACK|FLASH|MY|ME|YOU|YOUR|WE|US|OUR|IS|ARE|WAS|WERE|AM|DON'?T|CAN'?T|WON'?T|I'?M|IT'?S|THIS|THAT|WHAT|WHY|HOW|HERE|THERE|PLEASE|HELP|KILLED|KILL)(?=$|[\s'-])/;
const OBJ_W=/(^|[\s'-])(MOBILE|PHONE|CELLPHONE|SIGN|SIGNS|SIGNBOARD|SIGN BOARD|NOTICE BOARD|DISPLAY BOARD|NAME BOARD|NAMEPLATE|POSTER|DISPLAY|CAPTION|SUBTITLES?|MESSAGES?|SMS|WHATSAPP|NOTIFICATION|INCOMING|MISSED CALL|VIDEO CALL|BANNER|HOARDING|HEADLINES?|NEWSPAPER|ALARM|SIREN|HORN|EMAIL|SCREENSHOT|LOGO|LABEL|TICKER|BREAKING|RINGTONE|VOICEMAIL|CALLER ID|SUPERIMPOSED?)(?=$|[\s'-])/;
const PERSON_W=/(^|[\s'-])(BOY|BOYS|GIRL|GIRLS|MAN|MEN|WOMAN|WOMEN|LADY|GUY|OWNER|SELLER|VENDOR|KEEPER|GUARD|DRIVER|WALA|WALLAH|BOSS|AGENT|OFFICER|ANCHOR|READER|REPORTER|OPERATOR|MECHANIC|UNCLE|AUNTY|AUNTIE|FRIEND|FATHER|MOTHER|BROTHER|SISTER|SON|DAUGHTER|WIFE|HUSBAND|INSPECTOR|CONSTABLE|DOCTOR|NURSE|TEACHER|STUDENT|MANAGER|CLERK|PEON|WORKER|HAWKER|SALESMAN|SALESGIRL|CUSTOMER)(?=$|[\s'-])/;
/* More lines in capitals that are not people: places and objects named alone, shot notes, time-of-day tags, scene headings and addresses */
const NOT_CUE_X=/^(?:WINDOW|TABLE|DOORWAY|BAR|BACKROOM|KITCHEN TABLE|CHAMPAGNE|POLICE CAR|CORRIDOR|DELETED|WHEN|VARIATION|TIME LAPSE|POST CREDITS?(?: SCENE)?|SUB COUNT'?D \d+|[A-Z])$|^(?:CLOSE ON|LARGE ?CLOSE ?UP|INSIDE|OUTSIDE|ENTRANCE OF|QUICK CUTAWAY|NEXT (?:MORNING|AFTERNOON|DAY|NIGHT)|SAME TIME)\b|(?:^|\s)-\s*$|^-|--|\b(?:INT|EXT)\.|\b(?:CONTINUOUS|CONTINOUS|MOMENTS? LATER|DAY|NIGHT|MORNING|AFTERNOON|EVENING|DAWN|DUSK)\s*$|\d{4,}/;
const CUE_OBJ_END=/(?:^|[\s'’])(?:FACES?|HANDS?|EYES|PLATE|PAN|BOX|BOOK|DUMPSTER|STOREFRONTS?|FLOOR|BEDROOM|CLOSET|PROFILE|TABLE|DESK|TREE|WALL|WINDOW|STREET|ROAD|TRUCK|SNAPSHOT|STAGE|GARLIC)$|(?:DESK|STOREFRONTS?)$/;
const CUE_POSS_OBJ=/['’]S\s*(?:[A-Z]+\s+)*(?:FACE|FACES|HAND|HANDS|EYES?|HEAD|BODY|FEET|FOOT|ARMS?|LEGS?|MOUTH|LIPS|BACK|PROFILE|FORM|SHADOW|REFLECTION|SHOES?|CAR|TRUCK|PHONE|LAPTOP|BAG|HOUSE|HOME|OFFICE|DESK|TABLE|BED|BEDROOM|ROOM|KITCHEN|DOOR|CLOSET|PLATE|PHOTO|PICTURE|NAME|TIRED FACE)$/;
function looksLikeName(b){b=String(b||'').trim();if(!b)return false;if(NOT_CUE_X.test(b))return false;
  if(/\.{2,}|…/.test(b))return false;
  if(/^(?:IN|ON|AT|INSIDE|OUTSIDE|ECU|XCU|CU|INSERT|ANGLE|WIDE|CLOSE|POV)\s+\S/.test(b)&&b.split(/\s+/).length>=2&&!/^(?:ON|IN)\s+(?:TV|PHONE|RADIO|SCREEN)$/.test(b))return false;
  if(/\.\s+\S/.test(b.replace(/\b(?:MR|MRS|MS|DR|SR|JR|ST|PROF|CAPT|COL|GEN|SGT|DET|OFC|LT|[A-Z])\.\s+/g,'')))return false;
  if((CUE_POSS_OBJ.test(b)||CUE_OBJ_END.test(b))&&!/\s(?:AT|ON|IN|BY|NEAR)\s/.test(b))return false;
  {const w=b.split(/\s+/);if(w.length===4&&!/[\d&'’\-]/.test(b)&&!/\s(?:ON|AT|IN|OF|THE|TO|FROM|WITH|AND)\s/.test(b))return false}if(/[.!?,…:]$/.test(b)&&!/(^|\s)(MR|MRS|MS|DR|SR|JR|ST)\.$/.test(b))return false;if(/([A-Z])\1\1/.test(b))return false;if(NOT_CUE_W.test(b)||NOT_CHAR.test(b))return false;if(OBJ_W.test(b)&&!PERSON_W.test(b))return false;return true}
/* Character names that the capital-letters rule cannot see: scripts in Telugu, Hindi and other languages without capitals, and scripts that write "Akash: text" on one line.
   A name is learned from the script itself: a short line that keeps coming back and is followed by dialogue, or a name that keeps coming back before a colon. */
let CUE_X=new Set(),CUE_IN=new Set(),CUE_DUAL=new Map(),CUE_ALIAS=new Map();
const INLINE_RE=/^([^\s:：()\d][^:：()\d]{0,22}?)\s*(\([^)]{0,30}\))?\s*[:：]\s+(\S.*)$/;
function mineCues(L){
  const solo={},soloNext={},inl={};let inlTotal=0;
  for(let i=0;i<L.length;i++){const t=L[i].trim();if(!t||t.length>400)continue;
    if(SCN_RE.test(t)||SCN_IN_RE.test(t)||parseIE(t))continue;
    const m=t.match(INLINE_RE);
    if(m){const nm=m[1].trim();if(nm.split(/\s+/).length<=3&&!/[.!?,;…"“”]$/.test(nm)&&!/^(NOTE|INT|EXT|SCENE|TITLE|SUPER|SUBTITLE|CUT TO|FADE IN|FADE OUT)$/i.test(nm)){inl[nm]=(inl[nm]||0)+1;inlTotal++}continue}
    if(t.length<=26&&t.split(/\s+/).length<=3&&!/[.!?,;:…\d"“”(]/.test(t)){solo[t]=(solo[t]||0)+1;let j=i+1;if(j<L.length&&L[j].trim()&&L[j].trim()!==t)soloNext[t]=(soloNext[t]||0)+1}}
  CUE_X=new Set();CUE_IN=new Set();CUE_DUAL=new Map();CUE_ALIAS=new Map();
  const need=Math.max(5,Math.round(L.length/1500));
  const known=n=>solo[n]>=3&&soloNext[n]>=solo[n]*0.6;
  /* two columns printed on one line (dual dialogue): "WALT LINDA" when WALT and LINDA are each a name on their own */
  {const pairs=new Map();Object.keys(solo).forEach(n=>{if(solo[n]<2||n!==n.toUpperCase())return;const w=n.split(/\s+/);if(w.length>=2&&w.length<=3&&w.every(x=>/^[A-Z][A-Z'’.\-]+$/.test(x)&&known(x)))pairs.set(n,w)});if(pairs.size>=3)pairs.forEach((w,n)=>CUE_DUAL.set(n,w))}
  /* a name printed twice, once in another script's letters ("Qjgku FARHAN"): read it as the plain name when that name is also a cue by itself */
  Object.keys(solo).forEach(n=>{const m=n.match(/^(\S+)\s+([A-Z][A-Z0-9 .'’\-&]+)$/);if(m&&/[a-z]/.test(m[1])&&solo[n]>=3&&known(m[2]))CUE_ALIAS.set(n,m[2])});
  Object.keys(solo).forEach(n=>{if(!CUE_ALIAS.has(n)&&solo[n]>=need&&soloNext[n]>=solo[n]*0.6&&(/[^\x00-\x7F]/.test(n)||(n!==n.toUpperCase()&&solo[n]>=need*2)))CUE_X.add(n)});
  if(inlTotal>=15)Object.keys(inl).forEach(n=>{if(inl[n]>=3)CUE_IN.add(n)});
}
function cueOf(t){const s=t.trim().replace(/^[.,'’`·•*\s]+(?=[A-Z])/,'').replace(/^([A-Z][A-Z .'’\-]{1,28}?)\s+(?:V\.?\s?O|O\.?\s?S)\.?(?:\s+\d+)?(?=[:^]?$)/,'$1');if(!s||s.length>34)return null;if(CUE_ALIAS.has(s))return CUE_ALIAS.get(s);if(CUE_X.has(s))return s;const b=s.replace(/\(.*?\)/g,'').replace(/[:^]$/,'').trim().replace(/^([A-Z][A-Z .'’\-]{1,28}?)\s+(?:V\.?\s?O|O\.?\s?S)\.?(?:\s+\d+)?$/,'$1');
  if(!b||b!==b.toUpperCase()||!/[A-Z]/.test(b)||!/^[A-Z0-9 .'’\-&]+$/.test(b))return null;if(b.split(/\s+/).length>4)return null;if(NOT_CHAR.test(b))return null;if(!looksLikeName(b))return null;return b.replace(/\s+/g,' ')}
function classify(lines){const out=[];let mode='a',justCue=false;
  const nextNon=i=>{for(let j=i+1;j<lines.length&&j<i+4;j++){const x=lines[j].trim();if(x)return x}return ''};
  for(let i=0;i<lines.length;i++){const t=lines[i].trim();
    if(!t){out.push(['b','']);if(mode==='d'&&!justCue)mode='a';continue}
    if(CUE_IN.size){const mm=t.match(INLINE_RE);if(mm&&CUE_IN.has(mm[1].trim())){out.push(['chr',U(mm[1])]);if(mm[2])out.push(['par',mm[2]]);out.push(['dia',mm[3]]);mode='d';justCue=false;continue}}
    if(mode==='d'){if(/^\(.*\)$/.test(t)){out.push(['par',t]);justCue=true;continue}if(cueOf(t)&&nextNon(i)&&!justCue){out.push(['chr',t]);justCue=true;continue}out.push(['dia',t]);justCue=false;continue}
    if(/^[A-Z .]+TO:$|^(FADE (IN|OUT)|CUT TO BLACK|INTERCUT|INTER CUT)\b.*$/.test(t)&&t===t.toUpperCase()){out.push(['trn',t]);continue}
    const nx=nextNon(i);
    if(cueOf(t)&&nx&&!cueOf(nx)&&!parseIE(nx)&&!SCN_RE.test(nx)){out.push(['chr',t]);mode='d';justCue=true;continue}
    out.push(['act',t])}
  return out}
function extractCues(text){const c=new Set();classify(text.split('\n')).forEach(([k,t])=>{if(k==='chr'){const n=cueOf(t);if(n){const d=CUE_DUAL.get(n);if(d)d.forEach(x=>c.add(x));else c.add(n)}}});return [...c]}

function wrNumbers(els){const res={};const used=new Set(els.filter(e=>e.t==='h'&&e.n).map(e=>U(e.n)));let last=0,lastNo='';
  els.forEach((e,i)=>{if(e.t!=='h')return;let no;
    if(e.n){no=U(e.n);const v=parseInt(no);if(!isNaN(v))last=v}
    else{const c=last+1;if(!used.has(String(c))){no=String(c);last=c}else{const b=(String(lastNo).match(/^\d+/)||[String(last)])[0];let k=65;while(used.has(b+String.fromCharCode(k))&&k<90)k++;no=b+String.fromCharCode(k)}}
    used.add(no);res[i]=no;lastNo=no});return res}
function parenOf(x){x=x.trim();return x.startsWith('(')?x:'('+x+(x.endsWith(')')?'':')')}
function elsToScript(els){const L=[];const nums=wrNumbers(els);els.forEach((e,i)=>{const x=String(e.x||'').trim();if(!x)return;
  if(e.t==='h'){const u=U(x);L.push('',parseIE(u)?`${nums[i]}. ${u}`:`SCENE NO ${nums[i]} ${u}`,'')}
  else if(e.t==='c')L.push('',U(x));else if(e.t==='p')L.push(parenOf(x));else if(e.t==='d')L.push(x);
  else if(e.t==='t')L.push('',U(x),'');else L.push('',e.t==='s'?U(x):x)});
  return L.join('\n').replace(/\n{3,}/g,'\n\n').trim()}

function omSkip(els){const out=new Array(els.length).fill(false);let om=false;els.forEach((e,i)=>{if(e.t==='h')om=!!e.om;else if(om)out[i]=true});return out}
function wxLive(els){const sk=omSkip(els);return els.filter((e,i)=>!sk[i]&&!(e.t==='h'&&e.om))}

const parsed=detectScenes(elsToScript(wxLive(els)));
parsed.roles=parsed.scenes.map(s=>classify(s.text.split("\n")).map(([kind])=>kind));
return parsed;
}
module.exports={parseDraft};
