// Euro Hauler multiplayer server with private rooms (?room=CODE). No packages needed: node multiplayer-server.js
const http=require('http'),crypto=require('crypto');
const rooms=new Map(),MAX=16;let nextId=1;
const server=http.createServer((req,res)=>res.end('Euro Hauler server is running'));
const frame=(text,op=1)=>{const d=Buffer.from(text),n=d.length;let h;
  if(n<126)h=Buffer.from([128|op,n]);
  else if(n<65536){h=Buffer.from([128|op,126,0,0]);h.writeUInt16BE(n,2);}
  else{h=Buffer.alloc(10);h[0]=128|op;h[1]=127;h.writeBigUInt64BE(BigInt(n),2);}
  return Buffer.concat([h,d]);};
const num=v=>Number.isFinite(v)?v:0;
function clean(m){return {x:num(m.x),z:num(m.z),h:num(m.h),th:num(m.th),m:String(m.m).slice(0,40),paint:num(m.paint),solo:!!m.solo,
  f:Array.isArray(m.f)&&m.f.length===3?m.f.map(num):null};}
server.on('upgrade',(req,sock)=>{
  const key=req.headers['sec-websocket-key'];if(!key)return sock.destroy();
  const code=(new URL(req.url,'http://x').searchParams.get('room')||'PUBLIC').toUpperCase().slice(0,12);
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+
    crypto.createHash('sha1').update(key+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')+'\r\n\r\n');
  const room=rooms.get(code)||new Set();
  if(room.size>=MAX)return sock.end(frame(JSON.stringify({t:'full'})));
  rooms.set(code,room);
  const me={id:nextId++,sock,name:'Driver',state:null,seen:Date.now()};room.add(me);
  let buf=Buffer.alloc(0);
  const leave=()=>{room.delete(me);if(!room.size&&rooms.get(code)===room)rooms.delete(code);sock.destroy();};
  sock.on('error',leave);sock.on('close',leave);
  sock.on('data',chunk=>{
    buf=Buffer.concat([buf,chunk]);
    while(buf.length>=6){
      let n=buf[1]&127,o=2;
      if(n===126){if(buf.length<8)return;n=buf.readUInt16BE(2);o=4;}
      if(n===127||n>4096||!(buf[1]&128))return leave();
      if(buf.length<o+4+n)return;
      const op=buf[0]&15,mask=buf.subarray(o,o+4),data=Buffer.from(buf.subarray(o+4,o+4+n));
      for(let i=0;i<n;i++)data[i]^=mask[i&3];
      buf=buf.subarray(o+4+n);me.seen=Date.now();
      if(op===8)return leave();
      if(op===9){sock.write(frame(data,10));continue;}
      if(op!==1)continue;
      try{const m=JSON.parse(data);
        if(m.t==='hello')me.name=String(m.name).slice(0,16);
        else if(m.t==='s')me.state=clean(m);
        else if(m.t==='away')me.state=null;
      }catch{}
    }
  });
});
setInterval(()=>{
  for(const room of rooms.values())for(const me of room){
    if(Date.now()-me.seen>15000){me.sock.destroy();continue;}
    const players=[...room].filter(p=>p!==me&&p.state).map(p=>({id:p.id,name:p.name,...p.state}));
    me.sock.write(frame(JSON.stringify({t:'w',online:room.size,players})));
  }
},100);
const port=process.env.PORT||8080;
server.listen(port,()=>console.log('Listening on '+port));
