// Optional protocol fixture. Run from a checkout of the FFA Hub server with dependencies installed.
import { randomBytes, randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createInterface } from 'node:readline';

const fromHub = createRequire(resolve('package.json'));
const { generateKeyPair, exportJWK, CompactSign } = await import(pathToFileURL(fromHub.resolve('jose')).href);
const { createApp } = await import(pathToFileURL(resolve('src/server.mjs')).href);
const { Store } = await import(pathToFileURL(resolve('src/store.mjs')).href);
const issuer = 'http://127.0.0.1:' + process.env.FFA_TEST_PORT;
const service = { id: 'avatar-workshop', secret: 'test-service', name: 'Workshop fixture',workshopLoginSession:true };
const other = { id: 'other', secret: 'other-test', name: 'Other service' };
const { privateKey } = await generateKeyPair('RS256', { extractable: true });
const app = await createApp({
  issuer, development: true, secret: randomBytes(32).toString('base64url'), cookieKeys: ['loopback-cookie-fixture'],
  services: [service, other], jwks: { keys: [{ ...await exportJWK(privateKey), kid: 'test', use:'sig', alg:'RS256' }] },
  clients: [{ client_id:'avatar-workshop-web', client_secret:'test-client-secret', service: service.id,
    redirect_uris: ['https://workshop.example/avatar-workshop/api/auth/callback', process.env.FFA_TEST_BROWSER_URL + '/api/auth/callback'],
    grant_types:['authorization_code'], response_types:['code'], token_endpoint_auth_method:'client_secret_basic' }],
}, { store: new Store(), sendMail: async () => {} });
await new Promise(done => app.server.listen(Number(process.env.FFA_TEST_PORT), '127.0.0.1', done));
const human = app.accounts.createHuman('person@example.test', 'Fixture user', null);
const cookie = app.accounts.issue(human.id).cookie;
const proofGrant = (service, person=human) => app.authz.exchange(service, {
  proof: app.authz.createProof(person.id, { service:service.id, scope:'login' }).proof, operationId:randomUUID(),
}).accessToken;
const artists = [1, 2].map(() => {
  const person = app.accounts.createHuman('artists@example.test', 'Same artist', null);
  return { id:person.id, token:proofGrant(service,person), cookie:app.accounts.issue(person.id).cookie };
});
const bot = app.hub.createBot('Fixture bot', human.id).bot.id;
const keys = await generateKeyPair('EdDSA', { extractable:true });
const installationId = randomUUID();
const p = await app.authz.startPairing({ service:service.id, label:'Fixture', deviceId:randomUUID(), installationId,
  publicKey:await exportJWK(keys.publicKey) }, 'loopback');
const payload = { pairingId:p.pairingId, challenge:p.challenge, installationId, service:service.id };
const sign = (data,key) => new CompactSign(Buffer.from(JSON.stringify(data))).setProtectedHeader({alg:'EdDSA'}).sign(key);
const selection = {pairingId:p.pairingId,shortCode:p.shortCode,bot};
assert.throws(()=>app.authz.approvePairing(human.id,selection));
assert.equal(app.authz.pollPairing(p).status,'pending');
const alternateKeys = await generateKeyPair('EdDSA', { extractable:true });
for(const [data,key] of [[payload,alternateKeys.privateKey],[{...payload,challenge:'other'},keys.privateKey],
    [{...payload,installationId:'other'},keys.privateKey]]) {
  const invalid = await sign(data,key);
  await assert.rejects(app.authz.provePairing({...p,signature:invalid}));
  assert.equal(app.authz.pollPairing(p).status,'pending');
}
const signature = await sign(payload,keys.privateKey);
await app.authz.provePairing({...p,signature});
app.authz.approvePairing(human.id,selection);
const botToken = app.authz.pollPairing(p).accessToken;
const alternate = await app.authz.startPairing({ service:service.id,label:'Other installation',deviceId:randomUUID(),
    installationId:'second',publicKey:await exportJWK(alternateKeys.publicKey) },'loopback');
await app.authz.provePairing({...alternate,signature:await sign({pairingId:alternate.pairingId,challenge:alternate.challenge,
    installationId:'second',service:service.id},alternateKeys.privateKey)});
app.authz.approvePairing(human.id,{pairingId:alternate.pairingId,shortCode:alternate.shortCode,bot});
const secondBotToken = app.authz.pollPairing(alternate).accessToken;
const dead = await app.authz.startPairing({service:service.id,label:'Expired pairing',deviceId:'fixture',
    installationId:'expired', publicKey:await exportJWK(alternateKeys.publicKey)},'loopback');
app.store.put('pairings',dead.pairingId,{...app.authz.pairing(dead.pairingId),expires:Date.now()-1000});
assert.throws(()=>app.authz.pollPairing(dead));
assert.throws(()=>app.authz.approvePairing(human.id,{pairingId:dead.pairingId,shortCode:dead.shortCode,bot}));
const humanToken = proofGrant(service);
assert.equal(app.authz.authorize(service,{token:humanToken,action:'bot.execute',routeEpoch:0}).allowed,false);
process.stdout.write(JSON.stringify({ issuer, cookie, human:human.id, bot, botToken, secondBotToken,
    artists, token:humanToken, other:proofGrant(other) })+'\n');
for await (const cmd of createInterface({ input:process.stdin })) {
  if (cmd === 'primary') app.authz.setPrimary(human.id, bot, service.id+':'+installationId, 0);
  if (cmd === 'switch-primary') {
    const invited = app.hub.invite(human.id,bot,artists[0].id,'member');
    app.hub.acceptInvite(artists[0].id,invited.id,true);
    assert.throws(()=>app.authz.setPrimary(artists[0].id,bot,service.id+':second',1));
    app.authz.setPrimary(human.id,bot,service.id+':second',1);
    assert.equal(app.authz.authorize(service,{token:botToken,action:'bot.execute',routeEpoch:1}).allowed,false);
    assert.equal(app.authz.authorize(service,{token:secondBotToken,action:'bot.execute',routeEpoch:1}).allowed,false);
    assert.equal(app.authz.authorize(service,{token:secondBotToken,action:'bot.execute',routeEpoch:2}).allowed,true);
  }
  if (cmd === 'revoke') app.accounts.revoke(human.id,'test');
  if (cmd === 'ban') app.hub.ban('maintainer',artists[0].id,60000,'test ban');
  if (cmd === 'unban') app.hub.unban('maintainer',artists[0].id);
  if (cmd === 'expire-codes') app.store.stmt("UPDATE oidc SET expires=1 WHERE model='AuthorizationCode'").run();
  process.stdout.write('ok\n');
}
await app.close();
