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
const service = { id: 'avatar-workshop', secret: 'test-service', name: 'Workshop fixture' };
const other = { id: 'other', secret: 'other-test', name: 'Other service' };
const { privateKey } = await generateKeyPair('RS256', { extractable: true });
const app = await createApp({
  issuer, development: true, secret: randomBytes(32).toString('base64url'), cookieKeys: ['loopback-cookie-fixture'],
  services: [service, other], jwks: { keys: [{ ...await exportJWK(privateKey), kid: 'test', use:'sig', alg:'RS256' }] },
  clients: [{ client_id:'test-client', client_secret:'test-client-secret', service: service.id,
    redirect_uris: ['https://workshop.example/avatar-workshop/api/auth/callback'],
    grant_types:['authorization_code'], response_types:['code'], token_endpoint_auth_method:'client_secret_basic' }],
}, { store: new Store(), sendMail: async () => {} });
await new Promise(done => app.server.listen(Number(process.env.FFA_TEST_PORT), '127.0.0.1', done));
const human = app.accounts.createHuman('person@example.test', 'Fixture user', null);
const proofGrant = (service, person=human) => app.authz.exchange(service, {
  proof: app.authz.createProof(person.id, { service:service.id, scope:'login' }).proof, operationId:randomUUID(),
}).accessToken;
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
const anonymous = app.hub.createBot('Fixture bot');
const freePair = await app.authz.startPairing({service:service.id,label:'Independent',deviceId:'independent-device',installationId:'independent',
  publicKey:await exportJWK(alternateKeys.publicKey)},'loopback-free');
await app.authz.provePairing({...freePair,signature:await sign({pairingId:freePair.pairingId,challenge:freePair.challenge,
  installationId:'independent',service:service.id},alternateKeys.privateKey)});
app.authz.recoverPairing({...freePair,bot:anonymous.bot.id,recoveryCredential:anonymous.recoveryCredential}, 'loopback-free');
const freeToken = app.authz.pollPairing(freePair).accessToken;
assert.equal(app.authz.introspect(service,{token:freeToken}).isPrimary,true);
assert.equal(app.hub.members(anonymous.bot.id).length,0);
process.stdout.write(JSON.stringify({issuer, human:human.id, bot, botToken, secondBotToken, free:anonymous.bot.id, freeToken,
    token:humanToken, other:proofGrant(other) })+'\n');
for await (const cmd of createInterface({ input:process.stdin })) {
  if (cmd === 'primary') app.authz.setPrimary(human.id, bot, service.id+':'+installationId, 0);
  if (cmd === 'switch-primary') app.authz.setPrimary(human.id,bot,service.id+':second',1);
  if (cmd === 'release') app.hub.release(human.id,bot);
  if (cmd === 'revoke-primary') app.authz.revokeInstallation(human.id,service.id+':second');
  process.stdout.write('ok\n');
}
await app.close();
