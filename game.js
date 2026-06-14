// ══════════════════════════════════════
//  捉烏蠅 4-Player  (1 Human + 3 AI)
// ══════════════════════════════════════

const SUITS = ['spade','diamond','heart','club'];
const RANKS = ['1','2','3','4','5','6','7','8','9','10','11','12','13'];
const FUNCTION_RANKS = ['2','7','8','11','12'];
const LABEL = {
  '1':'A',
  '11':'J',
  '12':'Q',
  '13':'K',
};
const SUIT_SYMBOL = {
  spade:'♠',
  diamond:'♦',
  heart:'♥',
  club:'♣',
};
const TURN_DELAY_MS = 2000;
const MAX_HAND_SIZE = 9;
const FOUR_KIND_MAX_HAND_SIZE = 6;
const BUST_SCORE = -10;
const MATCH_ROUNDS = 5;
const PLAYER_IDX = 0; // human is always index 0
const CHIP_RATE_OPTIONS = [5, 10, 25, 50];
const DEFAULT_PLAYER_NAMES = ['你', 'Andy', 'Edwin', 'Jason'];
const AVATAR_OPTIONS = [
  { id: 'cha-chan', label: '茶記仔' },
  { id: 'neon', label: '霓虹妹' },
  { id: 'cap', label: '鴨舌帽' },
  { id: 'glasses', label: '眼鏡王' },
  { id: 'lucky', label: '發財仔' },
  { id: 'cat', label: '貓耳' },
  { id: 'star', label: '星星眼' },
  { id: 'boss', label: '小老闆' },
  { id: 'duck', label: '膠鴨' },
  { id: 'hero', label: '飛牌俠' },
];
const AI_PERSONALITIES = {
  1: '保守型',
  2: '進攻型',
  3: '記牌型',
};
let playerNames = [...DEFAULT_PLAYER_NAMES];
const TUTORIAL_TIPS = [
  {
    id: 'match-goal',
    title: '5局 Match 目標',
    body: '這是 5 局累計籌碼。別只看眼前能否出完；防出沖、避免爆煲，通常比快一手更值錢。',
  },
  {
    id: 'follow-basics',
    title: '基本跟牌',
    body: '先看桌面花色和點數，再想出牌後會不會把下家送進低手牌或高壓狀態。沒有合適選擇才摸牌。',
  },
  {
    id: 'four-kind-memory',
    title: '4條記牌',
    body: '每個點數全副只有 4 張。某點數已見得少、對手手牌又變薄時，打同點前先想是否可能補成第 4 張。',
  },
  {
    id: 'bust-pressure',
    title: '爆煲攻防',
    body: '7 至 8 張是危險區。2 和 7 可以推高別人的手牌，也要預留退路，避免自己之後被迫摸到 9 張。',
  },
  {
    id: 'function-cards',
    title: '功能牌用途',
    body: '2/7 壓牌量，8 改花色，J 改方向，Q 跳過下家。把它們當節奏工具，不是有就必須出。',
  },
];

// ── State ──
let deck        = [];
let players     = [];   // [{name, hand, isHuman}]
let discardPile = [];
let currentColor= '';   // current suit
let currentIdx  = 0;    // whose turn (0 = human)
let direction   = 1;    // 1 = clockwise, -1 = counter
let gameActive  = false;
let pendingSuitChoice = null;
let turnLocked = false;
let scoreHistory = DEFAULT_PLAYER_NAMES.map(() => []);
let pendingRoundScores = DEFAULT_PLAYER_NAMES.map(() => 0);
let chipRate = 10;
let audioCtx = null;
let playerAvatarIdx = 0;
let roundToken = 0;
const activeTimeouts = new Set();
let eventLog = [];
let matchComplete = false;
let tutorialState = {
  active: false,
  dismissed: false,
  currentId: null,
  queue: [],
  shownIds: new Set(),
};
let tutorialTimer;

function nextRoundToken() {
  roundToken++;
  clearRoundTimeouts();
  clearTimeout(msgTimer);
  clearTimeout(tutorialTimer);
  return roundToken;
}

function clearRoundTimeouts() {
  activeTimeouts.forEach(timeoutId => clearTimeout(timeoutId));
  activeTimeouts.clear();
}

function scheduleRoundTimeout(callback, delay = TURN_DELAY_MS, token = roundToken) {
  const timeoutId = setTimeout(() => {
    activeTimeouts.delete(timeoutId);
    if (token !== roundToken) return;
    callback();
  }, delay);
  activeTimeouts.add(timeoutId);
  return timeoutId;
}

// ── Deck ──
function buildDeck() {
  const cards = [];
  for (const color of SUITS) {
    for (const value of RANKS) cards.push({ color, value });
  }
  return cards;
}

function shuffle(arr) {
  for (let i = arr.length-1; i > 0; i--) {
    const j = Math.floor(Math.random()*(i+1));
    [arr[i],arr[j]] = [arr[j],arr[i]];
  }
  return arr;
}

function drawCard() {
  if (deck.length === 0) {
    const top = discardPile.pop();
    deck = shuffle(discardPile);
    discardPile = [top];
  }
  return deck.pop();
}

// ── Init ──
function applyPlayerNamesFromInputs() {
  playerNames = [
    '你',
    document.getElementById('ai-name-1')?.value.trim() || 'Andy',
    document.getElementById('ai-name-2')?.value.trim() || 'Edwin',
    document.getElementById('ai-name-3')?.value.trim() || 'Jason',
  ];
}

function applyChipRateFromInput() {
  const selected = Number(document.getElementById('chip-rate')?.value);
  chipRate = CHIP_RATE_OPTIONS.includes(selected) ? selected : 10;
}

function avatarIndexForPlayer(idx) {
  if (idx === PLAYER_IDX) return playerAvatarIdx;
  return idx % AVATAR_OPTIONS.length;
}

function avatarHtml(playerIdx, extraClass = '') {
  const avatarIdx = avatarIndexForPlayer(playerIdx);
  const option = AVATAR_OPTIONS[avatarIdx] || AVATAR_OPTIONS[0];
  return `
    <span class="avatar portrait avatar-${avatarIdx + 1} ${extraClass}" title="${escapeHtml(option.label)}" aria-label="${escapeHtml(option.label)}">
      <span class="portrait-hair"></span>
      <span class="portrait-face">
        <span class="portrait-eye portrait-eye-left"></span>
        <span class="portrait-eye portrait-eye-right"></span>
        <span class="portrait-nose"></span>
        <span class="portrait-mouth"></span>
      </span>
      <span class="portrait-extra"></span>
    </span>
  `;
}

function renderAvatarPicker() {
  const picker = document.getElementById('avatar-picker');
  if (!picker) return;
  picker.innerHTML = `
    <div class="avatar-picker-title">玩家人像，先選 1 款</div>
    <div class="avatar-options">
      ${AVATAR_OPTIONS.map((option, idx) => `
        <button
          type="button"
          class="avatar-choice ${idx === playerAvatarIdx ? 'selected' : ''}"
          data-avatar-idx="${idx}"
          aria-label="${escapeHtml(option.label)}"
        >
          ${avatarHtml(idx + 10, 'avatar-choice-face')}
          <span>${escapeHtml(option.label)}</span>
        </button>
      `).join('')}
    </div>
  `;
}

function chooseAvatar(idx) {
  playerAvatarIdx = Math.max(0, Math.min(AVATAR_OPTIONS.length - 1, idx));
  renderAvatarPicker();
  if (players.length) render();
}

