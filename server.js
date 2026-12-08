const path = require("path");
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 3000;
const rooms = ["Yeşilçam Kıraathanesi", "Müzik & Radyo", "Serbest Kürsü"];
const users = {};

app.get("/", (req, res) => { res.sendFile(path.join(__dirname, "index.html")); });

function sendUsers(room) {
  const list = Object.entries(users)
    .filter(([, u]) => u.room === room)
    .map(([id, u]) => ({ id, name: u.name, muted: u.muted }));
  io.to(room).emit("room_users", list);
}

io.on("connection", (socket) => {
  socket.emit("rooms_list", rooms);

  socket.on("join_room", ({ name, room }) => {
    const clean = (name || "Misafir").trim().slice(0, 24);
    const target = rooms.includes(room) ? room : rooms[0];
    if (users[socket.id]?.room) {
      const old = users[socket.id].room;
      socket.leave(old);
      sendUsers(old);
    }
    users[socket.id] = { name: clean, room: target, muted: false };
    socket.join(target);
    socket.to(target).emit("system_msg", `${clean} odaya katıldı.`);
    sendUsers(target);
    socket.to(target).emit("peer_joined", { peerId: socket.id, name: clean });
  });

  socket.on("toggle_mute", (muted) => {
    if (!users[socket.id]) return;
    users[socket.id].muted = Boolean(muted);
    sendUsers(users[socket.id].room);
  });

  socket.on("chat_msg", (text) => {
    const u = users[socket.id];
    const clean = String(text || "").trim().slice(0, 500);
    if (!u || !clean) return;
    io.to(u.room).emit("chat_msg", {
      sender: u.name,
      text: clean,
      time: new Date().toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })
    });
  });

  socket.on("webrtc_offer", (d) => io.to(d.to).emit("webrtc_offer", { from: socket.id, offer: d.offer }));
  socket.on("webrtc_answer", (d) => io.to(d.to).emit("webrtc_answer", { from: socket.id, answer: d.answer }));
  socket.on("webrtc_ice", (d) => io.to(d.to).emit("webrtc_ice", { from: socket.id, candidate: d.candidate }));

  socket.on("disconnect", () => {
    const u = users[socket.id];
    if (!u) return;
    delete users[socket.id];
    socket.to(u.room).emit("system_msg", `${u.name} odadan ayrıldı.`);
    socket.to(u.room).emit("peer_left", { peerId: socket.id });
    sendUsers(u.room);
  });
});

server.listen(PORT, () => console.log("Çalışıyor: http://localhost:" + PORT));
