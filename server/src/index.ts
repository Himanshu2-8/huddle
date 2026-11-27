import express from "express";
import http from "http";
import cors from "cors";
import { Server } from "socket.io";
import { Rooms, ROOM_TTL_MS } from "./room.js";
import type { Room } from "./room.js";

const app = express();
app.use(cors());
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "http://localhost:5173" } });

function destroyRoom(id: string) {
  const room = Rooms.get(id);
  if (!room) {
    return;
  }
  clearTimeout(room.timer);
  io.to(id).emit("room:destroyed");
  io.in(id).socketsLeave(id);
  Rooms.delete(id);
}

io.on("connection", (socket) => {
  socket.on("room:create", ({ roomName, username }, cb) => {
    const members = new Map<string, string>();
    members.set(socket.id, username);

    const room: Room = {
      name: roomName,
      adminId: socket.id,
      members,
      pending: new Map(),
      expiresAt: Date.now() + ROOM_TTL_MS,
      timer: setTimeout(() => destroyRoom(roomName), ROOM_TTL_MS),
    };

    Rooms.set(roomName, room);
    socket.join(roomName);
    cb({ res: "ok", roomName: roomName, expiresAt: room.expiresAt });
  });

  socket.on("room:join-request", ({ roomName, username }, cb) => {
    const room = Rooms.get(roomName);
    if (!room) cb({ error: "Room not found" });

    room?.pending.set(socket.id, username);

    io.to(room?.adminId as string).emit("room:join-request", {
      id: socket.id,
      name: username,
    });
    cb({ ok: true });
  });

  socket.on("room:approve", ({ roomName, entrantId }, cb) => {
    const room = Rooms.get(roomName);
    if (!room) return cb({ ok: false, msg: "Room is not present" });

    const user = room.pending.get(entrantId);
    if (!user) return cb({ ok: false, msg: "entrant does not exist" });

    room.pending.delete(entrantId);
    room.members.set(entrantId, user);

    io.sockets.sockets.get(entrantId)?.join(roomName);

    io.to(entrantId).emit("room:approved", {
      roomName,
      expiresAt: room.expiresAt,
      members: [...room.members].map(([id, name]) => ({ id, name })),
    });
    socket.to(roomName).emit("user:joined", { id: entrantId, name: user });
  });
});

server.listen(3001, () => console.log("Server on: 3001"));