function renameAiPlayers() {
  const nextNames = [...playerNames];
  for (let idx = 1; idx < nextNames.length; idx++) {
    const currentName = nextNames[idx] || `AI ${idx}`;
    const nextName = prompt(`輸入 ${currentName} 的新名字`, currentName);
    if (nextName === null) return;
    nextNames[idx] = nextName.trim() || currentName;
  }

  playerNames = nextNames;
  for (let idx = 1; idx < playerNames.length; idx++) {
    const input = document.getElementById(`ai-name-${idx}`);
    if (input) input.value = playerNames[idx];
    if (players[idx]) players[idx].name = playerNames[idx];
  }
  render();
  showMessage('AI 名字已更新');
}

function startNewMatch() {
  applyChipRateFromInput();
  playSfx('start');
  scoreHistory = DEFAULT_PLAYER_NAMES.map(() => []);
  matchComplete = false;
  startGame();
}

function startGame() {
  nextRoundToken();
  applyPlayerNamesFromInputs();
  resetTutorialForRound();
  deck = shuffle(buildDeck());
  discardPile = [];
  eventLog = [];
  pendingSuitChoice = null;
  matchComplete = false;
  turnLocked = false;
  pendingRoundScores = DEFAULT_PLAYER_NAMES.map(() => 0);
  gameActive  = true;
  direction   = 1;
  currentIdx  = 0;

  players = playerNames.map((name, idx) => ({
    name,
    hand: [],
    isHuman: idx === PLAYER_IDX,
    active: true,
  }));

  for (let i = 0; i < 7; i++)
    for (const p of players) p.hand.push(drawCard());

  const firstIdx = deck.findIndex(card => !FUNCTION_RANKS.includes(card.value));
  const first = firstIdx >= 0 ? deck.splice(firstIdx, 1)[0] : drawCard();
  discardPile.push(first);
  currentColor = first.color;

  // show game screen
  document.getElementById('start-screen').classList.add('hidden');
  document.getElementById('game-screen').classList.remove('hidden');
  document.getElementById('win-screen').classList.add('hidden');
  document.getElementById('color-modal').classList.add('hidden');
  hideMessage();
  setAiThinking(false);

  render();
  showMessage('遊戲開始！你先出牌');
  queueOpeningTutorialTips();
}

function resetTutorialForRound() {
  tutorialState = {
    active: roundsPlayed() === 0,
    dismissed: false,
    currentId: null,
    queue: [],
    shownIds: new Set(),
  };
  renderTutorialTip();
}

function queueOpeningTutorialTips() {
  if (!tutorialState.active) return;
  TUTORIAL_TIPS.forEach(tip => queueTutorialTip(tip.id));
}

function queueTutorialTip(id) {
  if (!tutorialState.active || tutorialState.dismissed) return;
  if (tutorialState.shownIds.has(id) || tutorialState.queue.includes(id)) return;
  tutorialState.queue.push(id);
  tutorialState.shownIds.add(id);
  renderTutorialTip();
}

function showNextTutorialTip() {
  clearTimeout(tutorialTimer);
  tutorialState.currentId = tutorialState.queue.shift() ?? null;
  renderTutorialTip();
}

function dismissTutorialForRound() {
  clearTimeout(tutorialTimer);
  tutorialState.dismissed = true;
  tutorialState.currentId = null;
  tutorialState.queue = [];
  renderTutorialTip();
}

function renderTutorialTip() {
  const el = document.getElementById('tutorial-tip');
  if (!el) return;

  if (!tutorialState.active || tutorialState.dismissed) {
    el.classList.add('hidden');
    return;
  }

  if (!tutorialState.currentId && tutorialState.queue.length) {
    tutorialState.currentId = tutorialState.queue.shift();
  }

  const tip = TUTORIAL_TIPS.find(item => item.id === tutorialState.currentId);
  if (!tip) {
    el.classList.add('hidden');
    return;
  }

  document.getElementById('tutorial-tip-title').textContent = tip.title;
  document.getElementById('tutorial-tip-body').textContent = tip.body;
  document.getElementById('tutorial-next-btn').classList.toggle('hidden', tutorialState.queue.length === 0);
  el.classList.remove('hidden');

  clearTimeout(tutorialTimer);
  if (tutorialState.queue.length > 0) {
    tutorialTimer = setTimeout(showNextTutorialTip, 6500);
  }
}

// ── Helpers ──
function nextIdx(from, skip = 0) {
  let idx = from;
  for (let i = 0; i <= skip; i++) {
    let guard = 0;
    do {
      idx = ((idx + direction) % 4 + 4) % 4;
      guard++;
    } while (players[idx] && !players[idx].active && guard < 8);
  }
  return idx;
}

function isHumanTurn() { return currentIdx === PLAYER_IDX; }
function activePlayers() { return players.filter(player => player.active); }
function isActivePlayer(idx) { return players[idx]?.active; }

function canPlay(card) {
  const top = discardPile[discardPile.length-1];
  if (card.value === '8') return true;
  return card.color === currentColor || card.value === top.value;
}

function playCard(hand, card) {
  hand.splice(hand.indexOf(card), 1);
  // Attach a small tabletop offset for older discarded cards.
  // The top card is always rendered exactly at the pile center.
  card._rot = (Math.random() * 18 - 9).toFixed(1);   // ±9 deg
  card._dx  = (Math.random() * 56 - 28).toFixed(1);  // ±28 px
  card._dy  = (Math.random() * 36 - 18).toFixed(1);  // ±18 px
  discardPile.push(card);
  playSfx('play');
}

// Returns the number of turns to advance (1 = normal, 2 = skip next, stay at same after advance)
// Actually returns: { advance, extraDraw, whoDraws }
function resolveEffect(card, byPlayerIdx) {
  const next = nextIdx(byPlayerIdx);
  if (card.value === '11') {
    direction *= -1;
    renderDirectionIndicator();
    if (players.length === 4) {
      // In 4-player, reverse truly reverses direction; next player is now the one behind
      showMessage('J：方向反轉！↺');
      showImpact('方向反轉', 'function');
      return { advance: 1, extraDraw: 0 };
    }
  }
  if (card.value === '12') {
    showMessage(`Q：${players[next].name} 暫停一回合！`);
    showImpact('暫停下家', 'function');
    return { advance: 2, extraDraw: 0 };
  }
  if (card.value === '2') {
    drawCardsForPlayer(next, 2);
    const busted = checkBust(next, '罰摸後');
    if (!gameActive) return { nextPlayer: nextIdx(next), extraDraw: 0 };
    if (busted) {
      showMessage(`2：${players[next].name} 罰摸 2 張並爆煲，跳到下一位！`);
      showImpact('罰摸爆煲', 'danger');
      return { nextPlayer: nextIdx(next), extraDraw: 0 };
    }
    showMessage(`2：${players[next].name} 罰摸 2 張，被跳過！`);
    showImpact('罰摸 +2', 'function');
    return { advance: 2, extraDraw: 0 };
  }
  if (card.value === '7') {
    for (let pIdx = 0; pIdx < players.length; pIdx++) {
      if (pIdx === byPlayerIdx || !isActivePlayer(pIdx)) continue;
      drawCardsForPlayer(pIdx, 2);
      checkBust(pIdx, '罰摸後');
      if (!gameActive) return { advance: 1, extraDraw: 0 };
    }
    showMessage(`7：其他所有人罰摸 2 張，${players[byPlayerIdx].name} 繼續出牌！`);
    showImpact('全員罰摸 +2', 'function');
    return { advance: 0, extraDraw: 0 };
  }
  return { advance: 1, extraDraw: 0 };
}

