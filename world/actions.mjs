const component = value => {
  if (typeof value !== 'string' || value.length > 160 || !/^[A-Za-z0-9][A-Za-z0-9_.:@-]*$/.test(value)) throw Error('无效的资源编号');
  return encodeURIComponent(value);
};
const pick=(input,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(input,k)).map(k=>[k,input[k]]));
const paging=['limit','offset'];
const withQuery=(path,input,keys)=>path+'?'+new URLSearchParams(pick(input,keys));
const keyOf=k=>{if(k!==undefined && (typeof k!=='string' || !/^[A-Za-z0-9_.-]{1,128}$/.test(k)))throw Error('操作编号无效');return k;};

export function marketAction(api,action,input={}) {
  if (!input || typeof input!=='object' || Array.isArray(input)) throw Error('操作参数无效');
  const id=()=>component(input.id);
  const write=(route,method,keys=[],key)=>api.json(route,keys.length?JSON.stringify(pick(input,keys)):undefined,key,method);
  switch(action) {
    case 'list': return api.json(withQuery('packs',input,['q','world','tag','author','sort','period',...paging]));
    case 'mine': return api.json(withQuery('mine',input,paging));
    case 'queue': return api.json(withQuery('admin/queue',input,paging));
    case 'worlds':case 'tags': return api.json(action);
    case 'pack': return api.json('packs/'+id());
    case 'comments': return api.json(withQuery('packs/'+id()+'/comments',input,paging));
    case 'likePack': return write('packs/'+id()+'/like','PUT',['liked']);
    case 'likeComment': return write('comments/'+id()+'/like','PUT',['liked']);
    case 'comment': return write('packs/'+id()+'/comments','POST',['body','parentId'],keyOf(input.key));
    case 'deleteComment': return write('comments/'+id(),'DELETE');
    case 'review': return write('admin/packs/'+id()+'/review','POST',['decision','reason','reviewed','acceptPending']);
    case 'removePack': return write('admin/packs/'+id(),'DELETE');
    case 'users': return api.json(withQuery('admin/users',input,['q',...paging]));
    case 'setRole':
      if (!['member','reviewer','admin'].includes(input.role)) throw Error('未知的工坊角色');
      if (input.role==='admin' && input.confirmAdmin!==true) throw Error('请单独确认超级管理员授权');
      return write('admin/users/'+id()+'/role','PUT',input.role==='admin'?['role','confirmAdmin']:['role']);
    case 'saveWorld': return write('worlds/'+id(),'PUT',['name','spec','workflow','ownerId']);
    default: throw Error('工坊不支持此操作');
  }
}
