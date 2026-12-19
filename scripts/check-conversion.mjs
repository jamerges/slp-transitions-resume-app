import assert from "node:assert/strict";
import { receipt } from "../lib/receipt.ts";
import { track } from "../lib/analytics.ts";
const paid = { id:"cs_live_fixture", created: Math.floor(Date.now()/1000), livemode:true, payment_status:"paid", amount_total:900, currency:"usd", metadata:{ product:"pivot_report" } };
for (const overrides of [{livemode:false},{payment_status:"unpaid"},{amount_total:0},{created:1},{currency:"eur"},{metadata:{product:"ground"}}]) {
  assert.equal(receipt({...paid,...overrides},"pivot_report"), null);
}
const report = receipt(paid,"pivot_report");
assert.equal(report.value,9);
assert.equal(report.transaction_id,receipt(paid,"pivot_report").transaction_id);
assert(!JSON.stringify(report).includes(paid.id));
for(const [product,metadata,cents] of [["ground",{ product:"ground" },1900],["career_pivot_suite",{stash_key:"fixture"},2400],["pivot_report",paid.metadata,450]]) {
  const sale = receipt({...paid, metadata, amount_total:cents},product);
  assert.equal(sale.items[0].item_id,product);
  assert.equal(sale.value,cents/100);
}
assert.equal(track("quiz_start"),false);
const events=[];
global.window={location:{search:"?placement=careers_intro&session_id=private"},gtag:(...args)=>events.push(args)};
track("quiz_start");
assert.deepEqual(events,[["event","quiz_start",{quiz_entry:"careers_intro"}]]);
window.gtag=()=>{throw Error("blocked")};
assert.equal(track("purchase",report),false);
console.log("Receipt and tracking checks passed");
