// Offline integration test. No real customers, Redis, email sends or API keys.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const {Redis} = require("@upstash/redis");
const now = Date.now(), day = 86400000;
const fixture = {e:"reader@example.org",s:"customer-success",st:"panic",n:"Alex"};
const claims = new Set(["quiz-contact:checkout@example.org"]), sent = [];
const env = { CRON_SECRET:"fixture", MAILERLITE_API_KEY:"fake", RESEND_API_KEY:"fake" };
const cache = {
  "next/server": {NextResponse:Response},
  "resend": {Resend:class {emails = {send:async note=>{
    if(note.to==="failed@example.org")return {error:{message:"test"}};
    sent.push(note); return {error:null};
  }}}},
  "lib/buyer-followups":{runBuyerFollowups:async()=>({})},
  "lib/stash":{claimOnce:async key=>{if(claims.has(key))return false;claims.add(key);return true}},
  "@upstash/redis":{Redis},
};
function load(key) {
  if(cache[key])return cache[key];
  const source=fs.readFileSync(key+".ts","utf8");
  const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const exports={};
  const resolve=id=>id.startsWith("@/")?load(id.slice(2)):id.startsWith(".")?load(path.join(path.dirname(key),id)):id==="crypto"?require("crypto"):load(id);
  const lookup=async url=>{
    const email=decodeURIComponent(url.split("/").pop());
    if(email.startsWith("offline"))throw Error("mock network failure");
    return Response.json({data:{status:email.startsWith("optout")?"unsubscribed":"active",fields:email.startsWith("paid")?{customer_product:"Pivot Report"}:{}}});
  };
  new Function("exports","require","process","fetch",js)(exports,resolve,{env},lookup);
  return cache[key]=exports;
}
async function check(){
  const quiz=load("lib/quiz"), mail=load("lib/email"), log=load("lib/quiz-log");
  const client=new Redis({request:async()=>({result:[JSON.stringify(fixture),String(now)]})},{enableAutoPipelining:false});
  const [row,score]=await client.zrange("fixture",0,1,{byScore:true,withScores:true});
  assert.deepEqual(log.decodeCompletion(row,score),log.decodeCompletion(JSON.stringify(fixture),now));
  assert.equal(log.decodeCompletion(row,score).email,fixture.e);
  assert.equal(log.decodeCompletion("oops",score),null);
  const pages=[];
  for (const top of Object.values(quiz.PATHS)) {
    for (const stage of ["private","guilt","permission","panic","action",undefined]) {
      for (const step of [2,6]) {
        const note=mail["renderQuizFollowupDay"+step]({top,stage,name:"Alex",unsubUrl:"#optout"});
        assert.match(note.html,/Stop these emails/);
        assert(!note.html.includes("undefined"));
        const eligible=!stage||stage==="panic"||stage==="permission";
        assert.equal(note.html.includes("utm_content=day"+step),eligible);
        if(eligible)assert(note.html.includes("path="+top.slug));
        if(stage==="panic")pages.push(["Day "+step+" · "+top.label,note]);
      }
    }
  }
  const checkOut=mail.renderUnfinishedCheckoutEmail({name:"Alex",pathLabel:"Customer Success / Implementation",link:"https://app.slptransitions.com/quiz?path=customer-success",unsubUrl:"#optout"});
  pages.splice(2,0,["Unfinished checkout · 4–28 hours",checkOut]);
  if(process.argv[2])fs.writeFileSync(process.argv[2],`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SLP Transitions · Email previews</title>
<style>body{max-width:620px;margin:32px auto;background:#f6f5ef;color:#183a30;font:16px/1.5 system-ui;padding:12px}article{margin:24px 0;background:white;border:1px solid #dae3d9;border-radius:14px;overflow:hidden}header{padding:22px;background:#e3eee6}h2{font:24px Georgia;margin:5px 0}small{font-weight:600}</style>
<h1>Quiz follow-up previews</h1><p>Drafts for SLPs exploring a move. Alex is a fictional reader. Links are disabled. The checkout reminder only applies after an unfinished checkout.</p>${pages.map(([label,note])=>'<article><header><small>'+label+'</small><h2>'+note.subject+'</h2></header>'+note.html.replace(/ href="[^"]*"/g,"")+'</article>').join("")}</html>`);
  const rows=[["early",1],["failed",2.1],["offline",2.2],["paid",2.3],["optout",2.4],["customer",2.5],["unsub",2.6],["checkout",2.7],["retake",6.8],["retake",0.2],["second",2.5],["sixth",6.1],["late",7.2]].map(([key,age])=>log.decodeCompletion({...fixture,e:key+"@example.org"},now-age*day)).sort((a,b)=>a.ts-b.ts);
  log.completionsBetween=async(from,to)=>rows.filter(c=>c.ts>=from&&c.ts<=to);
  log.isCustomer=async e=>e.startsWith("customer");
  log.isUnsubscribed=async e=>e.startsWith("unsub");
  const route=load("app/api/cron/quiz-followups/route");
  const run=async auth=>route.GET(new Request("https://example.org",{headers:{authorization:"Bearer "+auth}}));
  assert.equal((await run("incorrect")).status,401);
  const result=await (await run("fixture")).json();
  assert.deepEqual(result.sent,{day2:1,day6:1});
  assert.equal(result.failures,2);
  await run("fixture");
  assert.deepEqual(sent.filter(n=>n.to.endsWith("@example.org")).map(n=>n.to).sort(),["second@example.org","sixth@example.org"]);
  console.log("Passed Upstash decoding, 132 email variants, scheduling, buyer and opt-out suppression, retakes, overlap, duplicate runs, provider failures and cron authorization.");
}
check().catch(e=>{console.error(e);process.exitCode=1});
