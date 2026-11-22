import express from "express";
import http from "http";
import cors from "cors";
import { Server } from "socket.io";
import { nanoid } from "nanoid";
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
  socket.on("room:create", ({ username, roomName }, cb) => {
    const members = new Map<string, string>();
    members.set(socket.id, username);
    if (Rooms.has(roomName)) {
      return cb({error: "Room with this name already exists"})
    }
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
    cb({ok: "Room created successfully."})
  });
  socket.on("room:join", ({ username, roomName }) => {
    const
  })
});
