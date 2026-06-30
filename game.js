'use strict';

(() => {
  const COLS = 10;
  const ROWS = 20;
  const BLOCK = 30;
  const PREVIEW_BLOCK = 24;
  const LOCK_DELAY = 420;
  const HIGH_SCORE_KEY = 'modern-tetris-high-score-v1';

  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const nextCanvas = document.getElementById('nextCanvas');
  const nextCtx = nextCanvas.getContext('2d');
  const holdCanvas = document.getElementById('holdCanvas');
  const holdCtx = holdCanvas.getContext('2d');

  const scoreEl = document.getElementById('score');
  const highScoreEl = document.getElementById('highScore');
  const linesEl = document.getElementById('lines');
  const levelEl = document.getElementById('level');
  const overlay = document.getElementById('overlay');
  const overlayKicker = document.getElementById('overlayKicker');
  const overlayTitle = document.getElementById('overlayTitle');
  const overlayText = document.getElementById('overlayText');
  const resumeBtn = document.getElementById('resumeBtn');
  const restartBtn = document.getElementById('restartBtn');
  const restartTop = document.getElementById('restartTop');

  const COLORS = {
    I: '#22d3ee',
    O: '#facc15',
    T: '#c084fc',
    S: '#4ade80',
    Z: '#fb7185',
    J: '#60a5fa',
    L: '#fb923c'
  };

  const SHAPES = {
    I: [
      [0, 0, 0, 0],
      [1, 1, 1, 1],
      [0, 0, 0, 0],
      [0, 0, 0, 0]
    ],
    O: [
      [1, 1],
      [1, 1]
    ],
    T: [
      [0, 1, 0],
      [1, 1, 1],
      [0, 0, 0]
    ],
    S: [
      [0, 1, 1],
      [1, 1, 0],
      [0, 0, 0]
    ],
    Z: [
      [1, 1, 0],
      [0, 1, 1],
      [0, 0, 0]
    ],
    J: [
      [1, 0, 0],
      [1, 1, 1],
      [0, 0, 0]
    ],
    L: [
      [0, 0, 1],
      [1, 1, 1],
      [0, 0, 0]
    ]
  };

  const JLSTZ_KICKS = {
    '0>1': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    '1>0': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
    '1>2': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
    '2>1': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    '2>3': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
    '3>2': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    '3>0': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    '0>3': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]]
  };

  const I_KICKS = {
    '0>1': [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
    '1>0': [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
    '1>2': [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
    '2>1': [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
    '2>3': [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
    '3>2': [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
    '3>0': [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
    '0>3': [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]]
  };

  const POINTS = [0, 100, 300, 500, 800];
  const state = {
    board: createBoard(),
    bag: [],
    queue: [],
    active: null,
    held: null,
    canHold: true,
    score: 0,
    highScore: Number(localStorage.getItem(HIGH_SCORE_KEY)) || 0,
    lines: 0,
    level: 1,
    dropCounter: 0,
    lastTime: 0,
    lockCounter: 0,
    isPaused: false,
    isGameOver: false,
    clearingRows: [],
    clearAnimationUntil: 0
  };

  const keys = new Set();
  let rafId = 0;
  let softDropRepeater = null;

  function createBoard() {
    return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  }

  function cloneMatrix(matrix) {
    return matrix.map(row => row.slice());
  }

  function rotateMatrix(matrix, direction) {
    const size = matrix.length;
    const rotated = Array.from({ length: size }, () => Array(size).fill(0));

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (direction > 0) {
          rotated[x][size - 1 - y] = matrix[y][x];
        } else {
          rotated[size - 1 - x][y] = matrix[y][x];
        }
      }
    }

    return rotated;
  }

  function createPiece(type) {
    const matrix = cloneMatrix(SHAPES[type]);
    return {
      type,
      matrix,
      x: Math.floor((COLS - matrix[0].length) / 2),
      y: type === 'I' ? -1 : 0,
      rotation: 0
    };
  }

  function refillBag() {
    const pieces = Object.keys(SHAPES);
    for (let i = pieces.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pieces[i], pieces[j]] = [pieces[j], pieces[i]];
    }
    state.bag.push(...pieces);
  }

  function pullFromBag() {
    if (state.bag.length === 0) refillBag();
    return state.bag.shift();
  }

  function fillQueue() {
    while (state.queue.length < 5) {
      state.queue.push(pullFromBag());
    }
  }

  function spawnPiece(type = null) {
    fillQueue();
    const nextType = type || state.queue.shift();
    fillQueue();
    state.active = createPiece(nextType);
    state.canHold = true;
    state.lockCounter = 0;

    if (collides(state.active)) {
      endGame();
    }
  }

  function forEachCell(piece, callback) {
    piece.matrix.forEach((row, y) => {
      row.forEach((value, x) => {
        if (value) callback(piece.x + x, piece.y + y, x, y);
      });
    });
  }

  function collides(piece, offsetX = 0, offsetY = 0, matrix = piece.matrix) {
    for (let y = 0; y < matrix.length; y++) {
      for (let x = 0; x < matrix[y].length; x++) {
        if (!matrix[y][x]) continue;
        const boardX = piece.x + x + offsetX;
        const boardY = piece.y + y + offsetY;

        if (boardX < 0 || boardX >= COLS || boardY >= ROWS) return true;
        if (boardY >= 0 && state.board[boardY][boardX]) return true;
      }
    }
    return false;
  }

  function mergePiece() {
    forEachCell(state.active, (x, y) => {
      if (y >= 0) {
        state.board[y][x] = state.active.type;
      }
    });
  }

  function movePiece(dx) {
    if (!canAct()) return;
    if (!collides(state.active, dx, 0)) {
      state.active.x += dx;
      state.lockCounter = 0;
      draw();
    }
  }

  function softDrop() {
    if (!canAct()) return false;
    if (!collides(state.active, 0, 1)) {
      state.active.y += 1;
      state.score += 1;
      state.dropCounter = 0;
      updateStats();
      draw();
      return true;
    }
    lockPiece();
    return false;
  }

  function hardDrop() {
    if (!canAct()) return;
    const distance = getGhostDistance();
    state.active.y += distance;
    state.score += distance * 2;
    updateStats();
    lockPiece(true);
  }

  function rotatePiece(direction) {
    if (!canAct()) return;
    if (state.active.type === 'O') return;

    const from = state.active.rotation;
    const to = (from + direction + 4) % 4;
    const rotated = rotateMatrix(state.active.matrix, direction);
    const kickTable = state.active.type === 'I' ? I_KICKS : JLSTZ_KICKS;
    const kicks = kickTable[`${from}>${to}`] || [[0, 0]];

    for (const [dx, dy] of kicks) {
      if (!collides(state.active, dx, dy, rotated)) {
        state.active.x += dx;
        state.active.y += dy;
        state.active.matrix = rotated;
        state.active.rotation = to;
        state.lockCounter = 0;
        draw();
        return;
      }
    }
  }

  function holdPiece() {
    if (!canAct() || !state.canHold) return;
    const currentType = state.active.type;
    if (state.held) {
      const heldType = state.held;
      state.held = currentType;
      state.active = createPiece(heldType);
      if (collides(state.active)) endGame();
    } else {
      state.held = currentType;
      spawnPiece();
    }
    state.canHold = false;
    state.lockCounter = 0;
    drawPreviews();
    draw();
  }

  function getGhostDistance() {
    let distance = 0;
    while (!collides(state.active, 0, distance + 1)) {
      distance += 1;
    }
    return distance;
  }

  function lockPiece(force = false) {
    if (!state.active || state.isGameOver) return;

    if (!force && !collides(state.active, 0, 1)) return;

    mergePiece();
    clearLines();
    spawnPiece();
    drawPreviews();
    draw();
  }

  function clearLines() {
    const rowsToClear = [];
    for (let y = ROWS - 1; y >= 0; y--) {
      if (state.board[y].every(Boolean)) {
        rowsToClear.push(y);
      }
    }

    if (rowsToClear.length === 0) return;

    state.clearingRows = rowsToClear;
    state.clearAnimationUntil = performance.now() + 180;

    for (const y of rowsToClear) {
      state.board.splice(y, 1);
      state.board.unshift(Array(COLS).fill(null));
    }

    state.lines += rowsToClear.length;
    state.level = Math.floor(state.lines / 10) + 1;
    state.score += POINTS[rowsToClear.length] * state.level;
    updateHighScore();
    updateStats();
  }

  function getDropInterval() {
    return Math.max(70, 950 - (state.level - 1) * 72);
  }

  function update(time = 0) {
    const delta = time - state.lastTime;
    state.lastTime = time;

    if (!state.isPaused && !state.isGameOver && state.active) {
      state.dropCounter += delta;

      if (collides(state.active, 0, 1)) {
        state.lockCounter += delta;
        if (state.lockCounter >= LOCK_DELAY) {
          lockPiece(true);
          state.lockCounter = 0;
        }
      } else {
        state.lockCounter = 0;
      }

      if (state.dropCounter >= getDropInterval()) {
        if (!collides(state.active, 0, 1)) {
          state.active.y += 1;
        } else {
          lockPiece(true);
        }
        state.dropCounter = 0;
      }
    }

    draw();
    rafId = requestAnimationFrame(update);
  }

  function draw() {
    drawBoardBackground();
    drawPlacedBlocks();

    if (state.active && !state.isGameOver) {
      drawGhostPiece();
      drawActivePiece();
    }

    drawGrid();
  }

  function drawBoardBackground() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
    gradient.addColorStop(0, '#020617');
    gradient.addColorStop(1, '#08111f');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  function drawGrid() {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.045)';
    ctx.lineWidth = 1;
    for (let x = 1; x < COLS; x++) {
      ctx.beginPath();
      ctx.moveTo(x * BLOCK + 0.5, 0);
      ctx.lineTo(x * BLOCK + 0.5, canvas.height);
      ctx.stroke();
    }
    for (let y = 1; y < ROWS; y++) {
      ctx.beginPath();
      ctx.moveTo(0, y * BLOCK + 0.5);
      ctx.lineTo(canvas.width, y * BLOCK + 0.5);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPlacedBlocks() {
    const now = performance.now();
    const flash = now < state.clearAnimationUntil;
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const type = state.board[y][x];
        if (!type) continue;
        const isClearing = flash && state.clearingRows.includes(y);
        drawBlock(ctx, x * BLOCK, y * BLOCK, BLOCK, isClearing ? '#ffffff' : COLORS[type], 1);
      }
    }
    if (!flash) state.clearingRows = [];
  }

  function drawActivePiece() {
    forEachCell(state.active, (x, y) => {
      if (y >= 0) drawBlock(ctx, x * BLOCK, y * BLOCK, BLOCK, COLORS[state.active.type], 1);
    });
  }

  function drawGhostPiece() {
    const ghostY = state.active.y + getGhostDistance();
    const ghostPiece = { ...state.active, y: ghostY };
    forEachCell(ghostPiece, (x, y) => {
      if (y >= 0) drawBlock(ctx, x * BLOCK, y * BLOCK, BLOCK, COLORS[state.active.type], 0.22, true);
    });
  }

  function drawBlock(context, px, py, size, color, alpha = 1, outlineOnly = false) {
    const pad = Math.max(2, size * 0.08);
    const radius = Math.max(4, size * 0.18);
    const x = px + pad;
    const y = py + pad;
    const w = size - pad * 2;
    const h = size - pad * 2;

    context.save();
    context.globalAlpha = alpha;
    roundedRect(context, x, y, w, h, radius);

    if (outlineOnly) {
      context.lineWidth = 2;
      context.strokeStyle = color;
      context.stroke();
      context.restore();
      return;
    }

    const gradient = context.createLinearGradient(x, y, x + w, y + h);
    gradient.addColorStop(0, lighten(color, 0.24));
    gradient.addColorStop(0.48, color);
    gradient.addColorStop(1, darken(color, 0.2));
    context.fillStyle = gradient;
    context.fill();
    context.lineWidth = 1.5;
    context.strokeStyle = 'rgba(255,255,255,0.28)';
    context.stroke();

    context.globalAlpha = alpha * 0.38;
    roundedRect(context, x + 4, y + 4, Math.max(0, w - 8), Math.max(0, h * 0.28), radius * 0.6);
    context.fillStyle = '#ffffff';
    context.fill();
    context.restore();
  }

  function roundedRect(context, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + width, y, x + width, y + height, r);
    context.arcTo(x + width, y + height, x, y + height, r);
    context.arcTo(x, y + height, x, y, r);
    context.arcTo(x, y, x + width, y, r);
    context.closePath();
  }

  function drawPreviews() {
    drawQueuePreview();
    drawHoldPreview();
  }

  function drawQueuePreview() {
    clearPreview(nextCtx, nextCanvas);
    state.queue.slice(0, 4).forEach((type, index) => {
      drawMiniPiece(nextCtx, type, nextCanvas.width / 2, 32 + index * 54, PREVIEW_BLOCK * 0.68);
    });
  }

  function drawHoldPreview() {
    clearPreview(holdCtx, holdCanvas);
    if (state.held) {
      drawMiniPiece(holdCtx, state.held, holdCanvas.width / 2, holdCanvas.height / 2, PREVIEW_BLOCK);
    }
  }

  function clearPreview(context, previewCanvas) {
    context.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
    const gradient = context.createLinearGradient(0, 0, 0, previewCanvas.height);
    gradient.addColorStop(0, 'rgba(2,6,23,0.92)');
    gradient.addColorStop(1, 'rgba(15,23,42,0.72)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, previewCanvas.width, previewCanvas.height);
  }

  function drawMiniPiece(context, type, centerX, centerY, blockSize) {
    const matrix = SHAPES[type];
    const bounds = getMatrixBounds(matrix);
    const width = (bounds.maxX - bounds.minX + 1) * blockSize;
    const height = (bounds.maxY - bounds.minY + 1) * blockSize;
    const startX = centerX - width / 2 - bounds.minX * blockSize;
    const startY = centerY - height / 2 - bounds.minY * blockSize;

    matrix.forEach((row, y) => {
      row.forEach((cell, x) => {
        if (cell) {
          drawBlock(context, startX + x * blockSize, startY + y * blockSize, blockSize, COLORS[type], 1);
        }
      });
    });
  }

  function getMatrixBounds(matrix) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    matrix.forEach((row, y) => {
      row.forEach((cell, x) => {
        if (!cell) return;
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      });
    });
    return { minX, minY, maxX, maxY };
  }

  function lighten(hex, amount) {
    return adjustColor(hex, amount);
  }

  function darken(hex, amount) {
    return adjustColor(hex, -amount);
  }

  function adjustColor(hex, amount) {
    const value = hex.replace('#', '');
    const num = parseInt(value, 16);
    let r = (num >> 16) + Math.round(255 * amount);
    let g = ((num >> 8) & 255) + Math.round(255 * amount);
    let b = (num & 255) + Math.round(255 * amount);
    r = Math.max(0, Math.min(255, r));
    g = Math.max(0, Math.min(255, g));
    b = Math.max(0, Math.min(255, b));
    return `rgb(${r}, ${g}, ${b})`;
  }

  function updateHighScore() {
    if (state.score > state.highScore) {
      state.highScore = state.score;
      localStorage.setItem(HIGH_SCORE_KEY, String(state.highScore));
    }
  }

  function updateStats() {
    updateHighScore();
    scoreEl.textContent = formatNumber(state.score);
    highScoreEl.textContent = formatNumber(state.highScore);
    linesEl.textContent = formatNumber(state.lines);
    levelEl.textContent = formatNumber(state.level);
  }

  function formatNumber(value) {
    return new Intl.NumberFormat('en-US').format(value);
  }

  function showOverlay(mode) {
    overlay.classList.remove('hidden');

    if (mode === 'gameover') {
      overlayKicker.textContent = 'Game Over';
      overlayTitle.textContent = 'Stack topped out';
      overlayText.textContent = 'Press R or tap Restart to start a new run.';
      resumeBtn.style.display = 'none';
      return;
    }

    overlayKicker.textContent = 'Paused';
    overlayTitle.textContent = 'Game Paused';
    overlayText.textContent = 'Press P, Esc, or tap Resume to continue.';
    resumeBtn.style.display = '';
  }

  function hideOverlay() {
    overlay.classList.add('hidden');
  }

  function pauseGame() {
    if (state.isGameOver) return;
    state.isPaused = true;
    showOverlay('paused');
  }

  function resumeGame() {
    if (state.isGameOver) return;
    state.isPaused = false;
    state.lastTime = performance.now();
    hideOverlay();
  }

  function togglePause() {
    if (state.isGameOver) return;
    state.isPaused ? resumeGame() : pauseGame();
  }

  function endGame() {
    state.isGameOver = true;
    updateHighScore();
    updateStats();
    showOverlay('gameover');
  }

  function restartGame() {
    state.board = createBoard();
    state.bag = [];
    state.queue = [];
    state.active = null;
    state.held = null;
    state.canHold = true;
    state.score = 0;
    state.lines = 0;
    state.level = 1;
    state.dropCounter = 0;
    state.lockCounter = 0;
    state.isPaused = false;
    state.isGameOver = false;
    state.clearingRows = [];
    state.clearAnimationUntil = 0;

    fillQueue();
    spawnPiece();
    updateStats();
    drawPreviews();
    hideOverlay();
    draw();
  }

  function canAct() {
    return state.active && !state.isPaused && !state.isGameOver;
  }

  function handleAction(action) {
    switch (action) {
      case 'left':
        movePiece(-1);
        break;
      case 'right':
        movePiece(1);
        break;
      case 'softDrop':
        softDrop();
        break;
      case 'hardDrop':
        hardDrop();
        break;
      case 'rotate':
        rotatePiece(1);
        break;
      case 'rotateCCW':
        rotatePiece(-1);
        break;
      case 'hold':
        holdPiece();
        break;
      case 'pause':
        togglePause();
        break;
      case 'restart':
        restartGame();
        break;
      default:
        break;
    }
  }

  function onKeyDown(event) {
    if (keys.has(event.code)) return;
    keys.add(event.code);

    const preventKeys = ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Space'];
    if (preventKeys.includes(event.code)) event.preventDefault();

    switch (event.code) {
      case 'ArrowLeft':
        handleAction('left');
        break;
      case 'ArrowRight':
        handleAction('right');
        break;
      case 'ArrowDown':
        handleAction('softDrop');
        startSoftDropRepeat();
        break;
      case 'ArrowUp':
      case 'KeyX':
        handleAction('rotate');
        break;
      case 'KeyZ':
        handleAction('rotateCCW');
        break;
      case 'Space':
        handleAction('hardDrop');
        break;
      case 'KeyC':
        handleAction('hold');
        break;
      case 'KeyP':
      case 'Escape':
        handleAction('pause');
        break;
      case 'KeyR':
        handleAction('restart');
        break;
      default:
        break;
    }
  }

  function onKeyUp(event) {
    keys.delete(event.code);
    if (event.code === 'ArrowDown') stopSoftDropRepeat();
  }

  function startSoftDropRepeat() {
    stopSoftDropRepeat();
    softDropRepeater = window.setInterval(() => {
      if (!keys.has('ArrowDown')) {
        stopSoftDropRepeat();
        return;
      }
      softDrop();
    }, 45);
  }

  function stopSoftDropRepeat() {
    if (softDropRepeater) {
      window.clearInterval(softDropRepeater);
      softDropRepeater = null;
    }
  }

  function bindMobileControls() {
    document.querySelectorAll('.mobile-controls button').forEach(button => {
      const action = button.dataset.action;
      let interval = null;

      const run = event => {
        event.preventDefault();
        handleAction(action);
      };

      const start = event => {
        run(event);
        if (['left', 'right', 'softDrop'].includes(action)) {
          interval = window.setInterval(() => handleAction(action), action === 'softDrop' ? 55 : 105);
        }
      };

      const stop = () => {
        if (interval) {
          window.clearInterval(interval);
          interval = null;
        }
      };

      button.addEventListener('pointerdown', start);
      button.addEventListener('pointerup', stop);
      button.addEventListener('pointercancel', stop);
      button.addEventListener('pointerleave', stop);
    });

    let touchStartX = 0;
    let touchStartY = 0;
    let touchStartTime = 0;

    canvas.addEventListener('touchstart', event => {
      const touch = event.changedTouches[0];
      touchStartX = touch.clientX;
      touchStartY = touch.clientY;
      touchStartTime = performance.now();
    }, { passive: true });

    canvas.addEventListener('touchend', event => {
      const touch = event.changedTouches[0];
      const dx = touch.clientX - touchStartX;
      const dy = touch.clientY - touchStartY;
      const adx = Math.abs(dx);
      const ady = Math.abs(dy);
      const elapsed = performance.now() - touchStartTime;

      if (Math.max(adx, ady) < 24 && elapsed < 260) {
        handleAction('rotate');
      } else if (adx > ady) {
        handleAction(dx > 0 ? 'right' : 'left');
      } else if (dy > 0) {
        handleAction(ady > 90 ? 'hardDrop' : 'softDrop');
      } else {
        handleAction('hold');
      }
    }, { passive: true });
  }

  function bindEvents() {
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    resumeBtn.addEventListener('click', resumeGame);
    restartBtn.addEventListener('click', restartGame);
    restartTop.addEventListener('click', restartGame);
    bindMobileControls();

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && !state.isGameOver) pauseGame();
    });
  }

  function init() {
    canvas.width = COLS * BLOCK;
    canvas.height = ROWS * BLOCK;
    bindEvents();
    restartGame();
    cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(update);
  }

  init();
})();
