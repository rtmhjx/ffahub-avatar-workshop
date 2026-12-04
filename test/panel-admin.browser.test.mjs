import assert from 'node:assert/strict';
import test from 'node:test';
import {WORKSHOP_TERMS_VERSION} from '../world/panel.mjs';
import {browserEnabled,browserFixture} from './panel-browser-fixture.mjs';

test('native admin can change account roles and assign a World that its ordinary owner can maintain', {
  skip:!browserEnabled,timeout:90000
}, async t=>{
  const {mount,request}=await browserFixture(t);
  const owner=await mount('maker');
  const admin=await mount('admin');
  const p=admin.page,o=owner.page;
  const read=async (subject,path)=>{
    const res=await request(subject,path);
    assert.equal(res.status,200);return res.json();
  };
  await p.locator('[data-page="admin"]').first().click();
  await p.locator('[data-tab="users"]').click();
  const role=(from,to)=>p.locator('[data-role-id="maker"][data-role="'+from+'"][data-target-role="'+to+'"]');
  const dialogs=[];
  let cancelSecond=true;
  p.on("dialog",dialog=>{
    dialogs.push(dialog.message());
    if(cancelSecond && dialog.message().includes("再次确认")) return dialog.dismiss();
    return dialog.accept();
  });
  assert.equal(await role('member','admin').isVisible(),false);
  await role('member','reviewer').click();
  await role('reviewer','member').waitFor();
  assert.equal((await read('maker','me')).user.role,'reviewer');
  await p.locator('.row').filter({has:role('reviewer','member')}).locator('summary').click();
  await role('reviewer','admin').click();
  assert.equal(dialogs.length,3);
  assert.match(dialogs[2], /maker.*超级管理员.*任免/);
  assert.equal((await read('maker','me')).user.role,'reviewer');
  cancelSecond=false;
  await role('reviewer','admin').click();
  await role('admin','reviewer').waitFor();
  assert.equal((await read('maker','me')).user.role,'admin');
  await role('admin','reviewer').click();
  await role('reviewer','member').waitFor();
  assert.equal((await read('maker','me')).user.role,'reviewer');
  await role('reviewer','member').click();
  await role('member','reviewer').waitFor();
  assert.equal((await read('maker','me')).user.role,'member');
  assert.equal((await request('maker','admin/users')).status,403);

  await p.locator('[data-tab="worlds"]').click();
  await p.locator('[data-act="world-new"]').click();
  const register=p.locator('form[data-form="world"]');
  const initial={id:'test.avatar-owner',name:'测试形象分区',spec:'首次登记的规范',workflow:'首次登记的流程',ownerId:'maker'};
  for(const [key,value] of Object.entries(initial))await register.locator('[name="'+key+'"]').fill(value);
  await register.getByRole('button',{name:'保存',exact:true}).click();
  await p.locator('[data-world="test.avatar-owner"]').waitFor();
  const findGuide=async()=>(await read('maker','worlds')).items.find(w=>w.id===initial.id);
  assert.deepEqual(await findGuide(),initial);

  await o.locator('[data-page="worlds"]').first().click();
  await o.locator('[data-world-edit="test.avatar-owner"]').click();
  const edit=o.locator('form').filter({has:o.locator('[name="workflow"]')});
  await edit.locator('[name="spec"]').fill('负责人修改后的模型规范');
  await edit.locator('[name="workflow"]').fill('负责人修改后的制作流程');
  await edit.getByRole('button',{name:'保存',exact:true}).click();
  await o.getByText('负责人修改后的模型规范',{exact:true}).waitFor();
  assert.deepEqual(await findGuide(),{...initial,spec:'负责人修改后的模型规范',workflow:'负责人修改后的制作流程'});
  assert.equal((await read('maker','me')).user.role,'member');
  assert.deepEqual(owner.errors,[]);assert.deepEqual(admin.errors,[]);
});

test('native detail creates a nested reply and records a like on the reply itself', {
  skip:!browserEnabled,timeout:90000
}, async t=>{
  const {mount,request}=await browserFixture(t);
  const data=async (subject,path,options={})=>{
    const res=await request(subject,path,options);
    const result=await res.json();
    assert.ok(res.ok,JSON.stringify(result));return result;
  };
  const write=(subject,path,input)=>data(subject,path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(input)});

  const fields=await uploadFields('讨论样例');
  const pack=await data('maker','packs',{method:'POST',body:fields});
  const review=await data('admin','packs/'+pack.id);
  await write('admin','admin/packs/'+pack.id+'/review',{decision:'approve',reviewed:review.reviewItems.map(x=>x.id)});
  const path='packs/'+pack.id+'/comments';
  const root=await write('admin',path,{body:'想了解模型的制作过程',parentId:null});

  const maker=await mount('maker'),p=maker.page;
  await p.locator('[data-page="explore"]').first().click();
  await p.locator('[data-pack="'+pack.id+'"]').first().click();
  await p.locator('[data-reply="'+root.id+'"]').click();
  const form=p.locator('[data-reply-slot="'+root.id+'"] form');
  await form.locator('textarea').fill('回复：会把制作步骤放进分区说明。');
  await form.getByRole('button',{name:'发送回复'}).click();
  await p.locator('.replies').getByText('回复：会把制作步骤放进分区说明。',{exact:true}).waitFor();
  const reply=(await data('maker',path)).items.find(x=>x.parentId===root.id);
  assert.equal(reply.author.id,'maker');
  const like=p.locator('[data-like-comment="'+reply.id+'"]');
  await like.click();
  await like.filter({hasText:/♥\s*1/}).waitFor();
  const saved=(await data('maker',path)).items;
  assert.equal(saved.find(x=>x.id===reply.id).likes,1);
  assert.equal(saved.find(x=>x.id===reply.id).liked,true);
  assert.equal(saved.find(x=>x.id===root.id).likes,0);
  assert.deepEqual(maker.errors,[]);
});

