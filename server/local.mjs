import { localScores } from "./local-scores.mjs";
import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';
import { Room, roomAddress, MAX_MESSAGE_BYTES } from './relay.mjs';

import { LobbyState } from './lobby.mjs';
import { attachRoomClient } from './local-room.mjs';
const lobby = new LobbyState(), rooms = new Map();
const server = createServer((req, res) => {
  if (req.url.startsWith("/scores?")) return localScores(req,res).catch(() => res.writeHead(400).end());
  if (req.url === '/lobby' && req.method === 'GET') return res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }).end(JSON.stringify({ games: lobby.list() }));
  res.writeHead(404).end('Use WebSocket /room/<code>?id=<playerId>');
});
const sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });
server.on('upgrade', (req, socket, head) => {
  const address = roomAddress(new URL(req.url, 'http://relay.invalid'));
  if (!address) return socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
  sockets.handleUpgrade(req, socket, head, ws => {
    let room = rooms.get(address.code);
    if (!room) rooms.set(address.code, room = new Room(address.code, { admission: lobby }));
    attachRoomClient(room, ws, lobby, () => {
      if (rooms.get(address.code) === room) rooms.delete(address.code);
    }, () => rooms.get(address.code) === room);
    room.connect(address.id, ws);
  });
});
// Local equivalent of Durable Object alarms. No timers are created by protocol imports.
const expiry = setInterval(() => {
  for (const [code, room] of rooms) {
    room.expire(); lobby.update(room.info);
    if (!room.clients.size) rooms.delete(code);
  }
}, 500);
server.on('close', () => clearInterval(expiry));
const port = Number(process.argv[2] || 8787);     // node server/local.mjs [port]
server.listen(port, '127.0.0.1', () => console.log(`MP relay: ws://127.0.0.1:${server.address().port}`));
