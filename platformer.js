import { playSound } from './sound.js';

const width = 400;
const height = 254;
const floor = 216;
const stages = [
  {
    name: 'Двор', sky: ['#242039', '#61456a'], accent: '#c2aaff',
    ground: [[0, 270], [326, 294], [678, 302]],
    ledges: [[144, 164, 88], [479, 160, 90], [524, 107, 99]],
    friends: [[90, 195], [190, 143], [540, 86], [818, 195]],
    patrols: [['runner', 386, 462, 1.8]],
  },
  {
    name: 'Студенческий союз МИРЭА', sky: ['#233351', '#57647a'], accent: '#ffe06b',
    ground: [[0, 304], [304, 315], [619, 275], [894, 266]],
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
      x, y, guest: guests[guestOffset + index], collected: false,
    }));
    enemies = stage.patrols.map(([kind, left, right, speed]) => ({
      kind, left, right, speed, x: left, bottom: floor, nextShot: 0, defeated: false,
    }));
    projectiles = [];
    party = guests.slice(1, guestOffset);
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
      party.push(friend.guest);
      playSound('friend');
      collected++;
      updateFriendCount();
      note.textContent = collected === friends.length ? 'Все в сборе!' : `${friend.guest.name} в команде!`;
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

  function paperPlane(x, y, direction) {
    box(x - 9, y - 3, 18, 2, '#fff8e9');
    box(x - 6 * direction - 4, y - 1, 13, 3, '#fff8e9');
    box(x - 6 * direction - 2, y + 2, 6, 2, '#cbd0dd');
    box(x - 7 * direction, y + 4, 3, 2, '#ffe06b');
  }

  function drawCampus() {
    const entry = 66 - camera;
    const hall = 270 - camera;
    box(hall, 36, 890, 180, '#464858');
    box(hall, 36, 890, 7, '#7c7880');
    box(hall, 200, 890, 16, '#333748');
    for (let offset = 12; offset < 875; offset += 77) {
      box(hall + offset, 48, 54, 5, '#e5dbb8');
      box(hall + offset - 8, 57, 2, 143, '#555869');
    }

    box(entry, 36, 204, 86, '#abb2bb');
    for (let offset = 0; offset < 204; offset += 39) {
      box(entry + offset, 36, 2, 86, '#929daa');
    }
    box(entry, 111, 204, 11, '#d9d8d2');
    box(entry + 12, 53, 180, 31, '#333b52');
    text('РТУ МИРЭА', entry + 102, 68, '#ffe06b', 20);
    text('ПРОСПЕКТ ВЕРНАДСКОГО, 78', entry + 102, 97, '#222c41', 9);

    box(entry, 122, 24, 94, '#abb2bb');
    box(entry + 24, 122, 58, 94, '#415573');
    box(entry + 29, 127, 47, 62, '#7389a0');
    box(entry + 82, 122, 11, 94, '#abb2bb');
    box(entry + 93, 122, 111, 94, '#464858');
    box(entry + 93, 200, 177, 16, '#333748');
    box(entry + 93, 122, 111, 7, '#7c7880');
    box(entry + 103, 128, 30, 72, '#657688');
    box(entry + 125, 153, 4, 8, '#dbd6c0');
    box(entry + 100, 211, 94, 5, '#a99365');

    box(hall + 9, 76, 244, 45, '#272b3b');
    text('СТУДЕНЧЕСКИЙ СОЮЗ МИРЭА', hall + 131, 94, '#fff2b5', 13);
    text('V 425', hall + 131, 109, '#ffe06b', 10);
    box(hall + 72, 145, 113, 71, '#333848');
    box(hall + 72, 145, 113, 11, '#bb9d55');
    text('ЗАЯВЛЕНИЯ', hall + 128, 180, '#fff2b5', 11);
    for (let offset = 0; offset < 4; offset++) {
      box(hall + 91 + offset * 10, 137 + offset % 2, 17, 5, '#f0ead7');
    }

    box(hall + 306, 62, 262, 139, '#ebba45');
    box(hall + 312, 69, 250, 125, '#ffe06b');
    text('ИПТИП', hall + 437, 86, '#2b2935', 24);
    text('ПОЗНАКОМИМСЯ?', hall + 437, 126, '#2b2935', 12);
    for (let offset = 0; offset < 50; offset += 7) {
      box(hall + 324 + offset, 144, 4, 12, '#302a35');
      box(hall + 324 + offset + 3, 144, 3, 12, '#f4ba31');
    }
    text('ФЕНЕЧКИ', hall + 350, 175, '#302a35', 9);
    paperPlane(hall + 485, 150, 1);
    paperPlane(hall + 525, 113, -1);
    paperPlane(hall + 384, 101, 1);

    box(hall + 601, 77, 211, 66, '#303344');
    text('ФАКЕЛ', hall + 706, 96, '#ffe06b', 19);
    text('ПЕРВЫЙ КУРС · НАСТАВНИКИ', hall + 706, 119, '#fff2b5', 10);
  }

  function drawCat(x, y) {
    const ginger = '#d37134';
    const stripe = '#a74c29';
    box(x - 24, y + 14, 29, 7, ginger);
    box(x - 28, y + 8, 8, 12, ginger);
    circle(x, y + 10, 16, ginger);
    circle(x + 11, y - 5, 12, '#ea9348');
    box(x + 2, y - 17, 6, 10, '#ea9348');
    box(x + 16, y - 18, 6, 11, '#ea9348');
    box(x + 3, y - 15, 3, 5, '#f8a391');
    box(x + 17, y - 16, 3, 5, '#f8a391');
    box(x - 10, y + 1, 3, 12, stripe);
    box(x - 4, y - 2, 3, 12, stripe);
    box(x + 8, y - 13, 2, 5, stripe);
    box(x + 13, y - 13, 2, 5, stripe);
    circle(x + 12, y + 1, 6, '#ffe2b1');
    box(x + 6, y - 5, 3, 2, '#353046');
    box(x + 16, y - 5, 3, 2, '#353046');
    box(x + 11, y, 3, 2, '#a85158');
    box(x + 1, y + 24, 15, 4, '#ffe2b1');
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
      const couch = 905 - camera;
      box(couch, 151, 91, 41, '#623d65');
      box(couch + 5, 177, 81, 18, '#a37094');
      box(couch, 194, 91, 14, '#76486e');
      box(couch + 8, 208, 6, 8, '#482e48');
      box(couch + 77, 208, 6, 8, '#482e48');
      drawCat(couch + 46, 149);
      return;
    }

    if (stageIndex === 1) {
      drawCampus();
      return;
    }

    circle(318 - camera * 0.045, 61, 29, stage.accent);
    for (let i = 0; i < 24; i++) {
      const x = (i * 67 + 450 - camera * 0.14) % width;
      box(x, 19 + (i * 41) % 98, 2, 2, '#fbdbeb');
    }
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
  }

  function person(x, y, direction, guest, moving = false) {
    const { hair, shirt, hairStyle, accent = shirt, detail, accessory, frames = '#503743' } = guest.appearance;
    const stride = moving ? Math.round(2 * Math.sin(stageTime * 22)) : 0;
    const skin = '#f5bd9f';
    const ink = '#2c2336';
    if (hairStyle !== 'short') {
      const length = hairStyle === 'bob' ? 13 : 20;
      box(x + 3, y + 4, 18, length, hair);
    }
    box(x + 4, y + 21, 5, 8 + stride, '#50536b');
    box(x + 14, y + 21, 5, 8 - stride, '#50536b');
    box(x + 3, y + 27 + stride, 7, 3, ink);
    box(x + 13, y + 27 - stride, 7, 3, ink);
    box(x + 1, y + 13, 21, 11, shirt);
    if (detail === 'sleeves') {
      box(x + 1, y + 15, 4, 8, accent);
      box(x + 18, y + 15, 4, 8, accent);
    } else if (detail === 'checks') {
      box(x + 5, y + 15, 4, 4, accent);
      box(x + 13, y + 15, 4, 4, accent);
      box(x + 9, y + 19, 4, 4, accent);
    } else if (detail === 'collar') {
      box(x + 10, y + 14, 4, 8, accent);
    }
    circle(x + 12, y + 8, 7, skin);
    if (hairStyle === 'waves') {
      for (let lock = 0; lock < 4; lock++) circle(x + 5 + lock * 4, y + 3, 3, hair);
      circle(x + 4, y + 11, 3, hair);
      circle(x + 20, y + 12, 3, hair);
    } else {
      box(x + 5, y + 2, 14, 4, hair);
      box(x + (direction > 0 ? 5 : 16), y + 5, 3, 5, hair);
    }
    if (accessory === 'glasses') {
      box(x + 6, y + 7, 12, 4, frames);
      box(x + 7, y + 8, 4, 2, skin);
      box(x + 13, y + 8, 4, 2, skin);
    } else {
      box(x + 10 + 4 * direction, y + 8, 2, 2, ink);
    }
    if (accessory === 'beanie') {
      circle(x + 12, y + 3, 7, accent);
      box(x + 4, y + 3, 16, 4, accent);
    } else if (accessory === 'bouquet') {
      const bouquet = x + (direction > 0 ? 20 : 2);
      box(bouquet - 4, y + 16, 8, 8, '#ead3a7');
      box(bouquet - 2, y + 21, 4, 5, '#efc190');
      box(bouquet - 3, y + 13, 6, 5, '#57764c');
      circle(bouquet - 4, y + 13, 3, '#efa5c8');
      circle(bouquet, y + 10, 3, '#ffe18a');
      circle(bouquet + 4, y + 13, 3, '#cdb2ff');
    } else if (accessory === 'mic') {
      const mic = x + (direction > 0 ? 19 : 3);
      box(mic - 1, y + 16, 3, 7, '#a7a4b8');
      circle(mic, y + 15, 2, '#e5ddec');
    }
  }

  function text(value, x, y, color, size = 12) {
    ctx.font = `bold ${size}px system-ui`;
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
      if (stageIndex === 1 && grounded) {
        const paving = Math.max(0, Math.min(surface.w, 159 - surface.x));
        box(x, surface.y + 4, paving, 34, '#47546a');
        box(x + paving, surface.y + 4, surface.w - paving, 34, '#303747');
        for (let offset = 16; offset < surface.w; offset += 32) {
          box(x + offset, surface.y + 4, 1, 12, '#5e6070');
        }
      }
      if (stageIndex === 1 && !grounded) {
        box(x + 5, surface.y + 9, 4, 47, '#bca983');
        box(x + surface.w - 9, surface.y + 9, 4, 47, '#bca983');
      }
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
      person(x - 11, friend.y - 9, 1, friend.guest);
      text(friend.guest.name, x, friend.y - 19, '#fff5dd');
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
      const direction = Math.sign(shot.vx);
      if (stageIndex === 1) {
        paperPlane(shot.x - camera, shot.y, direction);
      } else {
        box(shot.x - camera - direction * 10, shot.y - 2, 11, 4, '#e79a71');
        circle(shot.x - camera, shot.y, 6, '#ffdc80');
      }
    }

    let sample = trail.length - 1;
    for (const [index, friend] of party.entries()) {
      const targetDistance = trailDistance - (index + 1) * 23;
      while (sample > 0 && trail[sample].distance > targetDistance) sample--;
      const point = trail[sample];
      person(point.x - camera, point.y, point.direction, friend, player.vx !== 0 && finishTime === 0);
    }
    if (immunity === 0 || Math.floor(immunity * 14) % 2 !== 1) {
      person(player.x - camera, player.y, player.direction, guests[0], player.vx !== 0 && finishTime === 0);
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
