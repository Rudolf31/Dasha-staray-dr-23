import { playSound } from './sound.js';

const width = 400;
const height = 254;
const floor = 216;
const stages = [
  {
    name: 'Двор', sky: ['#242039', '#61456a'], skyline: '#3b3051', accent: '#c2aaff',
    ground: [[0, 270], [326, 294], [678, 302]],
    ledges: [[144, 164, 88], [479, 160, 90], [524, 107, 99]],
    friends: [[90, 195], [190, 143], [540, 86], [818, 195]],
    patrols: [['runner', 386, 462, 1.8]],
  },
  {
    name: 'Крыши', sky: ['#1c3049', '#49607d'], skyline: '#2c405e', accent: '#99e3f6',
    ground: [[0, 240], [304, 248], [619, 211], [894, 266]],
    ledges: [[92, 158, 92], [129, 102, 89], [657, 163, 74], [710, 111, 90]],
    friends: [[169, 81], [478, 195], [747, 90], [1055, 195]],
    patrols: [['flyer', 381, 459, 2.5], ['thrower', 970, 995, 1.6]],
  },
  {
    name: 'Дом Даши', sky: ['#533455', '#9c6380'], skyline: '#663a55', accent: '#ffd093',
    ground: [[0, 265], [265, 310], [575, 305], [880, 300]],
    ledges: [[135, 162, 140], [215, 108, 129], [390, 166, 119], [615, 155, 116], [691, 101, 108]],
    friends: [[120, 195], [275, 87], [753, 80]],
    patrols: [['runner', 305, 377, 2.7], ['thrower', 516, 548, 2], ['flyer', 805, 863, 3]],
  },
];
const colors = ['#f7a9d0', '#e7f783', '#b7a2ff', '#9ae7d3'];
const keyActions = new Map([
  ['ArrowLeft', 'left'], ['ArrowRight', 'right'], ['ArrowUp', 'jump'], ['Space', 'jump'],
]);

