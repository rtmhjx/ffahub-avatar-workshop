// Shared by the standalone upload page and Cortico's self-contained panel.
// ZIP32, stored, UTF-8. Read only the user-selected files and never run their code.
async function prepareWorkshopFiles(selected) {
  const files = Array.from(selected);
  const max = 2 * 1024 ** 3;
  if (!files.length || files.length > 4096) throw Error('请选择 1–4096 个文件');
  const names = new Map(), utf8 = new TextEncoder();
  let contents = 0, estimated = 22, directorySize = 0;
  const entries = files.map(file => {
    const path = file.webkitRelativePath || file.name;
    const segments = path.split('/');
    if (path.length > 500 || segments.length > 32 || segments.at(-1) !== file.name)
      throw Error('文件路径过长或无效');
    for (let i = 0; i < segments.length; i++) {
      const p = segments[i];
      if (!p || /[\\\x00-\x1f\x7f<>:"|?*]|[ .]$/.test(p) ||
          /^(?:con|prn|aux|nul|conin\$|conout\$|clock\$|(?:com|lpt)[1-9¹²³])$/i.test(p.split('.')[0].trimEnd()) ||
          /^(?:\.git|\.env(?:\..*)?|\.ssh|\.npmrc|id_rsa|id_ed25519)$/i.test(p))
        throw Error('请移除无效路径、账号配置或私密文件：' + path);
      const spelling = segments.slice(0,i+1).join('/');
      const key = spelling.normalize('NFC').toUpperCase(), leaf = i === segments.length - 1;
      const prior = names.get(key);
      if (prior && (prior.leaf || leaf || spelling !== prior.spelling))
        throw Error('文件路径冲突：' + path);
      names.set(key,{leaf,spelling});
    }
    const name = utf8.encode(path);
    contents += file.size;
    directorySize += 46 + name.length;
    estimated += 76 + name.length * 2 + file.size;
    return {file,name};
  });
  if (!contents) throw Error('文件内容为空');
  if (files.length === 1 && !files[0].webkitRelativePath) {
    if(contents > max) throw Error('单份投稿不能超过 2 GiB');
    return files[0];
  }
  if (estimated > max || directorySize > 2 * 1024 * 1024)
    throw Error('文件夹打包超限。请先压缩为不超过 2 GiB 的 ZIP 或拆为独立作品');
  const table = Uint32Array.from({length:256}, (_,i) => {
    for (let bit=0;bit<8;bit++) i = i & 1 ? (i>>>1)^0xedb88320 : i>>>1;
    return i;
  });
  const local = [], central = [];
  let offset = 0;
  function record(size, signature) {
    const data = new DataView(new ArrayBuffer(size));
    data.setUint32(0,signature,true);
    return data;
  }
  for (const {file,name} of entries) {
    let crc = -1;
    for (let pos=0;pos<file.size;pos+=1024*1024) {
      const bytes = new Uint8Array(await file.slice(pos,pos+1024*1024).arrayBuffer());
      for (const byte of bytes) crc = (crc>>>8) ^ table[(crc^byte)&255];
    }
    const a = record(30,0x04034b50), b = record(46,0x02014b50);
    b.setUint16(4,20,true);
    b.setUint32(42,offset,true);
    for (const [r,i] of [[a,4],[b,6]]) {
      r.setUint16(i,20,true);
      r.setUint16(i+2,0x800,true);
      r.setUint16(i+8,33,true);
      r.setUint32(i+10,~crc,true);
      r.setUint32(i+14,file.size,true);
      r.setUint32(i+18,file.size,true);
      r.setUint16(i+22,name.length,true);
    }
    local.push(a.buffer,name,file);
    central.push(b.buffer,name);
    offset += 30 + name.length + file.size;
  }
  const end = record(22,0x06054b50);
  end.setUint16(8,files.length,true); end.setUint16(10,files.length,true);
  end.setUint32(12,directorySize,true); end.setUint32(16,offset,true);
  return new File([...local,...central,end.buffer],'workshop-files.zip',{type:'application/zip'});
}
