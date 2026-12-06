import express from "express";
import http from "http";
import cors from "cors";
import { Server } from "socket.io";
import { Rooms, ROOM_TTL_MS } from "./room.js";
const app = express();
app.use(cors());
const server = http.createServer(app);
const io = new Server(server, {
    cors: { origin: process.env.CLIENT_ORIGIN || "*" },
});
function destroyRoom(id) {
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
        if (Rooms.has(roomName)) {
            return cb({ ok: false, msg: "Room already exists" });
        }
        const members = new Map();
        members.set(socket.id, username);
        const room = {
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
        if (!room)
            return cb({ error: "Room not found" });
        room.pending.set(socket.id, username);
        io.to(room.adminId).emit("room:join-request", {
            id: socket.id,
            name: username,
        });
        cb({ ok: true });
    });
    socket.on("room:approve", ({ roomName, entrantId }, cb) => {
        const room = Rooms.get(roomName);
        if (!room)
            return cb({ ok: false, msg: "Room is not present" });
        if (room.adminId !== socket.id) {
            return cb({
                ok: false,
                msg: "Only the room admin can approve join requests",
            });
        }
        const user = room.pending.get(entrantId);
        if (!user)
            return cb({ ok: false, msg: "entrant does not exist" });
        room.pending.delete(entrantId);
        room.members.set(entrantId, user);
        io.sockets.sockets.get(entrantId)?.join(roomName);
        io.to(entrantId).emit("room:approved", {
            roomName,
            expiresAt: room.expiresAt,
            members: [...room.members].map(([id, name]) => ({ id, name })),
        });
        io.to(roomName).emit("user:joined", { id: entrantId, name: user });
    });
    socket.on("room:kick", ({ roomName, username }, cb) => {
        const room = Rooms.get(roomName);
        if (!room)
            return cb({ ok: false, msg: "Room is not present" });
        if (room.adminId !== socket.id) {
            return cb({ ok: false, msg: "Only the room admin can kick members" });
        }
        const members = room.members;
        for (const [id, name] of members) {
            if (name === username) {
                members.delete(id);
                io.sockets.sockets.get(id)?.leave(roomName);
                io.to(id).emit("room:kicked", { roomName });
                socket.to(roomName).emit("user:kicked", { id, name });
                return cb({ ok: true, msg: "User kicked" });
            }
        }
        return cb({ ok: false, msg: "User not found" });
    });
    socket.on("signal", ({ to, data }) => {
        socket.to(to).emit("signal", { from: socket.id, data });
    });
    socket.on("disconnect", () => {
        for (const room of Rooms.values()) {
            room.pending.delete(socket.id);
            if (room.members.delete(socket.id)) {
                io.to(room.name).emit("user:left", { id: socket.id });
            }
            if (room.adminId === socket.id)
                destroyRoom(room.name);
        }
    });
});
const port = Number(process.env.PORT) || 3001;
server.listen(port, () => console.log(`Server on: ${port}`));
//# sourceMappingURL=index.js.map