function drawCardForPlayer(playerIdx) {
  const player = players[playerIdx];
  if (!player?.active || player.hand.length >= MAX_HAND_SIZE) return null;
  const card = drawCard();
  if (!card) return null;
  player.hand.push(card);
  playSfx('draw');
  return card;
}

function drawCardsForPlayer(playerIdx, count) {
  const cards = [];
  for (let i = 0; i < count; i++) {
    const card = drawCardForPlayer(playerIdx);
    if (!card) break;
    cards.push(card);
  }
  return cards;
}

function returnHandToDeck(playerIdx) {
  const player = players[playerIdx];
  deck = shuffle([...deck, ...player.hand.map(card => ({ ...card }))]);
  player.hand = [];
}

function checkBust(playerIdx, reason = '') {
  const player = players[playerIdx];
  if (!player?.active) return false;
  if (player.hand.length < MAX_HAND_SIZE || player.hand.some(canPlay)) return false;

  pendingRoundScores[playerIdx] += BUST_SCORE;
  returnHandToDeck(playerIdx);
  player.active = false;
  if (pendingSuitChoice?.playerIdx === playerIdx) {
    pendingSuitChoice = null;
    document.getElementById('color-modal').classList.add('hidden');
  }
  showMessage(`${player.name} 爆煲退出，本局 ${chipText(BUST_SCORE)}${reason ? `（${reason}）` : ''}`, 'error');
  showImpact('爆煲 -10', 'danger');
  render();

  if (activePlayers().length === 1) {
    const winnerIdx = players.findIndex(p => p.active);
    finishRound({
      winnerIdx,
      title: `${players[winnerIdx].name} 留到最後`,
      detail: `${player.name} 爆煲退出，剩餘玩家自動勝出。`,
      scores: DEFAULT_PLAYER_NAMES.map(() => 0),
    });
  }
  return true;
}

// ── Human Actions ──
function onPlayerPlayCard(card) {
  if (!isHumanTurn() || !gameActive || turnLocked) return;
  if (!canPlay(card)) { showMessage('這張牌不能出！', 'error'); return; }

  playCard(players[PLAYER_IDX].hand, card);

  if (card.value === '8' && players[PLAYER_IDX].hand.length > 0) {
    pendingSuitChoice = { card, playerIdx: PLAYER_IDX };
    render();
    document.getElementById('color-modal').classList.remove('hidden');
    return;
  }

  currentColor = card.color;
  afterPlay(PLAYER_IDX, card);
}

function onPlayerDraw() {
  if (!isHumanTurn() || !gameActive || turnLocked) return;
  speakCantonese('摸牌');
  playSfx('draw-call');
  if (checkBust(PLAYER_IDX, '摸牌前')) {
    if (gameActive) finishTurnAfterDelay(nextIdx(PLAYER_IDX));
    return;
  }
  if (players[PLAYER_IDX].hand.length >= MAX_HAND_SIZE) {
    showMessage('手牌已滿 9 張，必須出牌', 'error');
    render();
    return;
  }
  const previousSingleCard = players[PLAYER_IDX].hand.length === 1
    ? players[PLAYER_IDX].hand[0]
    : null;
  const card = drawCardForPlayer(PLAYER_IDX);
  if (!card) {
    showMessage('摸不到牌，換下一位', 'error');
    finishTurnAfterDelay(nextIdx(PLAYER_IDX));
    return;
  }
  if (checkSelfDrawWin(PLAYER_IDX, previousSingleCard, card)) return;
  if (checkSelfDrawFourWin(PLAYER_IDX, card)) return;

  if (checkBust(PLAYER_IDX, '摸牌後')) {
    if (gameActive) finishTurnAfterDelay(nextIdx(PLAYER_IDX));
  } else {
    showMessage(`摸到「${cardLabel(card)}」，換下一位`);
    finishTurnAfterDelay(nextIdx(PLAYER_IDX));
  }
}

function onPlayerConcede() {
  if (!isHumanTurn() || !gameActive || turnLocked) return;
  const player = players[PLAYER_IDX];
  if (player.hand.length < MAX_HAND_SIZE) {
    showMessage('未到 9 張，暫時未能棄牌認輸', 'error');
    return;
  }

  const winnerIdx = chooseConcedeWinner();
  const scores = DEFAULT_PLAYER_NAMES.map(() => 0);
  scores[PLAYER_IDX] = BUST_SCORE;
  const handReveal = revealedHandHtml(PLAYER_IDX, '棄牌認輸時你的手牌');

  finishRound({
    winnerIdx,
    title: `${player.name} 棄牌認輸`,
    detail:
      `${player.name} 手上已有 ${MAX_HAND_SIZE} 張，選擇棄牌認輸避開出沖。\n\n` +
      `${players[winnerIdx].name} 以剩餘玩家中最少手牌勝出，${player.name} 本局扣 ${chipText(BUST_SCORE)}。`,
    revealHtml: `${handReveal}${revealedHandHtml(winnerIdx, '本局贏家手牌')}`,
    scores,
  });
  showImpact('棄牌認輸', 'danger');
}

function chooseConcedeWinner() {
  const candidates = players
    .map((player, idx) => ({ idx, player }))
    .filter(({ idx, player }) => idx !== PLAYER_IDX && player.active);
  if (!candidates.length) return PLAYER_IDX;
  candidates.sort((a, b) => a.player.hand.length - b.player.hand.length || a.idx - b.idx);
  return candidates[0].idx;
}

function onColorPick(color) {
  document.getElementById('color-modal').classList.add('hidden');
  currentColor = color;
  if (!pendingSuitChoice) return;
  const { card, playerIdx } = pendingSuitChoice;
  pendingSuitChoice = null;
  showMessage(`8：${players[playerIdx].name} 轉款到 ${colorName(color)}！`);
  showImpact('轉款', 'function');
  afterPlay(playerIdx, card);
}

// ── After a card is played ──
function afterPlay(playerIdx, card) {
  const isFinalCard = players[playerIdx].hand.length === 0;
  speakPlayedCard(playerIdx, card, { plain: isFinalCard });
  if (checkFourKindChongWin(playerIdx, card)) return;
  if (checkChongWin(playerIdx, card)) return;
  if (checkNaturalWin(playerIdx, card)) return;

  const { advance, nextPlayer } = resolveEffect(card, playerIdx);
  if (!gameActive) return;
  finishTurnAfterDelay(nextPlayer ?? nextIdx(playerIdx, advance - 1));
}

function finishTurnAfterDelay(nextPlayer) {
  const token = roundToken;
  turnLocked = true;
  render();
  scheduleRoundTimeout(() => {
    if (!gameActive || token !== roundToken) return;
    turnLocked = false;
    advanceTurn(nextPlayer);
  }, TURN_DELAY_MS, token);
}

function advanceTurn(toIdx) {
  if (!gameActive) return;
  if (!isActivePlayer(toIdx)) toIdx = nextIdx(toIdx);
  currentIdx = toIdx;
  if (checkBust(currentIdx, '回合開始')) {
    if (gameActive) finishTurnAfterDelay(nextIdx(currentIdx));
    return;
  }
  render();
  if (!isHumanTurn()) {
    setAiThinking(true);
    const aiIdx = currentIdx;
    const token = roundToken;
    scheduleRoundTimeout(() => doAiTurn(aiIdx, token), TURN_DELAY_MS, token);
  }
}

