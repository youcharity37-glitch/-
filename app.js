const connectionStatus = document.getElementById("connection-status");
const turnStatus = document.getElementById("turn-status");
const boardEl = document.getElementById("board");
const playersEl = document.getElementById("players");
const logEl = document.getElementById("log");
const sessionSdp = document.getElementById("session-sdp");
const diceResultEl = document.getElementById("dice-result");
const currentTileEl = document.getElementById("current-tile");

const createOfferBtn = document.getElementById("create-offer");
const applyOfferBtn = document.getElementById("apply-offer");
const createAnswerBtn = document.getElementById("create-answer");
const applyAnswerBtn = document.getElementById("apply-answer");
const startGameBtn = document.getElementById("start-game");
const rollDiceBtn = document.getElementById("roll-dice");
const buyPropertyBtn = document.getElementById("buy-property");
const upgradePropertyBtn = document.getElementById("upgrade-property");
const endTurnBtn = document.getElementById("end-turn");

let role = "host";
let connection;
let dataChannel;
let gameState;

const baseBoard = [
  { id: 0, name: "起点", type: "start" },
  { id: 1, name: "春风街", type: "property", price: 120, rent: 24, upgradeCost: 80 },
  { id: 2, name: "机会", type: "chance" },
  { id: 3, name: "青云路", type: "property", price: 140, rent: 28, upgradeCost: 90 },
  { id: 4, name: "税务局", type: "tax", amount: 60 },
  { id: 5, name: "河畔大道", type: "property", price: 160, rent: 32, upgradeCost: 100 },
  { id: 6, name: "小型公园", type: "rest" },
  { id: 7, name: "星光街", type: "property", price: 180, rent: 36, upgradeCost: 110 },
  { id: 8, name: "命运", type: "chance" },
  { id: 9, name: "云顶路", type: "property", price: 200, rent: 40, upgradeCost: 120 },
  { id: 10, name: "监狱", type: "jail" },
  { id: 11, name: "晨曦广场", type: "property", price: 220, rent: 44, upgradeCost: 130 },
  { id: 12, name: "税务局", type: "tax", amount: 80 },
  { id: 13, name: "云港路", type: "property", price: 240, rent: 48, upgradeCost: 140 },
  { id: 14, name: "机会", type: "chance" },
  { id: 15, name: "松林街", type: "property", price: 260, rent: 52, upgradeCost: 150 },
  { id: 16, name: "免费停车", type: "rest" },
  { id: 17, name: "恒星大道", type: "property", price: 280, rent: 56, upgradeCost: 160 },
  { id: 18, name: "前往监狱", type: "goToJail" },
  { id: 19, name: "终点广场", type: "property", price: 300, rent: 60, upgradeCost: 180 },
];

const chanceCards = [
  { text: "获得投资分红 +80", money: 80 },
  { text: "维修房屋 -60", money: -60 },
  { text: "抽奖中奖 +50", money: 50 },
  { text: "交通罚单 -40", money: -40 },
  { text: "前进 3 格", move: 3 },
  { text: "后退 2 格", move: -2 },
  { text: "直接回到起点", moveTo: 0 },
];

const salaryOnPassStart = 120;
const jailTurns = 1;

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
  if (!gameState) {
    baseBoard.forEach((tile) => renderTile(tile));
    return;
  }
  gameState.board.forEach((tile) => renderTile(tile));
}

function renderTile(tile) {
  const tileEl = document.createElement("div");
  tileEl.className = "tile";
  const levelText = tile.type === "property" ? `等级 ${tile.level ?? 0}` : tile.type;
  tileEl.innerHTML = `
    <div class="name">${tile.name}</div>
    <div class="meta">${tile.type === "property" ? `¥${tile.price}/租金 ¥${tile.rent} (${levelText})` : levelText}</div>
  `;

  if (gameState) {
    if (tile.ownerId !== undefined) {
      tileEl.classList.add("owner");
      const tag = document.createElement("div");
      tag.className = "owner-tag";
      tag.textContent = gameState.players[tile.ownerId]?.name ?? "玩家";
      tileEl.appendChild(tag);
    }
    if (gameState.players[gameState.currentPlayer].position === tile.id) {
      tileEl.classList.add("current");
    }
  }

  boardEl.appendChild(tileEl);
}

function renderPlayers() {
  playersEl.innerHTML = "";
  if (!gameState) {
    return;
  }
  gameState.players.forEach((player, index) => {
    const card = document.createElement("div");
    card.className = "player-card";
    const properties = gameState.board.filter((tile) => tile.ownerId === player.id);
    card.innerHTML = `
      <span><strong>${player.name}</strong> ${index === gameState.currentPlayer ? "(行动中)" : ""}</span>
      <span><span>现金</span><span>¥${player.money}</span></span>
      <span><span>地产</span><span>${properties.length} 个</span></span>
      <span><span>状态</span><span>${player.inJail > 0 ? "监狱中" : "正常"}</span></span>
    `;
    playersEl.appendChild(card);
  });
}

function updateUI() {
  renderBoard();
  renderPlayers();
  updateInfo();
  updateActionButtons();
}

function updateInfo() {
  if (!gameState) {
    diceResultEl.textContent = "-";
    currentTileEl.textContent = "-";
    return;
  }
  diceResultEl.textContent = gameState.lastDice ?? "-";
  const tile = gameState.board[gameState.players[gameState.currentPlayer].position];
  currentTileEl.textContent = tile?.name ?? "-";
}

