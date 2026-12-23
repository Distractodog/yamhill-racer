import test from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './relay.mjs';

function setup() {
  let now = 1000;
  const room = new Room('ABCDE', {now:()=>now});
  const client = n => {
    const messages = [];
    const ws = { send:raw => messages.push(JSON.parse(raw)), close() {} };
    const id = String(n).padStart(12,'0');
    room.connect(id,ws);
    const send = msg => room.receive(ws,JSON.stringify(msg));
    const join = (extra={}) => send({ t:n ? 'join-request':'hello', host:!n, code:'ABCDE', name:'Driver '+n, skin:{vehicle:n%2?'bike':'car'}, ...extra });
    return {ws,id,send,join,messages,last:t=>messages.findLast(m=>m.t===t)};
  };
  const host = client(0); host.join();
  host.send({t:'join-policy',anyone:true});
  return {room,host,client,advance:ms=>{now+=ms;room.expire();}};
}

test('invite requires approval under open joining, stale link fails and legacy guest gets no pass',()=>{
  const {host,client} = setup();
  const g=client(1); g.join({invite:1000,party:1});
  assert.equal(g.last('roster'),undefined);
  host.send({t:'join-accept',id:g.id});
  assert.ok(g.last('pass')); assert.ok(!host.last('pass'));
  const stale=client(2); stale.join({invite:999}); assert.equal(stale.last('closed').reason,'no-host');
  const old=client(3); old.join(); assert.ok(old.last('roster')); assert.ok(!old.last('pass'));
});

test('8 players, 5 second guest outage, token rotation, missed finish, kick, expiry, host departure',()=>{
  const {host,room,client,advance}=setup();
  const guests=Array.from({length:7},(_,i)=>client(i+1));
  for (const g of guests) g.join({party:1});
  assert.equal(room.players.length,8);
  const first=guests[0], token=first.last('pass').token;
  room.leave(first.ws,true); advance(5000);
  host.send({t:'race-finish',inviteId:'round',time:18});
  const bad=client(1); bad.send({t:'resume',token:'wrong'}); assert.ok(bad.last('closed'));
  const back=client(1); back.send({t:'resume',token});
  assert.equal(back.last('race-finish').time,18);
  assert.notEqual(back.last('pass').token,token);
  assert.equal(room.players.length,8);
  host.send({t:'kick',id:back.id});
  const kicked=client(1); kicked.send({t:'resume',token:back.last('pass').token}); assert.ok(kicked.last('closed'));
  const fresh=client(1); fresh.join({party:1}); assert.ok(!fresh.last('roster'));
  assert.equal(host.last('join-request').id,fresh.id);
  room.leave(guests[1].ws,true); advance(15001);
  const late=client(2); late.send({t:'resume',token:guests[1].last('pass').token});
  assert.equal(late.last('closed').reason,'resume-expired');
  host.send({t:'leave'});
  assert.equal(room.passes.size,0);
  assert.equal(guests[2].last('closed').reason,'host-left');
});

test('watch blocks race, state and combat traffic and quick chat shares the flood limit',()=>{
  const {host,client}=setup();
  const guest=client(1); guest.join({party:1}); guest.send({t:'watch',on:true});
  for (const t of ['race-progress','race-finish','state','hit','shot']) {
    guest.send({t}); assert.ok(!host.last(t));
  }
  for (let i=0;i<100;i++) guest.send({t:'chat',text:'Ready!'});
  assert.equal(host.messages.filter(m=>m.t==='chat').length,3);
});

for (const mode of ['tag','cops','convoy','hill']) test(mode+' accepts only valid host scores, limits floods and ends on host exit',()=>{
  const {host,client,advance}=setup();
  const guests=Array.from({length:7},(_,i)=>client(i+1));
  for (const g of guests) g.join({party:1});
  const msg={t:'round',value:{mode,left:60,x:0,z:0,radius:250,rows:[host,...guests].map(g=>({id:g.id,score:0,role:''}))}};
  guests[0].send(msg); host.send({...msg,value:{...msg.value,mode:'unknown'}});
  assert.equal(guests[1].last('round'),undefined);
  for(let i=0;i<100;i++) host.send(msg);
  for (const g of guests) assert.equal(g.messages.filter(m=>m.t==='round').length,1);
  guests[0].send({t:'leave'}); const late=client(10); late.join();
  advance(250); host.send(msg); assert.equal(late.last('round').from,host.id);
  host.send({t:'leave'}); assert.equal(late.last('closed').reason,'host-left');
});

test('a dropped guest has a reserved place in a full room',()=>{
  const {client,room}=setup();
  const guests=Array.from({length:15},(_,i)=>client(i+1));
  for (const guest of guests) guest.join({party:1});
  room.leave(guests[0].ws,true);
  assert.equal(client(17).last('closed').reason,'full');
  const back=client(1); back.send({t:'resume',token:guests[0].last('pass').token});
  assert.equal(room.players.length,16);
});