// ── AI Turn ──
function doAiTurn(expectedIdx = currentIdx, token = roundToken) {
  if (
    !gameActive ||
    token !== roundToken ||
    currentIdx !== expectedIdx ||
    isHumanTurn() ||
    !isActivePlayer(expectedIdx)
  ) return;
  setAiThinking(false);

  const p = players[expectedIdx];
  const playable = p.hand.filter(canPlay);
  const chosen = chooseAiCard(expectedIdx, playable);

  if (!chosen) {
    const previousSingleCard = p.hand.length === 1 ? p.hand[0] : null;
    speakCantonese('摸牌');
    const card = drawCardForPlayer(expectedIdx);
    if (!card) {
      if (checkBust(expectedIdx, '摸牌前')) {
        if (gameActive) finishTurnAfterDelay(nextIdx(expectedIdx));
        return;
      }
      showMessage(`${p.name} 摸不到牌`);
      finishTurnAfterDelay(nextIdx(expectedIdx));
      return;
    }
    if (checkSelfDrawWin(expectedIdx, previousSingleCard, card)) return;
    if (checkSelfDrawFourWin(expectedIdx, card)) return;
    if (checkBust(expectedIdx, '摸牌後')) {
      if (gameActive) finishTurnAfterDelay(nextIdx(expectedIdx));
      return;
    }
    showMessage(`${p.name} 摸了一張牌`);
    finishTurnAfterDelay(nextIdx(expectedIdx));
    return;
  }

  playCard(p.hand, chosen);

  if (chosen.value === '8') {
    if (p.hand.length === 0) {
      currentColor = chosen.color;
      showMessage(`${p.name} 出了 ${cardLabel(chosen)}`);
      afterPlay(expectedIdx, chosen);
      return;
    }
    // Pick most common suit in hand
    const cnt = {spade:0,diamond:0,heart:0,club:0};
    for (const c of p.hand) if (SUITS.includes(c.color)) cnt[c.color]++;
    const best = Object.entries(cnt).sort((a,b)=>b[1]-a[1])[0][0];
    currentColor = best;
    pendingSuitChoice = { card: chosen, playerIdx: expectedIdx };
    showMessage(`${p.name} 出了 8，轉款到 ${colorName(best)}`);
    showImpact('轉款', 'function');
    // No modal for AI: resolve immediately.
    pendingSuitChoice = null;
    afterPlay(expectedIdx, chosen);
    return;
  }

  currentColor = chosen.color;
  showMessage(`${p.name} 出了 ${cardLabel(chosen)}`);
  afterPlay(expectedIdx, chosen);
}

