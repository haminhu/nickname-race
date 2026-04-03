const express = require("express");
const http = require("http");
const path = require("path");
const WebSocket = require("ws");

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, "public")));

const state = {
  phase: "lobby",
  players: new Map(),
  hostId: null,
  startedAt: null,
  endsAt: null,
  results: [],
  tickTimer: null,
  finishOrder: []
};

function broadcast(type, payload = {}) {
  const msg = JSON.stringify({ type, payload });
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  });
}

function getPlayers() {
  return [...state.players.values()];
}

function resetRace() {
  state.results = [];
  state.finishOrder = [];
  let i = 0;

  state.players.forEach((p) => {
    p.progress = 0;
    p.finished = false;
    p.rank = null;
    p.lane = i % 8;
    p.speed = 0.8 + Math.random() * 0.5;
    p.stunUntil = 0;
    i++;
  });
}

function startRace() {
  state.phase = "race";
  state.startedAt = Date.now();
  state.endsAt = state.startedAt + 30000;

  state.tickTimer = setInterval(() => {
    const now = Date.now();

    state.players.forEach((p) => {
      if (p.finished) return;
      if (now < p.stunUntil) return;

      let d = p.speed * 0.012;
      const r = Math.random();

      if (r < 0.02) {
        p.stunUntil = now + 500;
      } else if (r < 0.06) {
        d *= 0.5;
      } else if (r < 0.1) {
        d *= 1.7;
      }

      p.progress += d;

      if (p.progress >= 1) {
        p.progress = 1;
        p.finished = true;
        p.rank = state.finishOrder.length + 1;
        state.finishOrder.push(p.id);

        if (p.rank <= 7) {
          state.results.push({
            rank: p.rank,
            nickname: p.nickname
          });
        }
      }
    });

    const end = now >= state.endsAt || state.results.length >= 7;

    broadcast("tick", {
      phase: state.phase,
      players: getPlayers(),
      results: state.results,
      endsAt: state.endsAt,
      hostId: state.hostId
    });

    if (end) {
      clearInterval(state.tickTimer);
      state.tickTimer = null;

      const remain = [...state.players.values()]
        .filter((p) => !p.rank)
        .sort((a, b) => b.progress - a.progress);

      for (const p of remain) {
        const rank = state.results.length + 1;
        if (rank > 7) break;
        p.rank = rank;
        state.results.push({
          rank,
          nickname: p.nickname
        });
      }

      state.phase = "result";

      broadcast("state", {
        phase: state.phase,
        players: getPlayers(),
        results: state.results,
        hostId: state.hostId,
        endsAt: state.endsAt
      });
    }
  }, 100);
}

wss.on("connection", (ws) => {
  const id = Math.random().toString(36).slice(2, 10);
  ws.id = id;

  ws.on("message", (raw) => {
    const msg = JSON.parse(raw.toString());

    if (msg.type === "join") {
      const nickname = String(msg.payload?.nickname || "").trim();

      if (!nickname) return;

      state.players.set(id, {
        id,
        nickname,
        progress: 0,
        finished: false,
        rank: null,
        lane: state.players.size % 8,
        speed: 1,
        stunUntil: 0
      });

      if (!state.hostId) state.hostId = id;

      ws.send(JSON.stringify({
        type: "joined",
        payload: {
          myId: id,
          hostId: state.hostId
        }
      }));

      broadcast("state", {
        phase: state.phase,
        players: getPlayers(),
        hostId: state.hostId,
        results: state.results,
        endsAt: state.endsAt
      });
    }

    if (msg.type === "startRace") {
      if (ws.id === state.hostId && state.phase !== "race") {
        resetRace();
        startRace();
      }
    }

    if (msg.type === "resetRace") {
      if (ws.id === state.hostId) {
        state.phase = "lobby";
        resetRace();
        state.results = [];
        broadcast("state", {
          phase: state.phase,
          players: getPlayers(),
          hostId: state.hostId,
          results: state.results,
          endsAt: null
        });
      }
    }
  });

  ws.on("close", () => {
    state.players.delete(id);

    if (state.hostId === id) {
      const next = state.players.keys().next();
      state.hostId = next.done ? null : next.value;
    }

    broadcast("state", {
      phase: state.phase,
      players: getPlayers(),
      hostId: state.hostId,
      results: state.results,
      endsAt: state.endsAt
    });
  });
});

server.listen(PORT, () => {
  console.log(`Server listening on ${PORT}`);
});