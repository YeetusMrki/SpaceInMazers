const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const hud = document.getElementById('hud');
const statusLabel = document.getElementById('gameStatus');

const cellSize = 40;
const cols = 12;
const rows = 16;
canvas.width = cols * cellSize;
canvas.height = rows * cellSize;

let map = [];
let player = { x: 0, y: 0, size: 24, speed: 2.2, alive: true };
let ships = [];
let bullets = [];
let lastTime = 0;
let gunTimer = 0;
let gameState = 'idle';
let difficulty = null;

const difficulties = {
  easy: { shootDelay: 1200, shipSpeed: 1.0, bulletSpeed: 3.1 },
  medium: { shootDelay: 820, shipSpeed: 1.4, bulletSpeed: 4.2 },
  hard: { shootDelay: 520, shipSpeed: 1.9, bulletSpeed: 5.3 }
};

const keys = { ArrowUp: false, ArrowDown: false, ArrowLeft: false, ArrowRight: false };

function generateMaze() {
  map = Array.from({ length: rows }, () => Array(cols).fill(1));
  const startX = Math.floor(cols / 2);
  let px = startX;
  for (let ry = 0; ry < rows; ry++) {
    map[ry][px] = 0;
    if (ry < rows - 1 && Math.random() > 0.4) {
      const dir = Math.random() < 0.5 ? -1 : 1;
      if (px + dir > 0 && px + dir < cols - 1) {
        px += dir;
        map[ry][px] = 0;
      }
    }
  }

  for (let ry = 1; ry < rows - 1; ry++) {
    for (let cx = 1; cx < cols - 1; cx++) {
      if (map[ry][cx] === 1 && Math.random() < 0.37) {
        map[ry][cx] = 0;
      }
    }
  }

  map[0][startX] = 0;
  map[rows - 1][px] = 0;

  if (!canReachExit(startX, 0)) {
    let x = startX;
    for (let y = 0; y < rows; y++) {
      map[y][x] = 0;
      if (x < cols - 2 && Math.random() < 0.4) x += 1;
      else if (x > 1 && Math.random() < 0.4) x -= 1;
    }
  }

  return { startX, exitX: px };
}

function canReachExit(startX, startY) {
  const visited = Array.from({ length: rows }, () => Array(cols).fill(false));
  const stack = [{ x: startX, y: startY }];
  const directions = [
    { dx: 1, dy: 0 }, { dx: -1, dy: 0 }, { dx: 0, dy: 1 }, { dx: 0, dy: -1 }
  ];

  while (stack.length) {
    const { x, y } = stack.pop();
    if (y === rows - 1 && map[y][x] === 0) return true;
    for (const d of directions) {
      const nx = x + d.dx;
      const ny = y + d.dy;
      if (nx >= 0 && nx < cols && ny >= 0 && ny < rows && !visited[ny][nx] && map[ny][nx] === 0) {
        visited[ny][nx] = true;
        stack.push({ x: nx, y: ny });
      }
    }
  }
  return false;
}

function spawnShips() {
  ships = [
    { x: 16, y: canvas.height * 0.25, dir: 1 },
    { x: canvas.width - 34, y: canvas.height * 0.75, dir: -1 }
  ];
}

function resetGame(mode) {
  difficulty = difficulties[mode];
  const { startX, exitX } = generateMaze();
  player.x = startX * cellSize + cellSize / 2;
  player.y = cellSize / 2;
  player.alive = true;
  bullets = [];
  spawnShips();
  gunTimer = 0;
  gameState = 'running';
  statusLabel.textContent = 'Run for the bottom, dodge bullets!';
  hud.textContent = `Mode: ${mode.toUpperCase()} | Speed: ${difficulty.bulletSpeed.toFixed(1)}`;
  requestAnimationFrame(gameLoop);
}

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

function movePlayer(dt) {
  let dx = 0;
  let dy = 0;
  if (keys.ArrowLeft) dx -= player.speed;
  if (keys.ArrowRight) dx += player.speed;
  if (keys.ArrowUp) dy -= player.speed;
  if (keys.ArrowDown) dy += player.speed;

  const newX = clamp(player.x + dx, player.size / 2, canvas.width - player.size / 2);
  const newY = clamp(player.y + dy, player.size / 2, canvas.height - player.size / 2);

  const canMove = !collidesWithWall(newX, newY);
  if (canMove) {
    player.x = newX;
    player.y = newY;
  }
}