function chooseAiCard(aiIdx, playable) {
  if (!playable.length) return null;
  const personality = AI_PERSONALITIES[aiIdx] ?? '普通型';
  const discardCounts = publicDiscardRankCounts();
  const scored = playable.map((card, order) => {
    const isSpecial = FUNCTION_RANKS.includes(card.value) && card.value !== '8';
    const isWild = card.value === '8';
    const isNormal = !FUNCTION_RANKS.includes(card.value);
    const risk = aiCardRisk(aiIdx, card, discardCounts);
    let score = Math.random() * 0.25 - order * 0.001;

    if (personality === '保守型') {
      score += isNormal ? 18 : 0;
      score += isSpecial ? -8 : 0;
      score += isWild ? -12 : 0;
      score -= risk * 4;
    } else if (personality === '進攻型') {
      score += isNormal ? 3 : 0;
      score += isWild ? 1 : 0;
      score += aiPressureScore(aiIdx, card) * 2;
      score -= risk * 0.75;
    } else if (personality === '記牌型') {
      score += isNormal ? 7 : 0;
      score += isSpecial ? 2 : 0;
      score += isWild ? -4 : 0;
      score += (discardCounts[card.value] || 0) > 0 ? 8 : 0;
      score -= risk * 5;
    } else {
      score += isSpecial ? 4 : 0;
      score += isNormal ? 3 : 0;
      score -= risk;
    }

    return { card, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored[0]?.card || null;
}

function publicDiscardRankCounts() {
  return discardPile.reduce((counts, card) => {
    counts[card.value] = (counts[card.value] || 0) + 1;
    return counts;
  }, {});
}

function aiOpponentHandCounts(aiIdx) {
  return players
    .map((player, idx) => ({ idx, count: player.hand.length, active: player.active }))
    .filter(({ idx, active }) => idx !== aiIdx && active);
}

function aiCardRisk(aiIdx, card, discardCounts = publicDiscardRankCounts()) {
  const discardedSameRank = discardCounts[card.value] || 0;
  const opponents = aiOpponentHandCounts(aiIdx);
  const rank = rankValue(card);
  let risk = 0;

  // Public-only heuristic: no same-rank card in discard means a hidden 3-of-kind is still possible.
  if (discardedSameRank === 0) risk += 5;
  else if (discardedSameRank === 1) risk += 1;

  for (const opponent of opponents) {
    if (opponent.count === 1) risk += 4;
    if (opponent.count > 1 && opponent.count <= 3 && rank >= opponent.count) risk += 1;
  }

  if (card.value === '8') risk += 2;
  return risk;
}

function aiPressureScore(aiIdx, card) {
  const next = nextIdx(aiIdx);
  const nextCount = players[next]?.hand.length || 0;
  const opponentCounts = aiOpponentHandCounts(aiIdx).map(({ count }) => count);
  const maxOpponentCount = opponentCounts.length ? Math.max(...opponentCounts) : 0;
  const nearBustPressure = Math.max(nextCount, maxOpponentCount) >= MAX_HAND_SIZE - 2 ? 4 : 0;

  if (card.value === '2') return 8 + nextCount + nearBustPressure;
  if (card.value === '7') return 7 + maxOpponentCount + nearBustPressure;
  if (card.value === '12') return 6 + nextCount;
  if (card.value === '11') return 2;
  return 0;
}

// ── Win Check ──
function rankValue(card) {
  return Number(card.value);
}

function handValueTotal(hand) {
  return hand.reduce((sum, card) => sum + rankValue(card), 0);
}

function findChongWinner(discarderIdx, playedCard) {
  const playedValue = rankValue(playedCard);
  const others = players
    .map((player, idx) => ({ player, idx }))
    .filter(({ player, idx }) => idx !== discarderIdx && player.active);

  const sameRankWinner = others.find(({ player }) =>
    player.hand.length === 1 && rankValue(player.hand[0]) === playedValue
  );
  if (sameRankWinner) {
    return {
      winnerIdx: sameRankWinner.idx,
      reason: `手上只剩 ${cardLabelInline(sameRankWinner.player.hand[0])}，撞中同點數`,
    };
  }

  const totalWinner = others.find(({ player }) => handValueTotal(player.hand) === playedValue);
  if (totalWinner) {
    return {
      winnerIdx: totalWinner.idx,
      reason: `手牌總和 ${playedValue}，撞中 ${cardLabelInline(playedCard)}`,
    };
  }

  return null;
}

function calculateChongPenalty(discarderIdx, winnerIdx) {
  return players.reduce((total, player, idx) => {
    if (idx === winnerIdx) return total;
    const multiplier = idx === discarderIdx ? 2 : 1;
    return total + player.hand.length * multiplier;
  }, 0);
}

function rankCount(hand, value) {
  return hand.filter(card => card.value === value).length;
}

function findFourKindChongWinner(discarderIdx, playedCard) {
  return players
    .map((player, idx) => ({ player, idx }))
    .filter(({ player, idx }) => idx !== discarderIdx && player.active)
    .find(({ player }) =>
      player.hand.length <= FOUR_KIND_MAX_HAND_SIZE && rankCount(player.hand, playedCard.value) === 3
    ) ?? null;
}

function calculateFourKindChongPenalty(discarderIdx, winnerIdx) {
  return players.reduce((total, player, idx) => {
    if (idx === winnerIdx) return total;
    const multiplier = idx === discarderIdx ? 4 : 1;
    return total + player.hand.length * multiplier;
  }, 0);
}

function roundScoresForFourKindChong(discarderIdx, winnerIdx) {
  return players.map((player, idx) => {
    if (idx === winnerIdx) return 0;
    if (idx === discarderIdx) return -calculateFourKindChongPenalty(discarderIdx, winnerIdx);
    return 0;
  });
}

function roundScoresForSelfDrawFour(winnerIdx) {
  return players.map((player, idx) => idx === winnerIdx ? 0 : -(player.hand.length * 4));
}

function recordRound(scores, winnerIdx) {
  scoreHistory = scoreHistory.map((history, idx) => {
    const next = [...history, {
      score: scores[idx],
      winner: idx === winnerIdx,
    }];
    return next.slice(-5);
  });
}

function totalScore(idx) {
  return scoreHistory[idx].reduce((sum, result) => sum + result.score, 0);
}

function roundsPlayed() {
  return Math.max(...scoreHistory.map(history => history.length));
}

function currentRoundNumber() {
  return Math.min(roundsPlayed() + 1, MATCH_ROUNDS);
}

function matchStandings() {
  return players
    .map((player, idx) => ({
      idx,
      name: player.name,
      total: totalScore(idx),
    }))
    .sort((a, b) => b.total - a.total);
}

function matchSummaryHtml() {
  const standings = matchStandings();
  const topScore = standings[0]?.total ?? 0;
  const winners = standings.filter(entry => entry.total === topScore);
  const winnerText = winners.map(entry => entry.name).join('、');
  const rows = standings
    .map((entry, order) => `
      <div class="match-row ${order === 0 ? 'match-leader' : ''}">
        <span>${order + 1}. ${escapeHtml(entry.name)}</span>
        <strong>${chipText(entry.total)}</strong>
      </div>
    `)
    .join('');

  return `
    <div class="match-summary">
      <div class="match-title">5局 Match 完結：${escapeHtml(winnerText)} 勝出</div>
      <div class="match-standings">${rows}</div>
    </div>
  `;
}

function roundScoresForChong(discarderIdx, winnerIdx) {
  return players.map((player, idx) => {
    if (idx === winnerIdx) return 0;
    if (idx === discarderIdx) return -calculateChongPenalty(discarderIdx, winnerIdx);
    return 0;
  });
}

function roundScoresForNaturalWin(winnerIdx) {
  return players.map((player, idx) => idx === winnerIdx ? 0 : -player.hand.length);
}

function roundScoresForSelfDraw(winnerIdx) {
  return players.map((player, idx) => idx === winnerIdx ? 0 : -(player.hand.length * 2));
}

function scoreText(score) {
  if (score > 0) return `+${score}`;
  return score === 0 ? '0' : String(score);
}

function chipText(score) {
  const chips = score * chipRate;
  if (chips > 0) return `+${chips}籌`;
  return chips === 0 ? '0籌' : `${chips}籌`;
}

function chipRateText() {
  return `1分 = ${chipRate}籌`;
}

function roundResultText(result) {
  return result.winner ? `贏家 ${chipText(result.score)}` : chipText(result.score);
}

function roundLabel(roundIdx) {
  return roundIdx === 0 ? '最新' : `前${roundIdx}`;
}

function recentFiveResults(idx) {
  const padded = [...scoreHistory[idx]];
  while (padded.length < 5) padded.unshift(null);
  return padded.slice(-5).reverse();
}

function finalRoundScores(scores, winnerIdx) {
  const finalScores = scores.map((score, idx) => score + pendingRoundScores[idx]);
  const winnerBonus = finalScores.reduce((total, score, idx) => {
    if (idx === winnerIdx || score >= 0) return total;
    return total + Math.abs(score);
  }, 0);
  finalScores[winnerIdx] = winnerBonus;
  return finalScores;
}

function finishRound({ winnerIdx, title, detail, scores, revealHtml = '' }) {
  gameActive = false;
  turnLocked = false;
  clearRoundTimeouts();
  setAiThinking(false);
  const finalScores = finalRoundScores(scores, winnerIdx);
  recordRound(finalScores, winnerIdx);
  matchComplete = roundsPlayed() >= MATCH_ROUNDS;
  render();

  const winner = players[winnerIdx];
  const matchSummary = matchComplete ? matchSummaryHtml() : '';
  const scoreTable = roundScoreTableHtml(finalScores, winnerIdx);
  const winnerRevealHtml = revealHtml || revealedHandHtml(winnerIdx, '贏家手牌');

  document.getElementById('win-message').textContent =
    matchComplete ? 'Match 完結！' : (winnerIdx === PLAYER_IDX ? '🎉 你贏了！' : `${winner.name} 贏了！`);
  document.getElementById('win-details').innerHTML = `
    <div class="win-title">${escapeHtml(title)}</div>
    <div class="win-detail">${escapeHtml(detail)}</div>
    ${winnerRevealHtml}
    ${scoreTable}
    ${matchSummary}
  `;
  document.getElementById('restart-btn').textContent = matchComplete ? '再開新 Match' : `下一局（${roundsPlayed() + 1}/${MATCH_ROUNDS}）`;
  document.getElementById('win-screen').classList.remove('hidden');
  if (matchComplete) showImpact('MATCH WINNER', 'match');
  announceWinner(winner.name);
  showMessage(matchComplete ? `Match 完結：${matchStandings()[0].name} 勝出！` : `${winner.name} 贏！`);
}

function roundScoreTableHtml(finalScores, winnerIdx) {
  const rows = players
    .map((player, idx) => {
      const recent = scoreHistory[idx].map(roundResultText).join(' / ') || '--';
      const role = idx === winnerIdx ? '贏家' : (finalScores[idx] < 0 ? '輸家' : '本局 0');
      return `
        <tr class="${idx === winnerIdx ? 'score-row-winner' : ''}">
          <td>${escapeHtml(player.name)}</td>
          <td>${role}</td>
          <td>${escapeHtml(scoreReasonText(finalScores[idx], idx === winnerIdx))}</td>
          <td>${chipText(finalScores[idx])}</td>
          <td>${chipText(totalScore(idx))}</td>
          <td>${escapeHtml(recent)}</td>
        </tr>
      `;
    })
    .join('');

  return `
    <div class="win-score-table-wrap">
      <div class="score-table-title">本局籌碼表 <span>${chipRateText()}</span></div>
      <table class="win-score-table">
        <thead>
          <tr>
            <th>玩家</th>
            <th>角色</th>
            <th>原因</th>
            <th>本局籌碼</th>
            <th>總籌碼</th>
            <th>近5局</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}

function scoreReasonText(score, isWinner) {
  if (isWinner) return '收取所有輸家損失籌碼';
  if (score < 0) return '按本局勝利條件扣籌碼';
  return '非主要出沖/懲罰者';
}

function announceWinner(roundWinnerName) {
  setTimeout(() => speakCantonese(`${roundWinnerName} 贏了`), 1000);
  if (matchComplete) {
    const matchWinner = matchStandings()[0]?.name;
    if (matchWinner) {
      setTimeout(() => speakCantonese(`Match 完結，${matchWinner} 總勝利`), 2300);
    }
  }
}

function revealedHandHtml(playerIdx, title = '贏家手牌') {
  const player = players[playerIdx];
  if (!player) return '';
  const cards = player.hand.length
    ? player.hand
      .map(card => `<div class="reveal-card ${card.color}">${escapeHtml(cardLabel(card))}</div>`)
      .join('')
    : '<div class="reveal-empty">已出完手牌</div>';
  return `
    <div class="revealed-hand">
      <div class="revealed-title">${escapeHtml(title)}：${escapeHtml(player.name)}</div>
      <div class="revealed-cards">${cards}</div>
    </div>
  `;
}

function checkChongWin(discarderIdx, playedCard) {
  const result = findChongWinner(discarderIdx, playedCard);
  if (!result) return false;

  const winner = players[result.winnerIdx];
  const discarder = players[discarderIdx];
  const penalty = calculateChongPenalty(discarderIdx, result.winnerIdx);
  const scores = roundScoresForChong(discarderIdx, result.winnerIdx);

  finishRound({
    winnerIdx: result.winnerIdx,
    title: `${discarder.name} 出沖：${cardLabelInline(playedCard)}`,
    detail:
      `${result.reason}\n\n` +
      `${discarder.name} 承擔出沖代價：${chipText(-penalty)}。下方已亮出贏家手牌和本局籌碼表。`,
    revealHtml: revealedHandHtml(result.winnerIdx, '出沖成立時贏家手牌'),
    scores,
  });
  showImpact('出沖反殺', 'chong');
  showMessage(`${discarder.name} 出沖，${winner.name} 贏！`);
  return true;
}

function checkFourKindChongWin(discarderIdx, playedCard) {
  const result = findFourKindChongWinner(discarderIdx, playedCard);
  if (!result) return false;

  const discarder = players[discarderIdx];
  const winner = players[result.idx];
  const penalty = calculateFourKindChongPenalty(discarderIdx, result.idx);
  const scores = roundScoresForFourKindChong(discarderIdx, result.idx);

  finishRound({
    winnerIdx: result.idx,
    title: `${discarder.name} 4條出沖：${cardLabelInline(playedCard)}`,
    detail:
      `${winner.name} 手上 ${FOUR_KIND_MAX_HAND_SIZE} 張或以下，已有 3 張 ${rankLabel(playedCard.value)}，撞中第 4 張。\n\n` +
      `${discarder.name} 承擔4條出沖代價：${chipText(-penalty)}。下方已亮出贏家手牌和本局籌碼表。`,
    revealHtml: revealedHandHtml(result.idx, '4條成立時贏家手牌'),
    scores,
  });
  showImpact('4條反殺 x4', 'fourkind');
  showMessage(`${discarder.name} 4條出沖，${winner.name} 贏！`);
  return true;
}

function checkNaturalWin(playerIdx, playedCard) {
  if (players[playerIdx].hand.length !== 0) return false;

  const scores = roundScoresForNaturalWin(playerIdx);
  const detail = players
    .map((player, idx) =>
      idx === playerIdx
        ? `${player.name}：順勢出完，不扣籌碼`
        : `${player.name}：剩 ${player.hand.length} 張 = ${chipText(scores[idx])}`
    )
    .join('\n');

  finishRound({
    winnerIdx: playerIdx,
    title: `${players[playerIdx].name} 順勢出完：${cardLabelInline(playedCard)}`,
    detail,
    scores,
  });
  showImpact('順勢出完', 'win');
  return true;
}

function checkSelfDrawWin(playerIdx, previousSingleCard, drawnCard) {
  if (!previousSingleCard || rankValue(previousSingleCard) !== rankValue(drawnCard)) return false;

  const scores = roundScoresForSelfDraw(playerIdx);
  const detail = players
    .map((player, idx) =>
      idx === playerIdx
        ? `${player.name}：${cardLabelInline(previousSingleCard)} + ${cardLabelInline(drawnCard)} 自摸，不扣籌碼`
        : `${player.name}：剩 ${player.hand.length} 張 x2 = ${chipText(scores[idx])}`
    )
    .join('\n');

  finishRound({
    winnerIdx: playerIdx,
    title: `${players[playerIdx].name} 自摸勝利`,
    detail,
    scores,
  });
  showImpact('自摸勝利', 'win');
  return true;
}

function checkSelfDrawFourWin(playerIdx, drawnCard) {
  const player = players[playerIdx];
  if (!player.active || player.hand.length > FOUR_KIND_MAX_HAND_SIZE || rankCount(player.hand, drawnCard.value) < 4) return false;

  const scores = roundScoresForSelfDrawFour(playerIdx);
  const detail = players
    .map((p, idx) =>
      idx === playerIdx
        ? `${p.name}：自摸4條贏家，不扣籌碼，收取其他玩家損失總和`
        : `${p.name}：剩 ${p.hand.length} 張 x4 = ${chipText(scores[idx])}`
    )
    .join('\n');

  finishRound({
    winnerIdx: playerIdx,
    title: `${player.name} 自摸4條：${rankLabel(drawnCard.value)}`,
    detail:
      `${player.name} 手上 ${FOUR_KIND_MAX_HAND_SIZE} 張或以下，摸到第 4 張 ${rankLabel(drawnCard.value)}。\n\n` +
      detail,
    scores,
  });
  showImpact('自摸4條 x4', 'fourkind');
  return true;
}

// ── Render ──
function render() {
  renderPlayerHand();
  renderAiHands();
  renderDiscardPile();
  renderColorDisplay();
  renderScoreBoard();
  renderEventLog();
  renderRiskHint();

  document.getElementById('player-count').textContent = `(${players[PLAYER_IDX].hand.length} 張)`;
  document.getElementById('deck-num').textContent = deck.length;
  document.getElementById('match-progress').textContent = `Match ${currentRoundNumber()}/${MATCH_ROUNDS}`;
  document.getElementById('draw-pile-count').textContent = `${deck.length} 張`;
  document.getElementById('draw-btn').disabled =
    !gameActive || !isHumanTurn() || turnLocked || players[PLAYER_IDX].hand.length >= MAX_HAND_SIZE;
  document.getElementById('concede-btn').disabled =
    !gameActive || !isHumanTurn() || turnLocked || players[PLAYER_IDX].hand.length < MAX_HAND_SIZE;
  document.getElementById('player-area').classList.toggle('your-turn', gameActive && isHumanTurn() && !turnLocked);
  document.getElementById('turn-indicator').textContent =
    isHumanTurn() ? '你的回合 ⬇' : `${players[currentIdx].name} 的回合`;

  // Highlight active AI
  for (let i = 0; i < 3; i++) {
    const el = document.getElementById(`ai-${i}`);
    const pIdx = i + 1;
    el.classList.toggle('active-turn', currentIdx === pIdx);
  }

  document.getElementById('player-label').innerHTML =
    `${avatarHtml(PLAYER_IDX, 'player-label-avatar')} <span>你的手牌 <span id="player-count">(${players[PLAYER_IDX].hand.length} 張)</span></span>`;
}

function renderScoreBoard() {
  const el = document.getElementById('score-board');
  if (!el) return;
  el.innerHTML = '';

  playerNames.forEach((name, idx) => {
    const card = document.createElement('div');
    card.className = 'score-card';

    const nameEl = document.createElement('div');
    nameEl.className = 'score-name';
    nameEl.innerHTML = `${avatarHtml(idx, 'score-avatar')}<span>${escapeHtml(name)}</span>`;

    const historyEl = document.createElement('div');
    historyEl.className = 'score-history';
    historyEl.innerHTML = recentFiveResults(idx)
      .map((result, roundIdx) => {
        const text = result ? roundResultText(result) : '--';
        const className = result?.winner ? 'score-win' : (!result ? 'score-empty' : '');
        return `<div class="score-round"><span>${roundLabel(roundIdx)}</span><strong class="${className}">${text}</strong></div>`;
      })
      .join('');

    const totalEl = document.createElement('div');
    totalEl.className = 'score-total';
    const pending = pendingRoundScores[idx] ? `｜本局 ${chipText(pendingRoundScores[idx])}` : '';
    totalEl.textContent = `籌碼：${chipText(totalScore(idx))}${pending}`;

    card.appendChild(nameEl);
    card.appendChild(historyEl);
    card.appendChild(totalEl);
    el.appendChild(card);
  });
}

function renderRiskHint() {
  const el = document.getElementById('risk-hint');
  if (!el) return;
  if (!gameActive || !isHumanTurn() || turnLocked) {
    el.classList.add('hidden');
    el.textContent = '';
    return;
  }

  const hints = publicRiskHints();
  if (!hints.length) {
    el.classList.add('hidden');
    el.textContent = '';
    return;
  }

  el.textContent = hints.join('　|　');
  el.classList.remove('hidden');
}

function publicRiskHints() {
  const hints = [];
  const activeOpponents = players
    .map((player, idx) => ({ player, idx }))
    .filter(({ player, idx }) => idx !== PLAYER_IDX && player.active);

  if (activeOpponents.some(({ player }) => player.hand.length === 1)) {
    hints.push('同點出沖風險：有人只剩 1 張');
  }

  if (activeOpponents.some(({ player }) => player.hand.length <= 3)) {
    hints.push('總和出沖風險：有人手牌很少');
  }

  if (activeOpponents.some(({ player }) => player.hand.length <= FOUR_KIND_MAX_HAND_SIZE)) {
    const discardCounts = publicDiscardRankCounts();
    const scarceRanks = RANKS.filter(rank => (discardCounts[rank] ?? 0) <= 1);
    if (scarceRanks.length >= 4) hints.push('4條風險：仍有多個點數未公開');
  }

  if (activeOpponents.some(({ player }) => player.hand.length >= MAX_HAND_SIZE - 2)) {
    hints.push('爆煲機會：有人接近 9 張');
  }

  if (players[PLAYER_IDX].hand.length >= MAX_HAND_SIZE - 1) {
    hints.push('自己爆煲危險：留意逃生牌');
  }

  return hints.slice(0, 3);
}

function renderPlayerHand() {
  const el = document.getElementById('player-hand');
  el.innerHTML = '';
  for (const card of players[PLAYER_IDX].hand) {
    const div = createCardEl(card);
    if (gameActive && isHumanTurn() && !turnLocked) {
      div.classList.add('hand-card');
      div.addEventListener('click', () => onPlayerPlayCard(card));
    }
    el.appendChild(div);
  }
}

function renderEventLog() {
  const el = document.getElementById('event-log');
  if (!el) return;
  el.innerHTML = eventLog
    .slice(-5)
    .map(item => `<div>${escapeHtml(item)}</div>`)
    .join('');
}

function renderAiHands() {
  for (let i = 0; i < 3; i++) {
    const p = players[i + 1];
    const aiEl = document.getElementById(`ai-${i}`);
    const handEl = aiEl.querySelector('.ai-hand');
    const countEl = aiEl.querySelector('.ai-card-count');
    const personality = AI_PERSONALITIES[i + 1] ? `｜${AI_PERSONALITIES[i + 1]}` : '';
    const displayName = p.active ? `${p.name}${personality}` : `${p.name}（爆煲）`;
    aiEl.querySelector('.ai-name').innerHTML = `${avatarHtml(i + 1, 'ai-avatar')}<span>${escapeHtml(displayName)}</span>`;
    aiEl.classList.toggle('inactive', !p.active);
    handEl.innerHTML = '';
    countEl.textContent = p.hand.length + ' 張';
    for (let j = 0; j < p.hand.length; j++) {
      const div = document.createElement('div');
      div.className = 'card card-back ai-card';
      div.textContent = 'U';
      handEl.appendChild(div);
    }
  }
}

function renderDiscardPile() {
  const el = document.getElementById('discard-pile');
  el.innerHTML = '';
  if (!discardPile.length) return;

  // Show up to last 10 cards, stacked
  const visible = discardPile.slice(-10);
  visible.forEach((card, i) => {
    const isTop = i === visible.length - 1;
    const div = createCardEl(card);
    div.classList.add('stacked-card');
    if (isTop) div.classList.add('top-card');

    // Top card always centered; older cards use their random offset
    const rot = isTop ? 0 : (card._rot ?? 0);
    const dx  = isTop ? 0 : (card._dx  ?? 0);
    const dy  = isTop ? 0 : (card._dy  ?? 0);
    div.style.transform = `translate(-50%, -50%) translate(${dx}px, ${dy}px) rotate(${rot}deg)`;
    div.style.zIndex = i;

    if (isTop && card.value === '8') {
      div.style.outline = `4px solid ${cssColor(currentColor)}`;
      div.style.outlineOffset = '2px';
    }
    el.appendChild(div);
  });
}

function renderColorDisplay() {
  const el = document.getElementById('current-color-display');
  el.className = currentColor;
  el.style.background = cssColor(currentColor);
  el.textContent = SUIT_SYMBOL[currentColor] ?? '';
}

function renderDirectionIndicator() {
  const el = document.getElementById('direction-indicator');
  el.classList.toggle('reversed', direction === -1);
}

function createCardEl(card) {
  const div = document.createElement('div');
  div.className = `card ${card.color}`;
  const label = cardLabel(card);

  const tl = document.createElement('span');
  tl.className = 'corner tl';
  tl.textContent = label;

  const center = document.createElement('span');
  center.className = 'center-val';
  center.textContent = label;

  const br = document.createElement('span');
  br.className = 'corner br';
  br.textContent = label;

  div.appendChild(tl);
  div.appendChild(center);
  div.appendChild(br);
  return div;
}

// ── UI Helpers ──
function setAiThinking(on) {
  document.getElementById('ai-thinking').classList.toggle('hidden', !on);
}

let msgTimer;
function showMessage(msg, type='') {
  const token = roundToken;
  const el = document.getElementById('message-bar');
  el.textContent = msg;
  el.className = type === 'error' ? 'error' : '';
  el.classList.remove('hidden');
  clearTimeout(msgTimer);
  msgTimer = setTimeout(() => {
    if (token === roundToken) hideMessage();
  }, 3000);
  logEvent(msg);
}
function hideMessage() {
  document.getElementById('message-bar').classList.add('hidden');
}

function logEvent(msg) {
  if (!msg) return;
  eventLog.push(msg.replace(/\s+/g, ' ').trim());
  eventLog = eventLog.slice(-8);
  renderEventLog();
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
    .replace(/\n/g, '<br>');
}

function rankLabel(value) {
  return LABEL[value] ?? value;
}

function cardLabel(card) {
  return `${rankLabel(card.value)}\n${SUIT_SYMBOL[card.color] ?? ''}`;
}

function cardLabelInline(card) {
  return `${rankLabel(card.value)}${SUIT_SYMBOL[card.color] ?? ''}`;
}

function spokenRank(value) {
  return {
    '1':'A',
    '11':'Jack',
    '12':'Queen',
    '13':'King',
  }[value] ?? value;
}

function spokenSuit(suit) {
  return {
    spade:'黑桃',
    diamond:'階磚',
    heart:'紅心',
    club:'梅花',
  }[suit] ?? suit;
}

function playedCardSpeech(playerIdx, card, options = {}) {
  const rank = spokenRank(card.value);
  const suit = spokenSuit(card.color);
  const base = `${suit} ${rank}`;
  if (options.plain) return base;
  const effect = functionSpeech(card);
  return effect ? `${base}，${effect}` : base;
}

function functionSpeech(card) {
  return {
    '2': '罰下家兩張',
    '7': '罰全部人兩張',
    '8': `轉款到 ${spokenSuit(currentColor)}`,
    '11': '反轉方向',
    '12': '暫停下家',
  }[card.value] ?? '';
}

function speakCantonese(text) {
  if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) return;
  const utterance = new SpeechSynthesisUtterance(text);
  const voices = window.speechSynthesis.getVoices();
  utterance.lang = 'zh-HK';
  utterance.rate = 0.9;
  utterance.pitch = 1;
  const hkVoice = voices.find(v => /zh[-_]HK|yue/i.test(v.lang) || /Hong Kong|Cantonese|粵/i.test(v.name));
  if (hkVoice) utterance.voice = hkVoice;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

function speakPlayedCard(playerIdx, card, options = {}) {
  speakCantonese(playedCardSpeech(playerIdx, card, options));
}

function ensureAudioContext() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!audioCtx) audioCtx = new AudioContextClass();
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

function playTone(ctx, start, duration, frequency, type, gainValue) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(gainValue, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

function playSfx(kind) {
  const ctx = ensureAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  if (kind === 'draw' || kind === 'draw-call') {
    playTone(ctx, now, 0.08, 180, 'triangle', 0.035);
    playTone(ctx, now + 0.04, 0.07, 250, 'sine', 0.025);
    return;
  }

  if (kind === 'play') {
    playTone(ctx, now, 0.055, 520, 'square', 0.025);
    playTone(ctx, now + 0.035, 0.06, 760, 'triangle', 0.018);
    return;
  }

  if (kind === 'danger') {
    playTone(ctx, now, 0.14, 120, 'sawtooth', 0.055);
    playTone(ctx, now + 0.09, 0.16, 86, 'square', 0.045);
    return;
  }

  if (kind === 'fourkind' || kind === 'chong') {
    playTone(ctx, now, 0.09, 220, 'sawtooth', 0.05);
    playTone(ctx, now + 0.08, 0.11, 440, 'square', 0.045);
    playTone(ctx, now + 0.18, 0.18, 880, 'triangle', 0.04);
    return;
  }

  if (kind === 'win' || kind === 'match' || kind === 'start') {
    [330, 495, 660, 990].forEach((freq, idx) => {
      playTone(ctx, now + idx * 0.08, 0.13, freq, 'triangle', 0.035);
    });
    return;
  }

  playTone(ctx, now, 0.08, 360, 'sine', 0.025);
}

function triggerScreenShake(strong = false) {
  document.body.classList.remove('screen-shake', 'screen-shake-strong');
  void document.body.offsetWidth;
  document.body.classList.add(strong ? 'screen-shake-strong' : 'screen-shake');
  setTimeout(() => {
    document.body.classList.remove('screen-shake', 'screen-shake-strong');
  }, strong ? 620 : 420);
}

let impactTimer;
function showImpact(text, type = 'function') {
  if (!text) return;
  let el = document.getElementById('impact-banner');
  if (!el) {
    el = document.createElement('div');
    el.id = 'impact-banner';
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }

  el.textContent = text;
  el.className = `impact-${type}`;
  el.classList.remove('hidden');
  playSfx(type);
  if (['danger', 'chong', 'fourkind', 'match'].includes(type)) {
    triggerScreenShake(type === 'fourkind' || type === 'match');
  }
  clearTimeout(impactTimer);
  impactTimer = setTimeout(() => el.classList.add('hidden'), 1400);
}

function colorName(c) {
  return {
    spade:'Spade ♠',
    diamond:'Diamond ♦',
    heart:'Heart ♥',
    club:'Club ♣',
  }[c]??c;
}
function cssColor(c) {
  return {
    spade:'#f8f9fa',
    diamond:'#fff6f6',
    heart:'#fff6f6',
    club:'#f8f9fa',
  }[c]??'#fff';
}

// ── Event Listeners ──
document.getElementById('start-btn').addEventListener('click', startNewMatch);
document.getElementById('rename-toggle-btn').addEventListener('click', () => {
  document.getElementById('name-editor').classList.toggle('hidden');
});
document.getElementById('game-rename-btn').addEventListener('click', renameAiPlayers);
document.getElementById('restart-btn').addEventListener('click', () => {
  if (matchComplete) startNewMatch();
  else startGame();
});
document.getElementById('back-btn').addEventListener('click', () => {
  document.getElementById('win-screen').classList.add('hidden');
  document.getElementById('game-screen').classList.add('hidden');
  document.getElementById('start-screen').classList.remove('hidden');
});
document.getElementById('menu-restart-btn').addEventListener('click', () => {
  if (confirm('確定要重新開始整個 Match 嗎？')) startNewMatch();
});
document.getElementById('draw-btn').addEventListener('click', onPlayerDraw);
document.getElementById('draw-pile').addEventListener('click', onPlayerDraw);
document.getElementById('concede-btn').addEventListener('click', onPlayerConcede);
document.getElementById('avatar-picker').addEventListener('click', (event) => {
  const button = event.target.closest('[data-avatar-idx]');
  if (!button) return;
  chooseAvatar(Number(button.dataset.avatarIdx));
});
document.getElementById('rules-btn').addEventListener('click', openRules);
document.getElementById('game-rules-btn').addEventListener('click', openRules);
document.getElementById('rules-close-btn').addEventListener('click', closeRules);
document.getElementById('tutorial-next-btn').addEventListener('click', showNextTutorialTip);
document.getElementById('tutorial-close-btn').addEventListener('click', dismissTutorialForRound);
document.getElementById('rules-modal').addEventListener('click', (event) => {
  if (event.target.id === 'rules-modal') closeRules();
});
document.querySelectorAll('.color-btn').forEach(btn => {
  btn.addEventListener('click', () => onColorPick(btn.dataset.color));
});

renderAvatarPicker();

function openRules() {
  document.getElementById('rules-modal').classList.remove('hidden');
}

function closeRules() {
  document.getElementById('rules-modal').classList.add('hidden');
}
