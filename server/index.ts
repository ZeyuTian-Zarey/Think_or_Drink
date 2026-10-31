import express from "express";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { resolve } from "node:path";
import { randomInt } from "node:crypto";
import { Room } from "./game.js";
import { categories, formalQuestions } from "./bank.js";
const app = express();
const http = createServer(app);
const io = new Server(http, { maxHttpBufferSize: 16384 });
const rooms = new Map<string, Room>();
const connections = new Map<string, string>();
const send = (room: Room) => {
  for (const p of room.players) {
    const sid = connections.get(p.token);
    if (sid) io.to(sid).emit("state", room.view(p.id));
  }
};
app.get("/api/health", (_req, res) => res.json({ ok: true }));
app.get("/api/catalog", (_req, res) =>
  res.json({ categories, formalCount: formalQuestions.length }),
);
io.on("connection", (socket) => {
  let count = 0;
  const rate = setInterval(() => (count = 0), 10000);
  socket.on("action", (input, ack) => {
    if (typeof ack !== "function") return;
    try {
      if (++count > 40) throw new Error("操作太快，请稍后再试");
      if (!input || typeof input !== "object") throw new Error("请求无效");
      const { type, ...payload } = input;
      let room: Room;
      let player;
      if (["create", "join", "resume"].includes(type)) {
        if (socket.data.token) throw new Error("你已在房间内");
        if (type === "create") {
          if (rooms.size >= 1000) throw new Error("房间繁忙，请稍后重试");
          let code;
          do {
            code = String(randomInt(100000, 1000000));
          } while (rooms.has(code));
          room = new Room(code, payload.settings ?? {});
          player = room.add(payload.name);
          rooms.set(code, room);
        } else {
          room = rooms.get(String(payload.code))!;
          if (!room) throw new Error("房间不存在或已过期");
          if (type === "join") player = room.add(payload.name);
          else {
            player = room.players.find((p) => p.token === payload.token);
            if (!player) throw new Error("身份已失效，请重新加入");
          }
        }
        const previous = connections.get(player.token);
        if (previous) {
          const old = io.sockets.sockets.get(previous);
          if (old) {
            old.emit("replaced");
            old.disconnect(true);
          }
        }
        socket.data = { code: room.code, id: player.id, token: player.token };
        connections.set(player.token, socket.id);
        room.connection(player.id, true);
        room.touched = Date.now();
        ack({
          ok: true,
          identity: { code: room.code, id: player.id, token: player.token },
        });
        send(room);
        return;
      }
      room = rooms.get(socket.data.code)!;
      if (!room) throw new Error("房间已过期，请重新加入");
      player = room.player(socket.data.id);
      room.touched = Date.now();
      if (room.tick()) send(room);
      switch (type) {
        case "settings":
          room.update(player.id, payload.settings);
          break;
        case "start":
          room.start(player.id);
          break;
        case "category":
          room.choose(player.id, payload.categoryId);
          break;
        case "bet":
          room.bet(player.id, payload.value);
          break;
        case "answer":
          room.answer(player.id, payload.option);
          break;
        case "next":
          room.next(player.id);
          break;
        case "replay":
          room.replay(player.id);
          break;
        case "skip":
          room.skip(player.id);
          break;
        case "pause":
          if (typeof payload.value !== "boolean") throw new Error("请求无效");
          player.paused = payload.value;
          break;
        case "remove": {
          const target = room.player(payload.id);
          room.remove(player.id, target.id);
          const sid = connections.get(target.token);
          if (sid) {
            const targetSocket = io.sockets.sockets.get(sid);
            if (targetSocket) {
              targetSocket.data = {};
              targetSocket.emit("removed");
            }
          }
          connections.delete(target.token);
          break;
        }
        case "leave": {
          if (room.stage !== "lobby" && room.stage !== "finished")
            throw new Error("对局中请使用暂离，保留重连身份");
          room.players = room.players.filter((p) => p.id !== player.id);
          if (room.hostId === player.id)
            room.hostId = room.players[0]?.id ?? "";
          connections.delete(player.token);
          socket.data = {};
          if (!room.players.length) rooms.delete(room.code);
          break;
        }
        default:
          throw new Error("未知操作");
      }
      ack({ ok: true });
      send(room);
    } catch (e) {
      ack({ ok: false, error: e instanceof Error ? e.message : "操作失败" });
    }
  });
  socket.on("disconnect", () => {
    clearInterval(rate);
    const { code, id, token } = socket.data;
    if (connections.get(token) !== socket.id) return;
    connections.delete(token);
    const room = rooms.get(code);
    if (room?.players.some((p) => p.id === id)) {
      room.connection(id, false);
      send(room);
    }
  });
});
const timer = setInterval(() => {
  for (const [code, room] of rooms) {
    if (room.tick()) send(room);
    if (
      !room.players.some((p) => p.online) &&
      Date.now() - room.touched > 2 * 60 * 60 * 1000
    )
      rooms.delete(code);
  }
}, 250);
if (process.env.NODE_ENV !== "production") {
  const { createServer: createViteServer } = await import("vite");
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: "spa",
  });
  app.use(vite.middlewares);
} else {
  app.use(express.static(resolve("dist")));
  app.get("/{*path}", (_req, res) => res.sendFile(resolve("dist/index.html")));
}
const port = Number(process.env.PORT) || 3000;
http.listen(port, "0.0.0.0", () =>
  console.log(`Think or Drink listening on port ${port}`),
);
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, () => {
    clearInterval(timer);
    io.close();
    http.close(() => process.exit(0));
  });