async function uploadFields(title) {
  const {default:yazl}=await import('yazl');
  const zipped=new yazl.ZipFile(),chunks=[];
  zipped.addBuffer(Buffer.from('sample'),'model.txt');
  zipped.addBuffer(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWTkAAAAASUVORK5CYII=','base64'),'logo.png');
  zipped.end();for await(const b of zipped.outputStream)chunks.push(b);
  const fields=new FormData();
  fields.set('metadata',JSON.stringify({title,description:'审核后的测试作品',originalAuthor:'测试组',redistributionConfirmed:true,termsAccepted:true,termsVersion:WORKSHOP_TERMS_VERSION,source:'本地测试作品',terms:'仅供验证',worlds:['desktop-pet'],tags:['测试'],coverIndex:0}));
  fields.append('archive',new Blob([Buffer.concat(chunks)]),'fixture.zip');
  return fields;
}

test('reviewer approves and rejects others, has no admin controls, and loses stale review access', {
  skip:!browserEnabled,timeout:90000
}, async t=>{
  const {mount,request}=await browserFixture(t);
  const maker=await mount('maker');
  const p=maker.page;
  const json=(method,body)=>({method,headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  const data=async (subject,path,opts)=>{
    const res=await request(subject,path,opts);
    const body=await res.json();
    assert.ok(res.ok,JSON.stringify(body));
    return body;
  };
  const upload=async (subject,title)=>data(subject,'packs',{method:'POST',body:await uploadFields(title)});
  const grant=role=>data('admin','admin/users/maker/role',json('PUT',{role}));
  const own=await upload('maker','审核员自己的作品');
  const other=await upload('admin','另一位投稿者');
  const returned=await upload('admin','待退回');
  const desk=p.locator('[data-page=admin]');
  const gallery=async ()=>{
    await p.locator('.detailcover img[src]').waitFor();
    await p.locator('.thumb img[src]').waitFor();
  };
  const review=id=>p.locator('[data-review="'+id+'"]');
  const forbidden=p.locator('[data-tab=published],[data-tab=worlds],[data-tab=users],[data-delete-comment],[data-remove],[data-role-id],[data-world],[data-act=world-new]');
  assert.equal(await desk.count(),0);
  await grant('reviewer');
  await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await desk.click();
  assert.equal(await desk.innerText(),'审核工作台');
  await review(other.id).waitFor();
  assert.equal(await review(own.id).count(),0);
  assert.equal(await forbidden.count(),0);
  await review(other.id).click();
  await gallery();
  const approve=p.locator('[data-act=review-approve]');
  await approve.waitFor();
  const download=p.waitForEvent('download');
  await p.locator('[data-review-archive]').click();
  assert.equal(await (await download).failure(),null);
  assert.equal((await data('admin','packs/'+other.id)).downloads,0);
  for(const check of await p.locator('[name=reviewed]').all()) await check.check();
  await approve.click();
  await review(returned.id).click();
  await gallery();
  assert.equal((await data('admin','packs/'+other.id)).status,'approved');
  await p.locator('[name=reason]').fill('请补充材料');
  await p.locator('[data-act=review-reject]').click();
  await p.locator('[data-tab=queue]').waitFor();
  assert.equal((await data('admin','packs/'+returned.id)).status,'rejected');
  const c=await data('admin','packs/'+other.id+'/comments',json('POST',{body:'反馈'}));
  await p.locator('[data-page=explore]').first().click();
  await p.locator('[data-pack="'+other.id+'"]').click();
  await p.locator('[data-reply="'+c.id+'"]').waitFor();
  assert.equal(await forbidden.count(),0);
  const awaiting=await upload('admin','撤权之前已打开的作品');
  await desk.click();
  await review(awaiting.id).click();
  await gallery();
  await p.locator('[name=reason]').fill('不应提交');
  await grant('member');
  // A failed privileged request refreshes identity immediately, even with
  // the same verified account and without a focus event.
  const reject=p.locator('[data-act=review-reject]');
  if(await reject.count()) await reject.evaluate(el=>el.click());
  await desk.waitFor({state:'detached'});
  assert.equal(await reject.count(),0);
  assert.equal((await data('admin','packs/'+awaiting.id)).status,'pending');
  assert.deepEqual(maker.errors,[]);
});
