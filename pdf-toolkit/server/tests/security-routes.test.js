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

test('public registration cannot assign staff roles or premium access and respects registration pause', async () => {
  let register, received, enabled = true;
  const { exports } = load('../routes/auth.js', {
    express: { Router: () => ({ use(){}, post(route, handler) { if (route === '/register') register = handler; }, get(){} }) },
    '../models/User': { findOne: async () => null, create: async data => { received = data; return { ...data, _id: 'test-user', preferences: {}, createdAt: new Date() }; } },
    '../middleware/auth': { protect(){} }, '../controllers/statsController': () => {},
    '../utils/operations': { getOperations: async () => ({ registrationEnabled: enabled }) },
    '../utils/email': { sendWelcomeEmail: async () => {}, sendSecurityAlert: async () => {}, sendPasswordReset: async () => {}, sendPasswordChanged: async () => {} },
  });
  const res = response();
  await register({ body: { email: 'user@example.test', password: 'test-password', role: 'owner', isAdmin: true, isPremium: true } }, res);
  assert.equal(res.statusCode, 201);
  assert.deepEqual(Object.keys(received).sort(), ['email', 'name', 'password']);
  assert.equal(res.body.user.role, undefined);
  enabled = false; received = null; const paused = response();
  await register({ body: { email: 'new@example.test', password: 'test-password' } }, paused);
  assert.equal(paused.statusCode, 503); assert.equal(received, null);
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

test('file listings expose every generated page with its correct private download URL', async () => {
  let filesHandler;
  const router = { use(){}, get(route,...handlers){if(route==='/files')filesHandler=handlers.at(-1);}, put(){}, delete(){}, post(){} };
  const future = new Date(Date.now()+3600000);
  const records = [
    {userId:'owner',outputFileName:'page-1.jpg',storageType:'temporary',expiresAt:future,artifacts:[{filename:'page-1.jpg'},{filename:'page-2.jpg'}]},
    {userId:'owner',outputFileName:'cloud-1.jpg',storageType:'cloud',expiresAt:future,artifacts:[{filename:'cloud-1.jpg',gridFsFileId:'cloud-one'},{filename:'cloud-2.jpg',gridFsFileId:'cloud-two'}]},
    {userId:'owner',outputFileName:'expired.jpg',expiresAt:new Date(0),artifacts:[]},
  ];
  load('../routes/user.js', {
    express:{Router:()=>router}, '../middleware/auth':{protect(){}}, '../models/User':{},
    '../models/Conversion':{find(query){assert.equal(query.userId,'owner');return {sort:async()=>records.map(record=>({toObject:()=>structuredClone(record)}))};}},
    '../controllers/statsController':()=>{},
    '../utils/storageService':require('../utils/storageService'),
  });
  const res=response();await filesHandler({user:{_id:'owner'}},res);
  assert.equal(res.statusCode,200);assert.equal(res.body.files.length,2);
  assert.equal(res.body.files[0].artifacts[1].downloadUrl,'/api/convert/download/page-2.jpg');
  assert.equal(res.body.files[1].artifacts[1].downloadUrl,'/api/convert/download/cloud/cloud-two');
  assert.equal(res.body.files[1].downloadUrl,res.body.files[1].artifacts[0].downloadUrl);
});
