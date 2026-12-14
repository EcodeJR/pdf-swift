const {test}=require('node:test');
const assert=require('node:assert/strict');
const {issueDownloadToken,canAccess,jobAccess,tokenHash}=require('../utils/access');
process.env.JWT_SECRET='test-only-secret-that-is-not-used-in-production';
test('private files require matching ownership; tokens do not override it',()=>{
  const record={userId:'owner',expiresAt:new Date(Date.now()+60000)};
  assert.equal(canAccess({user:{_id:'owner'}},record,'local:file'),true);
  assert.equal(canAccess({user:{_id:'other'},query:{token:issueDownloadToken('local:file',record.expiresAt)}},record,'local:file'),false);
});
test('guest capabilities are resource-bound and expiry is enforced independently',()=>{
  const record={expiresAt:new Date(Date.now()+60000)};
  const req={query:{token:issueDownloadToken('local:file',record.expiresAt)}};
  assert.equal(canAccess(req,record,'local:file'),true);
  assert.equal(canAccess(req,record,'local:other'),false);
  assert.equal(canAccess(req,{expiresAt:new Date(0)},'local:file'),false);
  assert.equal(canAccess({query:{}},record,'local:file'),false);
});
test('jobs enforce user ownership or an explicit guest secret',()=>{
  assert.equal(jobAccess({user:{_id:'owner'}},{userId:'owner'}),true);
  assert.equal(jobAccess({user:{_id:'other'}},{userId:'owner'}),false);
  const data={accessTokenHash:tokenHash('guest-secret')};
  assert.equal(jobAccess({headers:{'x-job-token':'guest-secret'}},data),true);
  assert.equal(jobAccess({headers:{}},data),false);
});
