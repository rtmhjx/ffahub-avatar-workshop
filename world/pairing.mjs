import {generateKeyPairSync,randomUUID,sign} from 'node:crypto';

// FFA's published HTTPS transport also works on hosts that cannot resolve its canonical issuer.
const transport = 'https://8.148.13.225:8443';
const service = 'avatar-workshop';
async function call(path,body) {
  const response = await fetch(transport + '/v1/pairings' + path,{
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)
  });
  if (!response.ok) throw Error('FFA Hub 配对请求失败，HTTP ' + response.status);
  return (await response.json()).result;
}

export function botPairing(request = call) {
  let pending;
  return {
    async begin() {
      if (pending && pending.expires > Date.now()) return pending.public;
      const installationId=randomUUID();
      const {privateKey,publicKey}=generateKeyPairSync('ed25519');
      const flow=await request('',{service,label:'Cortico 形象包工坊',deviceId:installationId,installationId,publicKey:publicKey.export({format:'jwk'})});
      const uri = new URL(flow.verificationUri);
      if (!['https://ffahub.net',transport].includes(uri.origin) || uri.username || uri.password ||
          uri.searchParams.get('pair') !== flow.pairingId || !/^[A-Z0-9_-]{8}$/.test(flow.shortCode) || !flow.pollingSecret) throw Error('FFA Hub 配对响应无效');
      const payload = {pairingId:flow.pairingId,challenge:flow.challenge,installationId,service};
      const signed = [Buffer.from('{"alg":"EdDSA"}'),Buffer.from(JSON.stringify(payload))].map(v => v.toString('base64url')).join('.');
      const signature = signed + '.' + sign(null,Buffer.from(signed),privateKey).toString('base64url');
      const proof={pairingId:flow.pairingId,pollingSecret:flow.pollingSecret};
      await request('/prove',{...proof,signature});
      pending={proof,expires:Date.now()+Math.min(300,flow.expiresIn)*1000,public:{url:uri.href,code:flow.shortCode,installationId}};
      return pending.public;
    },
    async complete(save) {
      if (!pending || pending.expires <= Date.now()) throw Error('请重新发起 Bot 配对');
      const flow=pending, result=await request('/poll',flow.proof);
      if (result.status !== 'approved') throw Error('FFA Hub 正在等待 Bot 成员确认');
      if (result.issuer !== 'https://ffahub.net' || result.audience !== service || result.installationId !== flow.public.installationId ||
          typeof result.subject!=='string' || !/^ffa_[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(result.subject) ||
          typeof result.accessToken !== 'string' || !/^[A-Za-z0-9_-]{8,2048}$/.test(result.accessToken)) throw Error('Bot 配对身份不匹配');
      await save(result.accessToken,result.subject);
      if (pending===flow) pending=undefined;
      return {bound:true};
    },
  };
}
