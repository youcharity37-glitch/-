const connectionStatus = document.getElementById("connection-status");
const turnStatus = document.getElementById("turn-status");
const boardEl = document.getElementById("board");
const playersEl = document.getElementById("players");
const logEl = document.getElementById("log");
const sessionSdp = document.getElementById("session-sdp");

const createOfferBtn = document.getElementById("create-offer");
const applyOfferBtn = document.getElementById("apply-offer");
const createAnswerBtn = document.getElementById("create-answer");
const applyAnswerBtn = document.getElementById("apply-answer");
const startGameBtn = document.getElementById("start-game");
const rollDiceBtn = document.getElementById("roll-dice");
const buyPropertyBtn = document.getElementById("buy-property");
const endTurnBtn = document.getElementById("end-turn");

let role = "host";
let connection;
let dataChannel;
let gameState;

const board = [
  { id: 0, name: "起点", type: "start" },
  { id: 1, name: "春风街", type: "property", price: 100, rent: 20 },
  { id: 2, name: "命运", type: "event" },
  { id: 3, name: "青云路", type: "property", price: 120, rent: 24 },
  { id: 4, name: "税务局", type: "tax", amount: 50 },
  { id: 5, name: "河畔大道", type: "property", price: 140, rent: 28 },
  { id: 6, name: "免费停车", type: "rest" },
  { id: 7, name: "星光街", type: "property", price: 160, rent: 32 },
  { id: 8, name: "机会", type: "event" },
  { id: 9, name: "云顶路", type: "property", price: 180, rent: 36 },
  { id: 10, name: "税务局", type: "tax", amount: 70 },
  { id: 11, name: "终点广场", type: "property", price: 200, rent: 40 },
];

const eventCards = [
  { text: "获得投资分红 +50", money: 50 },
  { text: "维修房屋 -40", money: -40 },
  { text: "抽奖中奖 +30", money: 30 },
  { text: "交通罚单 -30", money: -30 },
];

function log(message) {
  const entry = document.createElement("div");
  entry.className = "log-entry";
  entry.textContent = message;
  logEl.prepend(entry);
}

function setStatus(text) {
  turnStatus.textContent = text;
}

function updateRole() {
  role = document.querySelector("input[name='role']:checked").value;
  const isHost = role === "host";
  createOfferBtn.disabled = !isHost;
  applyAnswerBtn.disabled = !isHost;
  applyOfferBtn.disabled = isHost;
  createAnswerBtn.disabled = isHost;
}

function renderBoard() {
  boardEl.innerHTML = "";
  board.forEach((tile) => {
    const tileEl = document.createElement("div");
    tileEl.className = "tile";
    tileEl.innerHTML = `
      <div class="name">${tile.name}</div>
      <div class="meta">${tile.type === "property" ? `¥${tile.price}/租金 ¥${tile.rent}` : tile.type}</div>
    `;

    if (gameState) {
      if (tile.ownerId !== undefined) {
        tileEl.classList.add("owner");
      }
      if (gameState.players[gameState.currentPlayer].position === tile.id) {
        tileEl.classList.add("current");
      }
    }

    boardEl.appendChild(tileEl);
  });
}

function renderPlayers() {
  playersEl.innerHTML = "";
  if (!gameState) {
    return;
  }
  gameState.players.forEach((player, index) => {
    const card = document.createElement("div");
    card.className = "player-card";
    card.innerHTML = `<span>${player.name} ${index === gameState.currentPlayer ? "(行动中)" : ""}</span><span>¥${player.money}</span>`;
    playersEl.appendChild(card);
  });
}

function updateUI() {
  renderBoard();
  renderPlayers();
  updateActionButtons();
}

function updateActionButtons() {
  const isHost = role === "host";
  const isMyTurn = gameState && gameState.currentPlayer === gameState.turnOwner;
  const canAct = isHost && isMyTurn && gameState.phase !== "waiting";

  rollDiceBtn.disabled = !canAct || gameState.phase !== "roll";
  buyPropertyBtn.disabled = !canAct || gameState.phase !== "buy";
  endTurnBtn.disabled = !canAct || gameState.phase !== "end";
  startGameBtn.disabled = !isHost;
}

function createGameState() {
  return {
    players: [
      { id: 0, name: "房主", position: 0, money: 500, properties: [] },
      { id: 1, name: "玩家", position: 0, money: 500, properties: [] },
    ],
    currentPlayer: 0,
    turnOwner: 0,
    phase: "roll",
  };
}

function broadcastState() {
  if (!dataChannel || dataChannel.readyState !== "open") return;
  dataChannel.send(JSON.stringify({ type: "state", payload: gameState }));
}

function setGameState(state) {
  gameState = state;
  updateUI();
}