function collidesWithWall(px, py) {
  const corners = [
    {x: px - player.size / 2, y: py - player.size / 2},
    {x: px + player.size / 2, y: py - player.size / 2},
    {x: px - player.size / 2, y: py + player.size / 2},
    {x: px + player.size / 2, y: py + player.size / 2}
  ];

  for (const pt of corners) {
    const cx = Math.floor(pt.x / cellSize);
    const cy = Math.floor(pt.y / cellSize);
    if (cx < 0 || cx >= cols || cy < 0 || cy >= rows) return true;
    if (map[cy][cx] === 1) return true;
  }

  return false;
}

function updateShips(dt) {
  for (const ship of ships) {
    ship.y += ship.dir * difficulty.shipSpeed;
    if (ship.y < 22) ship.dir = 1;
    if (ship.y > canvas.height - 32) ship.dir = -1;
  }
}

function fireBullets(now) {
  if (now < gunTimer) return;
  for (const ship of ships) {
    const angle = Math.atan2(player.y - ship.y, player.x - ship.x);
    const speed = difficulty.bulletSpeed;
    bullets.push({ x: ship.x, y: ship.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed });
  }
  gunTimer = now + difficulty.shootDelay;
}

function updateBullets(dt) {
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    b.x += b.vx;
    b.y += b.vy;

    if (b.x < 0 || b.x > canvas.width || b.y < 0 || b.y > canvas.height) {
      bullets.splice(i, 1);
      continue;
    }

    if (Math.hypot(b.x - player.x, b.y - player.y) < (player.size / 2 + 4)) {
      player.alive = false;
      gameState = 'over';
      statusLabel.textContent = 'You were hit! Press a difficulty to restart.';
      hud.textContent = 'Game Over';
    }
  }
}

function drawGrid() {
  ctx.fillStyle = '#0b1220';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (map[y][x] === 1) {
        ctx.fillStyle = '#1a2335';
        ctx.fillRect(x * cellSize, y * cellSize, cellSize, cellSize);
      }
    }
  }

  const exitRow = rows - 1;
  ctx.fillStyle = '#4ab462';
  ctx.fillRect(0, exitRow * cellSize, canvas.width, cellSize);
}

function drawInvader(x, y, scale, color) {
  const blocks = [
    '00100100',
    '01111110',
    '10111101',
    '11111111',
    '01100110',
    '10100101',
    '00011000',
    '00100100'
  ];

  ctx.fillStyle = color;
  for (let row = 0; row < blocks.length; row++) {
    for (let col = 0; col < blocks[row].length; col++) {
      if (blocks[row][col] === '1') {
        ctx.fillRect(x + (col - 4) * scale, y + (row - 4) * scale, scale, scale);
      }
    }
  }
}

function drawPlayer() {
  drawInvader(player.x - 2, player.y - 2, 4, '#f8f8f8');
}

function drawShips() {
  for (const ship of ships) {
    drawInvader(ship.x, ship.y, 4, '#7cc8ff');
  }
}

function drawBullets() {
  for (const b of bullets) {
    ctx.fillStyle = '#ffff70';
    ctx.fillRect(b.x - 3, b.y - 3, 6, 6);
  }
}

function update(dt) {
  if (gameState !== 'running') return;

  movePlayer(dt);
  updateShips(dt);
  fireBullets(Date.now());
  updateBullets(dt);

  if (player.y > canvas.height - cellSize) {
    gameState = 'victory';
    statusLabel.textContent = 'Victory! You escaped the maze! Press a difficulty to play again.';
    hud.textContent = 'You Win';
  }
}

function render() {
  drawGrid();
  drawShips();
  drawBullets();
  drawPlayer();
}

function gameLoop(timestamp) {
  if (!lastTime) lastTime = timestamp;
  const dt = (timestamp - lastTime) / 16.67;
  lastTime = timestamp;

  update(dt);
  render();

  if (gameState === 'running') {
    requestAnimationFrame(gameLoop);
  }
}

window.addEventListener('keydown', (event) => {
  if (event.key in keys) {
    keys[event.key] = true;
    event.preventDefault();
  }
});

window.addEventListener('keyup', (event) => {
  if (event.key in keys) {
    keys[event.key] = false;
    event.preventDefault();
  }
});

document.querySelectorAll('.difficulty').forEach((btn) => {
  btn.addEventListener('click', () => {
    resetGame(btn.dataset.difficulty);
  });
});

render();