function updateActionButtons() {
  const isHost = role === "host";
  const isMyTurn = gameState && gameState.currentPlayer === gameState.turnOwner;
  const canAct = isHost && isMyTurn && gameState.phase !== "waiting";
  const canUpgrade = canAct && gameState.phase === "buy" && canUpgradeCurrentTile();

  rollDiceBtn.disabled = !canAct || gameState.phase !== "roll";
  buyPropertyBtn.disabled = !canAct || gameState.phase !== "buy" || !canBuyCurrentTile();
  upgradePropertyBtn.disabled = !canUpgrade;
  endTurnBtn.disabled = !canAct || gameState.phase !== "end";
  startGameBtn.disabled = !isHost;
}

function createGameState() {
  return {
    board: baseBoard.map((tile) => ({ ...tile, ownerId: undefined, level: 0 })),
    players: [
      { id: 0, name: "房主", position: 0, money: 600, inJail: 0 },
      { id: 1, name: "玩家", position: 0, money: 600, inJail: 0 },
    ],
    currentPlayer: 0,
    turnOwner: 0,
    phase: "roll",
    lastDice: null,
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

function canBuyCurrentTile() {
  const player = gameState.players[gameState.currentPlayer];
  const tile = gameState.board[player.position];
  return tile.type === "property" && tile.ownerId === undefined && player.money >= tile.price;
}

function canUpgradeCurrentTile() {
  const player = gameState.players[gameState.currentPlayer];
  const tile = gameState.board[player.position];
  return (
    tile.type === "property" &&
    tile.ownerId === player.id &&
    tile.level < 3 &&
    player.money >= tile.upgradeCost
  );
}

function applyChance(player, card) {
  if (card.money) {
    player.money += card.money;
  }
  if (card.move) {
    movePlayer(player, card.move);
  }
  if (card.moveTo !== undefined) {
    movePlayerTo(player, card.moveTo);
  }
  log(`${player.name} 抽到机会：${card.text}`);
}

function movePlayer(player, steps) {
  const oldPosition = player.position;
  let next = (player.position + steps) % gameState.board.length;
  if (next < 0) {
    next += gameState.board.length;
  }
  if (steps > 0 && next < oldPosition) {
    player.money += salaryOnPassStart;
    log(`${player.name} 经过起点，获得 ¥${salaryOnPassStart}`);
  }
  player.position = next;
}

function movePlayerTo(player, target) {
  const oldPosition = player.position;
  if (target < oldPosition) {
    player.money += salaryOnPassStart;
    log(`${player.name} 经过起点，获得 ¥${salaryOnPassStart}`);
  }
  player.position = target;
}

function handleTile(player, tile) {
  if (tile.type === "property") {
    if (tile.ownerId === undefined) {
      setStatus(`${player.name} 可购买 ${tile.name} (¥${tile.price})`);
      gameState.phase = "buy";
      return;
    }
    if (tile.ownerId !== player.id) {
      const rent = tile.rent * (tile.level + 1);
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

  if (tile.type === "chance") {
    const card = chanceCards[Math.floor(Math.random() * chanceCards.length)];
    applyChance(player, card);
  }

  if (tile.type === "goToJail") {
    player.position = 10;
    player.inJail = jailTurns;
    log(`${player.name} 被送往监狱，暂停 ${jailTurns} 回合`);
  }

  gameState.phase = "end";
  setStatus(`${player.name} 行动结束，请结束回合`);
}

function handleRoll() {
  const player = gameState.players[gameState.currentPlayer];
  if (player.inJail > 0) {
    player.inJail -= 1;
    log(`${player.name} 监狱中，跳过本回合`);
    gameState.phase = "end";
    setStatus(`${player.name} 行动结束，请结束回合`);
    broadcastState();
    updateUI();
    return;
  }

  const dice = Math.floor(Math.random() * 6) + 1;
  gameState.lastDice = dice;
  const oldPosition = player.position;
  player.position = (player.position + dice) % gameState.board.length;
  if (player.position < oldPosition) {
    player.money += salaryOnPassStart;
    log(`${player.name} 经过起点，获得 ¥${salaryOnPassStart}`);
  }
  log(`${player.name} 掷出 ${dice}，前进到 ${gameState.board[player.position].name}`);
  handleTile(player, gameState.board[player.position]);
  broadcastState();
  updateUI();
}

function handleBuy() {
  const player = gameState.players[gameState.currentPlayer];
  const tile = gameState.board[player.position];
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
  tile.ownerId = player.id;
  log(`${player.name} 购买了 ${tile.name}`);
  gameState.phase = "end";
  setStatus(`${player.name} 行动结束，请结束回合`);
  broadcastState();
  updateUI();
}

function handleUpgrade() {
  const player = gameState.players[gameState.currentPlayer];
  const tile = gameState.board[player.position];
  if (!canUpgradeCurrentTile()) return;
  player.money -= tile.upgradeCost;
  tile.level += 1;
  log(`${player.name} 升级 ${tile.name}，当前等级 ${tile.level}`);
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
  upgradePropertyBtn.addEventListener("click", handleUpgrade);
  endTurnBtn.addEventListener("click", handleEndTurn);
}

updateRole();
renderBoard();
bindEvents();