function handleTile(player, tile) {
  if (tile.type === "property") {
    if (tile.ownerId === undefined) {
      setStatus(`${player.name} 可购买 ${tile.name} (¥${tile.price})`);
      gameState.phase = "buy";
      return;
    }
    if (tile.ownerId !== player.id) {
      const rent = tile.rent;
      player.money -= rent;
      const owner = gameState.players[tile.ownerId];
      owner.money += rent;
      log(`${player.name} 向 ${owner.name} 支付租金 ¥${rent}`);
    }
  }

  if (tile.type === "tax") {
    player.money -= tile.amount;
    log(`${player.name} 缴税 ¥${tile.amount}`);
  }

  if (tile.type === "event") {
    const card = eventCards[Math.floor(Math.random() * eventCards.length)];
    player.money += card.money;
    log(`${player.name} 事件：${card.text}`);
  }

  gameState.phase = "end";
  setStatus(`${player.name} 行动结束，请结束回合`);
}

function handleRoll() {
  const player = gameState.players[gameState.currentPlayer];
  const dice = Math.floor(Math.random() * 6) + 1;
  player.position = (player.position + dice) % board.length;
  log(`${player.name} 掷出 ${dice}，前进到 ${board[player.position].name}`);
  handleTile(player, board[player.position]);
  broadcastState();
  updateUI();
}

function handleBuy() {
  const player = gameState.players[gameState.currentPlayer];
  const tile = board[player.position];
  if (tile.type !== "property" || tile.ownerId !== undefined) return;
  if (player.money < tile.price) {
    log(`${player.name} 资金不足，无法购买 ${tile.name}`);
    gameState.phase = "end";
    setStatus(`${player.name} 行动结束，请结束回合`);
    broadcastState();
    updateUI();
    return;
  }
  player.money -= tile.price;
  player.properties.push(tile.id);
  tile.ownerId = player.id;
  log(`${player.name} 购买了 ${tile.name}`);
  gameState.phase = "end";
  setStatus(`${player.name} 行动结束，请结束回合`);
  broadcastState();
  updateUI();
}

function handleEndTurn() {
  const player = gameState.players[gameState.currentPlayer];
  log(`${player.name} 结束回合`);
  gameState.currentPlayer = (gameState.currentPlayer + 1) % gameState.players.length;
  gameState.turnOwner = gameState.currentPlayer;
  gameState.phase = "roll";
  setStatus(`${gameState.players[gameState.currentPlayer].name} 请掷骰子`);
  broadcastState();
  updateUI();
}

function setupPeerConnection() {
  connection = new RTCPeerConnection({
    iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
  });

  connection.oniceconnectionstatechange = () => {
    connectionStatus.textContent = `连接状态：${connection.iceConnectionState}`;
  };

  connection.ondatachannel = (event) => {
    dataChannel = event.channel;
    bindDataChannel();
  };
}

function bindDataChannel() {
  if (!dataChannel) return;
  dataChannel.onopen = () => {
    connectionStatus.textContent = "已连接";
    log("数据通道已建立");
  };
  dataChannel.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.type === "state") {
      setGameState(message.payload);
      setStatus(`${gameState.players[gameState.currentPlayer].name} 的回合`);
    }
  };
}

async function createOffer() {
  setupPeerConnection();
  dataChannel = connection.createDataChannel("monopoly");
  bindDataChannel();
  const offer = await connection.createOffer();
  await connection.setLocalDescription(offer);
  await waitForIceGathering();
  sessionSdp.value = JSON.stringify(connection.localDescription);
  log("已生成房主 Offer");
}

async function applyOffer() {
  setupPeerConnection();
  const remote = JSON.parse(sessionSdp.value);
  await connection.setRemoteDescription(remote);
  log("已应用房主 Offer");
}

async function createAnswer() {
  const answer = await connection.createAnswer();
  await connection.setLocalDescription(answer);
  await waitForIceGathering();
  sessionSdp.value = JSON.stringify(connection.localDescription);
  log("已生成玩家 Answer");
}

async function applyAnswer() {
  const remote = JSON.parse(sessionSdp.value);
  await connection.setRemoteDescription(remote);
  log("已应用玩家 Answer");
}

function waitForIceGathering() {
  return new Promise((resolve) => {
    if (connection.iceGatheringState === "complete") {
      resolve();
      return;
    }
    const handler = () => {
      if (connection.iceGatheringState === "complete") {
        connection.removeEventListener("icegatheringstatechange", handler);
        resolve();
      }
    };
    connection.addEventListener("icegatheringstatechange", handler);
  });
}

function startGame() {
  gameState = createGameState();
  setStatus("房主回合：请掷骰子");
  log("游戏开始");
  broadcastState();
  updateUI();
}

function bindEvents() {
  document.querySelectorAll("input[name='role']").forEach((input) => {
    input.addEventListener("change", updateRole);
  });

  createOfferBtn.addEventListener("click", createOffer);
  applyOfferBtn.addEventListener("click", applyOffer);
  createAnswerBtn.addEventListener("click", createAnswer);
  applyAnswerBtn.addEventListener("click", applyAnswer);
  startGameBtn.addEventListener("click", startGame);
  rollDiceBtn.addEventListener("click", handleRoll);
  buyPropertyBtn.addEventListener("click", handleBuy);
  endTurnBtn.addEventListener("click", handleEndTurn);
}

updateRole();
renderBoard();
bindEvents();
