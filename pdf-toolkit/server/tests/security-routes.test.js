const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const jwt = require('jsonwebtoken');
const crypto = require('node:crypto');

function load(relative, mocks, extra = '') {
  const filename = path.resolve(__dirname, relative);
  const context = {module:{exports:{}}, require:name => name in mocks ? mocks[name] : require(name), process:{env:{JWT_SECRET:'route-tests-only'}}, Buffer, console, Date};
  vm.runInNewContext(fs.readFileSync(filename,'utf8') + extra, context, {filename});
  return {exports:context.module.exports,env:context.process.env};
}
const response = () => ({statusCode:200,status(code){this.statusCode=code;return this;},json(body){this.body=body;return this;}});

test('revoked sessions are rejected and expired premium cannot bypass free limits', async () => {
  const user = {tokenVersion:2,isPremium:true,premiumExpiresAt:new Date(0),async save(){this.saved=true;}};
  const {exports:auth}=load('../middleware/auth.js',{'../models/User':{findById:()=>({select:async()=>user})}});
  const token=version=>jwt.sign({userId:'owner',tokenVersion:version},'route-tests-only');
  let called=false;const denied=response();
  await auth.optionalAuth({headers:{authorization:`Bearer ${token(1)}`}},denied,()=>called=true);
  assert.equal(denied.statusCode,401);assert.equal(called,false);
  await auth.protect({headers:{authorization:`Bearer ${token(2)}`}},response(),()=>called=true);
  assert.equal(called,true);assert.equal(user.isPremium,false);assert.equal(user.saved,true);
  const invalid=response();await auth.optionalAuth({headers:{authorization:'Bearer forged'}},invalid,()=>assert.fail('invalid token accepted'));
  assert.equal(invalid.statusCode,401);
});

function payment() {
  const events=new Map();
  return load('../routes/payment.js',{
    express:{Router:()=>({post(){},get(){}})},
    axios:{get:async()=>({data:{data:{id:123,status:'successful',amount:5,currency:'USD'}}})},
    '../middleware/auth':{protect(){}},'../models/User':{},
    '../models/PaymentEvent':{findOneAndUpdate:async(query,update)=>{if(!events.has(query.transactionId))events.set(query.transactionId,update.$setOnInsert);return events.get(query.transactionId);}},
    '../utils/email':{sendSubscriptionConfirmation:async()=>{}},
  },'\nmodule.exports={verifyWebhookSignature,verifyTransactionWithFlutterwave,activatePremium};');
}
test('webhooks fail closed and validate the exact signed request body', () => {
  const {exports:p,env}=payment();const rawBody=Buffer.from('{"event":"charge.completed"}');
  assert.equal(p.verifyWebhookSignature({headers:{},rawBody}),false);
  env.FLW_WEBHOOK_HASH='test-signing-secret';
  const signature=crypto.createHmac('sha256',env.FLW_WEBHOOK_HASH).update(rawBody).digest('base64');
  assert.equal(p.verifyWebhookSignature({headers:{'flutterwave-signature':signature},rawBody}),true);
  assert.equal(p.verifyWebhookSignature({headers:{'flutterwave-signature':signature},rawBody:Buffer.from('{}')}),false);
});
test('payment replay preserves paid-through date and other users cannot claim it', async () => {
  const {exports:p}=payment();
  const user={_id:'owner',lastPaymentTxRef:'checkout',async save(){}};
  const transaction={id:123,txRef:'checkout',meta:{userId:'owner'},amount:5,currency:'USD'};
  await p.activatePremium(user,transaction);const end=+user.premiumExpiresAt;
  await p.activatePremium(user,transaction);assert.equal(+user.premiumExpiresAt,end);
  await assert.rejects(p.activatePremium({...user,_id:'other'},transaction),/does not belong/);
  const verified=await p.verifyTransactionWithFlutterwave(123,{tx_ref:'checkout',meta:{userId:'owner'}});
  assert.equal(verified.txRef,null);
  await assert.rejects(p.activatePremium(user,verified),/does not belong/);
});