export function mountPlatformer(container, guests, initialStage, onStageChange, onWin) {
  container.innerHTML = `
    <p>Собери друзей и приведи их к праздничному столу. Уворачивайся от снарядов и прыгай врагам на голову.</p>
    <div class="platform-status">
      <strong class="stage-name"></strong>
      <strong class="friend-count"></strong>
    </div>
    <p class="platform-note" role="status"></p>
    <canvas class="level" width="${width}" height="${height}" aria-label="Игровое поле платформера"></canvas>
    <div class="controls" aria-label="Управление">
      <button type="button" data-action="left" aria-label="Влево">←</button>
      <button type="button" data-action="right" aria-label="Вправо">→</button>
      <button type="button" data-action="jump" aria-label="Прыжок">↑ Прыжок</button>
    </div>`;

  const canvas = container.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const count = container.querySelector('.friend-count');
  const note = container.querySelector('.platform-note');
  const controller = new AbortController();
  const options = { signal: controller.signal };
  const stageName = container.querySelector('.stage-name');
  const player = { x: 24, y: floor - 30, w: 22, h: 30, vx: 0, vy: 0, grounded: true, direction: 1 };
  const held = new Map();
  let stageIndex = initialStage;
  let stage;
  let friends;
  let enemies;
  let projectiles;
  let party;
  let trail;
  let trailDistance;
  let finishTime;
  let ground;
  let surfaces;
  let worldWidth;
  let collected;
  let checkpoint;
  let stageTime;
  let immunity;
  let jumpBuffer;
  let coyoteTime;
  let camera;
  let frame;
  let previousTime;

  function startStage() {
    stage = stages[stageIndex];
    const guestOffset = stages.slice(0, stageIndex).reduce((sum, level) => sum + level.friends.length, 1);
    friends = stage.friends.map(([x, y], index) => ({
      x, y, name: guests[guestOffset + index].name, color: colors[index % colors.length], collected: false,
    }));
    enemies = stage.patrols.map(([kind, left, right, speed]) => ({
      kind, left, right, speed, x: left, bottom: floor, nextShot: 0, defeated: false,
    }));
    projectiles = [];
    party = guests.slice(1, guestOffset).map((guest, index) => ({
      name: guest.name, color: colors[index % colors.length],
    }));
    ground = stage.ground.map(([x, w]) => ({ x, w, y: floor }));
    const ledges = stage.ledges.map(([x, y, w]) => ({ x, y, w }));
    surfaces = [...ledges, ...ground].sort((a, b) => a.y - b.y);
    const lastGround = ground.at(-1);
    worldWidth = lastGround.x + lastGround.w;
    collected = 0;
    checkpoint = ground[0];
    stageTime = 0;
    finishTime = 0;
    camera = 0;
    immunity = 0;
    respawn();
    stageName.textContent = `${stageIndex + 1} / ${stages.length} · ${stage.name}`;
    note.textContent = 'Собери друзей на этом уровне.';
    updateFriendCount();
  }

  function respawn() {
    player.x = checkpoint.x + 24;
    player.y = floor - player.h;
    player.vy = 0;
    player.grounded = true;
    trailDistance = 0;
    trail = Array.from({ length: guests.length }, (_, index) => {
      const offset = (guests.length - index - 1) * 23;
      return { x: player.x - offset, y: player.y, direction: 1, distance: -offset };
    });
    jumpBuffer = 0;
    coyoteTime = 0;
  }

  function updateFriendCount() {
    count.textContent = `Друзья ${collected} / ${friends.length}`;
  }

  function stop() {
    controller.abort();
    cancelAnimationFrame(frame);
    held.clear();
  }

  function press(source, action) {
    if (action === 'jump' && !held.has(source)) jumpBuffer = 0.12;
    held.set(source, action);
  }

  for (const button of container.querySelectorAll('[data-action]')) {
    button.addEventListener('pointerdown', event => {
      button.setPointerCapture(event.pointerId);
      press(event.pointerId, button.dataset.action);
    }, options);
    button.addEventListener('lostpointercapture', event => held.delete(event.pointerId), options);
  }

  window.addEventListener('keydown', event => {
    const action = keyActions.get(event.code);
    if (!action || (event.code === 'Space' && event.target.closest('button'))) return;
    event.preventDefault();
    if (!event.repeat) press(event.code, action);
  }, options);
  window.addEventListener('keyup', event => held.delete(event.code), options);
  window.addEventListener('blur', () => {
    held.clear();
    jumpBuffer = 0;
  }, options);

  function hurt(message) {
    if (immunity > 0) return;
    respawn();
    immunity = 1;
    playSound('hit');
    note.textContent = message;
  }

  function updateHazards(dt, previousBottom) {
    for (const enemy of enemies) {
      if (enemy.defeated) continue;
      const phase = (1 - Math.cos(stageTime * enemy.speed)) / 2;
      enemy.x = enemy.left + (enemy.right - enemy.left) * phase;
      enemy.bottom = enemy.kind === 'flyer' ? floor - 33 + 13 * Math.sin(stageTime * 3) : floor;
      if (enemy.kind === 'thrower' && stageTime >= enemy.nextShot && Math.abs(player.x - enemy.x) < 230) {
        enemy.nextShot = stageTime + 2.25;
        projectiles.push({ x: enemy.x, y: floor - 15, vx: player.x < enemy.x ? -126 : 126, ttl: 2.6 });
      }
      const top = enemy.bottom - 22;
      if (player.x + player.w <= enemy.x - 10 || player.x >= enemy.x + 10 ||
          player.y + player.h < top || player.y >= enemy.bottom) continue;

      if (player.vy > 0 && previousBottom <= top + 2) {
        enemy.defeated = true;
        player.y = top - player.h;
        player.vy = -255;
        playSound('stomp');
        note.textContent = 'Противник побеждён!';
      } else {
        hurt('Попалась! Попробуй перепрыгнуть противника.');
      }
    }

    projectiles = projectiles.filter(shot => {
      shot.x += shot.vx * dt;
      shot.ttl -= dt;
      if (shot.ttl <= 0) return false;
      if (player.x < shot.x + 6 && player.x + player.w > shot.x - 6 &&
          player.y < shot.y + 6 && player.y + player.h > shot.y - 6) {
        hurt('Снаряд попал! Перепрыгни следующий.');
        return false;
      }
      return true;
    });
  }

  function recordTrail() {
    const previous = trail.at(-1);
    const distance = Math.hypot(player.x - previous.x, player.y - previous.y);
    if (distance < 2) return;
    trailDistance += distance;
    trail.push({ x: player.x, y: player.y, direction: player.direction, distance: trailDistance });
    while (trail.length > 2 && trail[1].distance < trailDistance - guests.length * 23) trail.shift();
  }

  function update(dt) {
    if (finishTime > 0) {
      finishTime -= dt;
      if (finishTime > 0) return true;
      stop();
      onWin();
      return false;
    }
    stageTime += dt;
    immunity = Math.max(0, immunity - dt);
    const actions = [...held.values()];
    const move = Number(actions.includes('right')) - Number(actions.includes('left'));
    player.vx = move * 174;
    if (move) player.direction = move;

    coyoteTime = player.grounded ? 0.085 : Math.max(0, coyoteTime - dt);
    if (jumpBuffer > 0 && coyoteTime > 0) {
      player.vy = -361;
      playSound('jump');
      player.grounded = false;
      coyoteTime = 0;
      jumpBuffer = 0;
    }
    jumpBuffer = Math.max(0, jumpBuffer - dt);

    const previousBottom = player.y + player.h;
    player.x = Math.max(0, Math.min(worldWidth - player.w, player.x + player.vx * dt));
    player.vy += 790 * dt;
    player.y += player.vy * dt;
    player.grounded = false;
    if (player.vy >= 0) {
      const landing = surfaces.find(surface =>
        player.x + player.w > surface.x && player.x < surface.x + surface.w &&
        previousBottom <= surface.y && player.y + player.h >= surface.y
      );
      if (landing) {
        player.y = landing.y - player.h;
        player.vy = 0;
        player.grounded = true;
        if (landing.y === floor) checkpoint = landing;
      }
    }

    if (player.y > height + 26) {
      respawn();
      playSound('hit');
      note.textContent = 'Вернулась к началу участка.';
    }

    updateHazards(dt, previousBottom);
    recordTrail();

    for (const friend of friends) {
      if (friend.collected || Math.abs(player.x + player.w / 2 - friend.x) > 22 ||
          Math.abs(player.y + player.h / 2 - friend.y) > 24) continue;
      friend.collected = true;
      party.push(friend);
      playSound('friend');
      collected++;
      updateFriendCount();
      note.textContent = collected === friends.length ? 'Все в сборе!' : `${friend.name} в команде!`;
    }

    camera = Math.min(worldWidth - width, Math.max(0, player.x - width * 0.37));
    if (player.x >= worldWidth - (stageIndex === 2 ? 190 : 75) && player.grounded) {
      if (collected !== friends.length) {
        note.textContent = 'Собери оставшихся друзей.';
      } else if (stageIndex + 1 === stages.length) {
        note.textContent = 'Мама и папа уже у стола. С днём рождения, Даша!';
        playSound('level');
        finishTime = 2.25;
      } else {
        stageIndex++;
        playSound('level');
        onStageChange(stageIndex);
        startStage();
      }
    }
    return true;
  }

  function box(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), w, h);
  }

  function circle(x, y, radius, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawBackground() {
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, stage.sky[0]);
    sky.addColorStop(1, stage.sky[1]);
    box(0, 0, width, height, sky);
    if (stageIndex === 2) {
      for (let x = 18 - camera * 0.82; x < width; x += 72) {
        box(x, 0, 2, floor, '#d896a938');
        circle(x + 18, 30, 2, '#f8bfc9');
      }
      for (let x = 52 - camera * 0.82; x < width; x += 335) {
        box(x, 48, 78, 93, '#eeb78f');
        box(x + 6, 54, 66, 81, '#554772');
        circle(x + 48, 78, 12, '#ffe2aa');
        box(x + 37, 54, 4, 81, '#eeb78f');
        box(x + 6, 93, 66, 4, '#eeb78f');
        box(x + 151, 100, 76, 53, '#3f2d44');
        box(x + 156, 105, 66, 43, '#9b9ac3');
        box(x + 164, 127, 47, 3, '#c2c4e1');
        box(x + 144, 155, 91, 9, '#da9c83');
        box(x + 150, 164, 79, 36, '#784968');
      }
      box(0, 206, width, 10, '#713f56');
      return;
    }

    circle(318 - camera * 0.045, 61, 29, stage.accent);
    for (let i = 0; i < 24; i++) {
      const x = (i * 67 + 450 - camera * 0.14) % width;
      box(x, 19 + (i * 41) % 98, 2, 2, '#fbdbeb');
    }
    if (stageIndex === 0) {
      for (let x = 30 - camera * 0.52; x < width; x += 151) {
        box(x - 4, 134, 8, 80, '#4d4046');
        circle(x - 13, 139, 22, '#45605b');
        circle(x + 10, 126, 28, '#52706a');
        circle(x + 23, 147, 21, '#405852');
        box(x + 40, 179, 60, 7, '#a67986');
        box(x + 40, 190, 60, 6, '#c29398');
        box(x + 45, 196, 5, 15, '#493643');
        box(x + 90, 196, 5, 15, '#493643');
      }
    } else {
      for (let i = 0; i < 16; i++) {
        const x = i * 64 - camera * 0.35;
        const roof = 117 + (i * 29) % 75;
        box(x, roof, 50, height - roof, stage.skyline);
        box(x + 6, roof - 4, 47, 5, '#6584a1');
        box(x + 17, roof - 23, 4, 23, '#7694b3');
        box(x + 9, roof - 20, 21, 2, '#7694b3');
        for (let row = roof + 11; row < height; row += 16) {
          box(x + 9, row, 6, 5, '#d3b8a5');
          box(x + 29, row, 6, 5, '#819ab5');
        }
      }
    }
  }

  function person(x, y, direction, color, name = '') {
    box(x + 4, y + 20, 5, 10, '#f6b4ce');
    box(x + 14, y + 20, 5, 10, '#f6b4ce');
    box(x + 1, y + 13, 21, 11, color);
    circle(x + 12, y + 9, 8, '#f8bc9e');
    for (let offset = 0; offset < 4; offset++) circle(x + 6 + offset * 4, y + 4, 4, '#33243a');
    box(x + 10 + 4 * direction, y + 8, 2, 2, '#282433');
    if (name) text(name, x + 11, y - 9, '#fff5dd');
  }

  function text(value, x, y, color) {
    ctx.font = 'bold 12px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
  }

  function drawFinish() {
    if (stageIndex !== 2) {
      const flag = worldWidth - 55 - camera;
      box(flag, 151, 4, 65, '#f9eff7');
      box(flag + 4, 151, 33, 20, '#e7f783');
      box(flag + 12, 157, 7, 7, '#282433');
      box(flag + 19, 164, 7, 7, '#282433');
      return;
    }
    const table = worldWidth - 174 - camera;
    const parents = [
      { x: table + 27, y: 148, shirt: '#bd719b', hair: '#4c2c40', longHair: true },
      { x: table + 117, y: 141, shirt: '#537f91', hair: '#51404d', longHair: false },
    ];
    for (const { x, y, shirt, hair, longHair } of parents) {
      box(x - 9, y + 36, 7, floor - y - 36, '#302b42');
      box(x + 3, y + 36, 7, floor - y - 36, '#302b42');
      box(x - 15, y + 7, 30, 30, shirt);
      box(x - 17, y + 17, 5, 17, '#f8bc9e');
      box(x + 12, y + 17, 5, 17, '#f8bc9e');
      circle(x, y - 5, 13, hair);
      if (longHair) box(x - 13, y - 5, 26, 17, hair);
      circle(x, y, 10, '#f8bc9e');
      box(x - 8, y - 9, 16, 5, hair);
      box(x - 5, y - 1, 2, 2, '#33243a');
      box(x + 3, y - 1, 2, 2, '#33243a');
    }

    box(table, 184, 154, 10, '#ffe1c1');
    box(table + 4, 194, 146, 10, '#dc819f');
    box(table + 9, 204, 7, 12, '#6d4058');
    box(table + 138, 204, 7, 12, '#6d4058');
    for (const offset of [-9, 39, 97, 137]) {
      const x = table + offset;
      box(x, 195, 26, 13, '#a86580');
      box(x + 2, 197, 22, 6, '#e4a284');
      box(x + 3, 208, 4, 8, '#693e54');
      box(x + 19, 208, 4, 8, '#693e54');
    }
    for (const offset of [24, 45, 112, 132]) {
      box(table + offset, 181, 12, 3, '#fcf3de');
      box(table + offset + 3, 176, 6, 5, '#e8b4d0');
    }
    box(table + 63, 175, 30, 9, '#ffdfa5');
    box(table + 66, 168, 24, 7, '#f2a8cc');
    box(table + 76, 161, 3, 7, '#f1efc9');
    circle(table + 77, 159, 2, '#ffc65e');
    for (let index = 0; index < 5; index++) {
      const x = table + 15 + index * 31;
      const y = 105 + (index % 2) * 8;
      box(x, y + 6, 1, 13, '#ffe1d9');
      circle(x, y, 8, colors[index % colors.length]);
    }
  }

  function draw() {
    drawBackground();
    for (const surface of surfaces) {
      const x = surface.x - camera;
      const grounded = surface.y === floor;
      box(x, surface.y, surface.w, grounded ? 38 : 9, stageIndex === 2 ? '#754760' : '#322447');
      box(x, surface.y, surface.w, 4, stage.accent);
      if (stageIndex === 2) {
        if (grounded) {
          for (let offset = 12; offset < surface.w; offset += 31) box(x + offset, floor + 4, 1, 34, '#bc806e');
        } else if (surface.y > 140) {
          box(x + 6, surface.y + 9, surface.w - 12, floor - surface.y - 9, '#694258');
          box(x + 13, surface.y + 14, surface.w - 26, 12, '#98657a');
          box(x + surface.w / 2 - 7, surface.y + 18, 14, 2, '#f1bf9c');
        }
      }
    }

    drawFinish();

    for (const friend of friends) {
      if (friend.collected) continue;
      const x = friend.x - camera;
      const { y, color } = friend;
      circle(x, y, 13, color);
      ctx.font = 'bold 12px system-ui';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#211827';
      ctx.fillText(friend.name[0].toUpperCase(), x, y + 1);
    }

    for (const enemy of enemies) {
      if (enemy.defeated) continue;
      const x = enemy.x - camera;
      const y = enemy.bottom - 22;
      if (enemy.kind === 'flyer') {
        box(x - 15, y + 5, 30, 5, '#f3aad8');
        circle(x, y + 10, 9, '#c67be2');
      } else if (enemy.kind === 'thrower') {
        box(x - 10, y + 3, 20, 19, '#78c0d9');
        box(x - 13, y + 2, 26, 5, '#b6e9f0');
        circle(x - 8, y + 17, 4, '#ffdc80');
      } else {
        box(x - 10, y + 6, 20, 15, '#ff805f');
        box(x - 9, y, 5, 7, '#ffab82');
        box(x + 4, y, 5, 7, '#ffab82');
      }
      box(x - 5, y + 9, 3, 4, '#33203c');
      box(x + 2, y + 9, 3, 4, '#33203c');
    }
    for (const shot of projectiles) {
      box(shot.x - camera - Math.sign(shot.vx) * 10, shot.y - 2, 11, 4, '#e79a71');
      circle(shot.x - camera, shot.y, 6, '#ffdc80');
    }

    let sample = trail.length - 1;
    for (const [index, friend] of party.entries()) {
      const targetDistance = trailDistance - (index + 1) * 23;
      while (sample > 0 && trail[sample].distance > targetDistance) sample--;
      const point = trail[sample];
      person(point.x - camera, point.y, point.direction, friend.color, friend.name[0].toUpperCase());
    }
    if (immunity === 0 || Math.floor(immunity * 14) % 2 !== 1) {
      person(player.x - camera, player.y, player.direction, '#e7f783');
    }
  }

  function tick(time) {
    const dt = Math.min((time - (previousTime ?? time)) / 1000, 1 / 30);
    previousTime = time;
    if (!update(dt)) return;
    draw();
    frame = requestAnimationFrame(tick);
  }

  startStage();
  draw();
  frame = requestAnimationFrame(tick);
  return stop;
}
