const width = 400;
const height = 254;
const worldWidth = 1610;
const ground = [
  { x: 0, y: 216, w: 300 }, { x: 355, y: 216, w: 275 },
  { x: 690, y: 216, w: 260 }, { x: 1010, y: 216, w: 275 },
  { x: 1345, y: 216, w: 265 },
];
const ledges = [
  { x: 140, y: 164, w: 88 }, { x: 477, y: 155, w: 88 },
  { x: 786, y: 163, w: 88 }, { x: 1108, y: 155, w: 90 },
];
const friendSpots = [
  [85, 195], [184, 143], [267, 195], [410, 195], [522, 134],
  [746, 195], [830, 142], [914, 195], [1152, 134], [1240, 195],
  [1446, 195],
];
const colors = ['#f7a9d0', '#e7f783', '#b7a2ff', '#9ae7d3'];
const keyActions = new Map([
  ['ArrowLeft', 'left'], ['ArrowRight', 'right'], ['ArrowUp', 'jump'], ['Space', 'jump'],
]);

export function mountPlatformer(container, guests, onWin) {
  container.innerHTML = `
    <p>Собери всех друзей и доберись до флажка. Прыгай на полки и через провалы.</p>
    <div class="platform-status"><strong class="friend-count"></strong><span class="platform-note" role="status"></span></div>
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
  const friends = friendSpots.map(([x, y], index) => ({
    x, y, name: guests[index + 1].name, color: colors[index % colors.length], collected: false,
  }));
  const surfaces = [...ground, ...ledges];
  const player = { x: 24, y: 186, w: 22, h: 30, vx: 0, vy: 0, grounded: true, direction: 1 };
  const held = new Map();
  let jumpBuffer = 0;
  let coyoteTime = 0;
  let collected = 0;
  let camera = 0;
  let frame;
  let previousTime;
  let checkpoint = 0;
  count.textContent = `Друзья 0 / ${friends.length}`;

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

  function update(dt) {
    const actions = [...held.values()];
    const move = Number(actions.includes('right')) - Number(actions.includes('left'));
    player.vx = move * 174;
    if (move) player.direction = move;

    coyoteTime = player.grounded ? 0.085 : Math.max(0, coyoteTime - dt);
    if (jumpBuffer > 0 && coyoteTime > 0) {
      player.vy = -361;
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
      const landing = surfaces.filter(surface =>
        player.x + player.w > surface.x && player.x < surface.x + surface.w &&
        previousBottom <= surface.y && player.y + player.h >= surface.y
      ).sort((a, b) => a.y - b.y)[0];
      if (landing) {
        player.y = landing.y - player.h;
        player.vy = 0;
        player.grounded = true;
        if (landing.y === 216) checkpoint = ground.indexOf(landing);
      }
    }

    if (player.y > height + 26) {
      player.x = ground[checkpoint].x + 24;
      player.y = 186;
      player.vy = 0;
      player.grounded = true;
      note.textContent = 'Попробуй ещё раз!';
    }

    for (const friend of friends) {
      if (friend.collected || Math.abs(player.x + player.w / 2 - friend.x) > 22 ||
          Math.abs(player.y + player.h / 2 - friend.y) > 24) continue;
      friend.collected = true;
      collected++;
      count.textContent = `Друзья ${collected} / ${friends.length}`;
      note.textContent = collected === friends.length ? 'Все в сборе!' : `${friend.name} в команде!`;
    }

    camera = Math.min(worldWidth - width, Math.max(0, player.x - width * 0.37));
    if (player.x >= 1515) {
      if (collected === friends.length) {
        stop();
        onWin();
        return false;
      }
      note.textContent = 'Собери оставшихся друзей.';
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

  function draw() {
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, '#242039');
    sky.addColorStop(1, '#61456a');
    box(0, 0, width, height, sky);
    circle(318 - camera * 0.045, 61, 32, '#f7a9d0');
    for (let i = 0; i < 21; i++) {
      const x = (i * 67 + 450 - camera * 0.14) % width;
      box(x, 19 + (i * 41) % 107, 2, 2, '#fbdbeb');
    }
    for (let i = 0; i < 16; i++) {
      const x = i * 52 - camera * 0.24;
      const roof = 125 + (i * 17) % 62;
      box(x, roof, 45, height - roof, '#3b3051');
      box(x + 11, roof + 14, 5, 7, '#987797');
      box(x + 26, roof + 14, 5, 7, '#987797');
    }
    for (const surface of surfaces) {
      const x = surface.x - camera;
      box(x, surface.y, surface.w, surface.y === 216 ? 38 : 9, '#322447');
      box(x, surface.y, surface.w, 4, '#c2aaff');
    }

    const flag = 1536 - camera;
    box(flag, 151, 4, 65, '#f9eff7');
    box(flag + 4, 151, 33, 20, '#e7f783');
    box(flag + 12, 157, 7, 7, '#282433');
    box(flag + 19, 164, 7, 7, '#282433');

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

    const x = player.x - camera;
    const { y, direction } = player;
    box(x + 4, y + 20, 5, 10, '#f6b4ce');
    box(x + 14, y + 20, 5, 10, '#f6b4ce');
    box(x + 1, y + 13, 21, 11, '#e7f783');
    circle(x + 12, y + 9, 8, '#f8bc9e');
    for (let offset = 0; offset < 4; offset++) {
      circle(x + 6 + offset * 4, y + 4, 4, '#33243a');
    }
    box(x + 10 + 4 * direction, y + 8, 2, 2, '#282433');
  }

  function tick(time) {
    const dt = Math.min((time - (previousTime ?? time)) / 1000, 1 / 30);
    previousTime = time;
    if (!update(dt)) return;
    draw();
    frame = requestAnimationFrame(tick);
  }

  draw();
  frame = requestAnimationFrame(tick);
  return stop;
}
