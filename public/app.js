let ws;
let myId = null;
let hostId = null;
let latestState = {
  phase: "lobby",
  players: [],
  results: [],
  endsAt: null
};

const joinPanel = document.getElementById("joinPanel");
const joinBtn = document.getElementById("joinBtn");
const joinMsg = document.getElementById("joinMsg");
const nicknameInput = document.getElementById("nicknameInput");

const controlPanel = document.getElementById("controlPanel");
const phaseText = document.getElementById("phaseText");
const playerCount = document.getElementById("playerCount");
const timeLeft = document.getElementById("timeLeft");
const startBtn = document.getElementById("startBtn");
const resetBtn = document.getElementById("resetBtn");

const track = document.getElementById("track");
const resultList = document.getElementById("resultList");

for (let i = 0; i < 8; i++) {
  const lane = document.createElement("div");
  lane.className = "lane";
  lane.style.top = `${i * 64}px`;
  track.appendChild(lane);
}

function connect() {
  const protocol = location.protocol === "https:" ? "wss:" : "ws:";
  ws = new WebSocket(`${protocol}//${location.host}`);

  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);

    if (msg.type === "joined") {
      myId = msg.payload.myId;
      hostId = msg.payload.hostId;
      joinPanel.classList.add("hidden");
      controlPanel.classList.remove("hidden");
    }

    if (msg.type === "state" || msg.type === "tick") {
      latestState = msg.payload;
      hostId = msg.payload.hostId ?? hostId;
      render();
    }
  });
}

function joinGame() {
  const nickname = nicknameInput.value.trim();
  if (!nickname) {
    joinMsg.textContent = "닉네임을 입력하세요.";
    return;
  }

  ws.send(JSON.stringify({
    type: "join",
    payload: { nickname }
  }));
}

function render() {
  phaseText.textContent = latestState.phase;
  playerCount.textContent = latestState.players.length;

  startBtn.classList.toggle(
    "hidden",
    !(myId && hostId && myId === hostId && latestState.phase !== "race")
  );

  resetBtn.classList.toggle(
    "hidden",
    !(myId && hostId && myId === hostId && latestState.phase === "result")
  );

  if (latestState.phase === "race" && latestState.endsAt) {
    const sec = Math.max(0, Math.ceil((latestState.endsAt - Date.now()) / 1000));
    timeLeft.textContent = String(sec);
  } else {
    timeLeft.textContent = "30";
  }

  renderPlayers();
  renderResults();
}

function renderPlayers() {
  document.querySelectorAll(".ball").forEach((el) => el.remove());

  latestState.players.forEach((p, index) => {
    const ball = document.createElement("div");
    ball.className = "ball";
    ball.textContent = p.nickname.slice(0, 6);

    const lane = p.lane ?? (index % 8);
    const top = lane * 64 + 8;
    const left = p.progress * (track.clientWidth - 60) + 8;

    ball.style.top = `${top}px`;
    ball.style.left = `${left}px`;

    if (p.id === myId) {
      ball.style.outline = "3px solid #222";
    }

    track.appendChild(ball);
  });
}

function renderResults() {
  resultList.innerHTML = "";

  latestState.results
    .sort((a, b) => a.rank - b.rank)
    .forEach((r) => {
      const li = document.createElement("li");
      li.textContent = `${r.rank}등 - ${r.nickname}`;
      if (r.rank <= 3) li.classList.add("result-top");
      resultList.appendChild(li);
    });
}

joinBtn.addEventListener("click", joinGame);

nicknameInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") joinGame();
});

startBtn.addEventListener("click", () => {
  ws.send(JSON.stringify({ type: "startRace" }));
});

resetBtn.addEventListener("click", () => {
  ws.send(JSON.stringify({ type: "resetRace" }));
});

setInterval(() => {
  if (latestState.phase === "race") render();
}, 200);

connect();