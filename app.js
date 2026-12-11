import { mountSound, playSound } from './sound.js';
import { guests, signs, games, slotMisses } from './data.js';
import { mountPlatformer } from './platformer.js';
import { QRCode, errorCorrection } from './assets/qr-code.js';

const byId = id => document.getElementById(id);
const format = new Intl.NumberFormat('ru');
const storageKey = 'dasha-birthday-quest-v1';
const maxSpins = 10;
const winChance = 0.12;
const upgrades = [
  { id: 'tap', name: 'Кудрявый турбонаддув', icon: '↗', unit: 'за тап', rates: [1, 2, 4, 7, 11, 16], costs: [35, 140, 480, 1250, 2800] }, // 35, 140, 480, 1250, 2800
  { id: 'auto', name: 'Хохма на холостых', icon: '⏱', unit: 'в секунду', rates: [0, 1, 3, 6, 11, 18], costs: [85, 320, 950, 2300, 4800] },
];

function loadProgress() {
  const initial = { balance: 0, total: 0, levels: { tap: 0, auto: 0 }, completed: [], guesses: {}, spins: 0, lastMiss: null, platformStage: 0 };
  try {
    return { ...initial, ...JSON.parse(localStorage.getItem(storageKey)) };
  } catch {
    return initial;
  }
}

const progress = loadProgress();
const tapRate = () => upgrades[0].rates[progress.levels.tap];
const autoRate = () => upgrades[1].rates[progress.levels.auto];
const dialog = byId('game-dialog');
const content = byId('dialog-content');
let disposeGame;

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(progress));
  } catch {
    // The quest can still run in memory if storage is disabled.
  }
}

function earn(amount) {
  progress.balance += amount;
  progress.total += amount;
  save();
  renderDashboard();
}

function renderDashboard() {
  const nextGame = games.find(game => progress.total < game.threshold && !progress.completed.includes(game.id));
  const completed = progress.completed.length;
  byId('ticket-count').textContent = `Билеты ${completed} / ${games.length}`;
  byId('balance').textContent = format.format(progress.balance);
  byId('tap-rate').textContent = `+${tapRate()} за тап`;
  byId('progress-label').textContent = nextGame ? `До игры «${nextGame.title}»` : 'Все игры открыты';
  byId('progress-value').textContent = nextGame ? `${format.format(progress.total)} / ${format.format(nextGame.threshold)}` : '✓';
  byId('progress').max = nextGame?.threshold ?? games.at(-1).threshold;
  byId('progress').value = progress.total;
  byId('complete').hidden = completed !== games.length;

  for (const upgrade of upgrades) {
    const level = progress.levels[upgrade.id];
    const cost = upgrade.costs[level];
    const button = byId(`buy-${upgrade.id}`);
    button.disabled = cost === undefined || progress.balance < cost;
    button.textContent = cost === undefined ? 'Макс.' : `${format.format(cost)} ✦`;
    button.setAttribute('aria-label', cost === undefined
      ? `${upgrade.name}. Максимальный уровень`
      : `${upgrade.name}. Купить за ${cost} хохм`);
    const rate = upgrade.rates[level];
    const nextRate = upgrade.rates[level + 1];
    byId(`level-${upgrade.id}`).textContent = `Ур. ${level}/${upgrade.costs.length} · +${rate} ${upgrade.unit}`;
    byId(`effect-${upgrade.id}`).textContent = nextRate === undefined
      ? 'Максимальный уровень'
      : `Дальше +${nextRate} ${upgrade.unit}`;
  }

  for (const game of games) {
    const button = byId(`open-${game.id}`);
    const hasTicket = progress.completed.includes(game.id);
    button.disabled = progress.total < game.threshold && !hasTicket;
    button.textContent = hasTicket ? 'Показать билет' : button.disabled ? `Откроется на ${format.format(game.threshold)} ✦` : 'Играть →';
    button.setAttribute('aria-label', `${game.title}. ${button.textContent}`);
  }
}

function finish(game) {
  if (!progress.completed.includes(game.id)) {
    progress.completed.push(game.id);
    save();
  }
  renderDashboard();
  showTicket(game, true);
}

function ticketUrl(game) {
  const url = new URL('./', location.href);
  url.searchParams.set('ticket', game.id);
  return url;
}

function celebrate() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const overlay = document.createElement('div');
  overlay.className = 'fireworks';
  overlay.setAttribute('aria-hidden', 'true');
  const colors = ['#ffaad5', '#f9dc83', '#c4a9ff', '#91f2db', '#f7f4a5'];
  [[22, 29], [78, 36], [51, 21]].forEach(([x, y], burst) => {
    for (let index = 0; index < 16; index++) {
      const spark = document.createElement('i');
      const angle = index * Math.PI / 8;
      const radius = 44 + (index % 4) * 15;
      spark.style.cssText = `left:${x}%;top:${y}%;--x:${Math.cos(angle) * radius}px;--y:${Math.sin(angle) * radius}px;--spark:${colors[index % colors.length]};animation-delay:${burst * 145}ms`;
      overlay.append(spark);
    }
  });
  content.append(overlay);
  setTimeout(() => overlay.remove(), 1550);
}

function showTicket(game, fresh = false) {
  const number = games.indexOf(game) + 1;
  byId('dialog-title').textContent = `Билет № ${number}`;
  content.innerHTML = `
    <div class="player-ticket">
      <div class="ticket-emblem" aria-hidden="true">✦ 🎁 ✦</div>
      <h3>${fresh ? 'Ура, билет твой!' : 'Твой билет на подарок'}</h3>
      <p>Ты прошла игру «${game.title}»! Покажи QR-код ведущему.</p>
      <canvas class="qr" role="img" aria-label="QR-код билета"></canvas>
    </div>`;
  const url = ticketUrl(game);
  const qr = new QRCode(-1, errorCorrection.M);
  qr.addData(url.href);
  qr.make();
  const canvas = content.querySelector('canvas');
  const modules = qr.getModuleCount();
  const quietZone = 4;
  const scale = 8;
  canvas.width = canvas.height = (modules + quietZone * 2) * scale;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#111';
  for (let row = 0; row < modules; row++) {
    for (let col = 0; col < modules; col++) {
      if (qr.isDark(row, col)) {
        ctx.fillRect((col + quietZone) * scale, (row + quietZone) * scale, scale, scale);
      }
    }
  }
  if (dialog.open) {
    dialog.scrollTop = 0;
    byId('dialog-title').focus();
  }
  if (fresh) {
    playSound('ticket');
    celebrate();
  }
}

function showHostTicket(id) {
  const game = games.find(entry => entry.id === id);
  const host = byId('host');
  byId('quest').hidden = true;
  host.hidden = false;
  if (!game) {
    host.innerHTML = '<section class="card host-ticket"><h1>Билет не найден</h1><a href="./">Вернуться в квест</a></section>';
    return;
  }
  const number = games.indexOf(game) + 1;
  document.title = `Билет № ${number} · Хохма-квест`;
  host.innerHTML = `
    <section class="card host-ticket">
      <div class="eyebrow">Билет № ${number} · Для ведущего</div>
      <div class="host-icon" aria-hidden="true">${game.icon}</div>
      <h1>${game.gift}</h1>
      <p>Даша прошла игру «${game.title}». Выдай ей этот подарок!</p>
    </section>`;
}

function showZodiac(game) {
  content.innerHTML = `
    <header class="zodiac-hero">
      <div class="zodiac-orbit" aria-hidden="true"><span>☾</span></div>
      <div>
        <h3>Созвездие гостей</h3>
        <p>Обойди гостей, узнай день и месяц рождения каждого и выбери знак. Себя тоже посчитай!</p>
      </div>
    </header>
    <div class="zodiac-summary">
      <label for="zodiac-progress">Знаки гостей</label>
      <strong class="zodiac-count"></strong>
      <progress id="zodiac-progress" max="${guests.length}" aria-label="Выбрано знаков"></progress>
    </div>
    <form id="zodiac-form">
      <div class="guest-grid"></div>
      <p class="feedback" role="status"></p>
      <button class="primary" type="submit">Проверить знаки</button>
    </form>`;

  const grid = content.querySelector('.guest-grid');
  const count = content.querySelector('.zodiac-count');
  const meter = content.querySelector('#zodiac-progress');
  const feedback = content.querySelector('.feedback');
  const ready = guests.every(guest => signs.includes(guest.sign));
  const submit = content.querySelector('[type="submit"]');
  submit.disabled = !ready;
  if (!ready) feedback.textContent = 'Проверка будет доступна, когда организатор добавит знаки гостей.';
  function updateZodiacProgress() {
    const selected = guests.filter(guest => signs.includes(progress.guesses[guest.name])).length;
    count.textContent = `${selected} из ${guests.length} выбрано`;
    meter.value = selected;
  }

  for (const [index, guest] of guests.entries()) {
    const card = document.createElement('label');
    card.className = 'guest';
    card.innerHTML = '<span class="guest-portrait" aria-hidden="true"><span class="avatar"></span><span class="guest-state"></span></span><span class="guest-name"></span><select></select>';
    const avatar = card.querySelector('.avatar');
    avatar.textContent = guest.name.slice(0, 1).toUpperCase();
    if (guest.photo) {
      const photo = document.createElement('img');
      photo.alt = '';
      photo.style.objectPosition = guest.photoFocus ?? 'center';
      photo.addEventListener('load', () => {
        avatar.replaceChildren(photo);
        avatar.classList.add('has-photo');
      }, { once: true });
      photo.src = guest.photo;
    }
    card.dataset.tone = String(index % 4);
    card.querySelector('.guest-name').textContent = guest.name;
    const select = card.querySelector('select');
    select.name = String(index);
    select.append(new Option('Выбери знак', ''), ...signs.map(sign => new Option(sign, sign)));
    select.value = progress.guesses[guest.name] ?? '';
    const marker = card.querySelector('.guest-state');
    marker.textContent = select.value ? '✓' : '✧';
    select.addEventListener('change', () => {
      progress.guesses[guest.name] = select.value;
      save();
      card.classList.remove('wrong', 'correct');
      marker.textContent = select.value ? '✓' : '✧';
      updateZodiacProgress();
      select.removeAttribute('aria-invalid');
      if (ready) feedback.textContent = '';
    });
    grid.append(card);
  }

  updateZodiacProgress();
  content.querySelector('form').addEventListener('submit', event => {
    event.preventDefault();
    if (!ready) return;
    const fields = [...grid.querySelectorAll('select')];
    let firstWrong;
    let correct = 0;
    for (const [index, field] of fields.entries()) {
      const matches = field.value === guests[index].sign;
      const card = field.closest('.guest');
      card.classList.toggle('wrong', !matches);
      card.classList.toggle('correct', matches);
      card.querySelector('.guest-state').textContent = matches ? '✓' : '!';
      if (matches) {
        correct++;
        field.removeAttribute('aria-invalid');
      } else {
        field.setAttribute('aria-invalid', 'true');
        firstWrong ??= field;
      }
    }
    if (correct === guests.length) {
      finish(game);
    } else {
      feedback.textContent = `Верно ${correct} из ${guests.length}. Проверь выделенные карточки.`;
      playSound('wrong');
      firstWrong.focus();
    }
  });
}

function showSlots(game) {
  content.innerHTML = `
    <section class="slot-machine" aria-label="Игровой автомат">
      <div class="slot-marquee">
        <span aria-hidden="true">✦</span><h3>Три в ряд</h3><span aria-hidden="true">✦</span>
      </div>
      <div class="slot-body">
        <div class="slot-panel">
          <div class="slot-payline"><span>🎁 🎁 🎁</span><span>Выигрыш</span></div>
          <div class="reels" aria-hidden="true"><span></span><span></span><span></span></div>
          <div class="slot-screen">
            <p class="feedback" role="status"></p>
          </div>
        </div>
        <div class="slot-control">
          <div class="slot-track">
            <button type="button" class="slot-lever" aria-label="Потянуть рычаг">
              <span class="slot-knob" aria-hidden="true">↓</span>
            </button>
          </div>
          <p class="slot-hint">Потяни<br>вниз</p>
        </div>
      </div>
    </section>
    <button class="primary slot-ticket" type="button" hidden>Показать билет</button>`;

  const reels = content.querySelector('.reels');
  const reelWindows = [...reels.children];
  const lever = content.querySelector('.slot-lever');
  const ticketButton = content.querySelector('.slot-ticket');
  const feedback = content.querySelector('.feedback');
  const machine = content.querySelector('.slot-machine');
  const symbols = ['🍒', '🍋', '⭐', '🔔', '🎁'];
  const winSymbols = ['🎁', '🎁', '🎁'];
  let spinTimer;
  let animationTimer;
  let drag;

  function showResult(result, message) {
    reelWindows.forEach((reel, index) => {
      reel.textContent = result[index];
    });
    feedback.textContent = message;
  }

  function resetLever() {
    drag = undefined;
    lever.classList.remove('dragging');
    lever.style.removeProperty('--pull');
  }

  function spin() {
    if (lever.disabled || progress.completed.includes(game.id)) return;
    lever.disabled = true;
    playSound('lever');
    progress.spins++;
    const won = progress.spins >= maxSpins || Math.random() < winChance;
    if (won) {
      progress.completed.push(game.id);
    } else {
      progress.lastMiss = Math.floor(Math.random() * slotMisses.length);
    }
    save();
    renderDashboard();

    const miss = slotMisses[progress.lastMiss];
    const result = won ? winSymbols : miss.symbols;
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const started = performance.now();
    const stops = [600, 850, 1100];
    feedback.textContent = 'Барабаны крутятся…';
    machine.classList.add('spinning');
    let stopped = 0;
    animationTimer = setInterval(() => {
      const elapsed = performance.now() - started;
      if (stopped < 2 && elapsed >= stops[stopped]) {
        playSound('reelStop');
        stopped++;
      } else if (elapsed < stops.at(-1)) {
        playSound('reelSpin');
      }
      reelWindows.forEach((reel, index) => {
        if (elapsed >= stops[index]) reel.textContent = result[index];
        else if (!reducedMotion) reel.textContent = symbols[(Math.floor(elapsed / 75) + index * 2) % symbols.length];
      });
    }, 75);
    spinTimer = setTimeout(() => {
      clearInterval(animationTimer);
      machine.classList.remove('spinning');
      machine.classList.toggle('jackpot', won);
      showResult(result, won ? 'Три подарка! Билет открыт.' : miss.message);
      lever.disabled = won;
      playSound('reelStop');
      if (won) playSound('jackpot');
      if (won) {
        celebrate();
        ticketButton.hidden = false;
        ticketButton.focus();
      } else {
        lever.focus();
      }
    }, stops.at(-1));
  }

  lever.addEventListener('pointerdown', event => {
    if (drag || event.button !== 0 || lever.disabled) return;
    drag = { id: event.pointerId, start: event.clientY };
    lever.setPointerCapture(event.pointerId);
    lever.classList.add('dragging');
  });
  lever.addEventListener('pointermove', event => {
    if (event.pointerId !== drag?.id) return;
    const distance = Math.max(0, Math.min(64, event.clientY - drag.start));
    lever.style.setProperty('--pull', `${distance}px`);
  });
  lever.addEventListener('pointerup', event => {
    if (event.pointerId !== drag?.id) return;
    const pulled = event.clientY - drag.start >= 38;
    resetLever();
    if (pulled) spin();
  });
  lever.addEventListener('lostpointercapture', event => {
    if (event.pointerId === drag?.id) resetLever();
  });
  lever.addEventListener('click', event => {
    if (event.detail === 0) spin();
  });
  ticketButton.addEventListener('click', () => showTicket(game, true));

  disposeGame = () => {
    clearTimeout(spinTimer);
    clearInterval(animationTimer);
  };
  const lastMiss = slotMisses[progress.lastMiss];
  showResult(lastMiss?.symbols ?? ['⭐', '🍒', '🔔'], lastMiss?.message ?? 'Потяни рычаг, чтобы начать.');
}

function openGame(game) {
  disposeGame?.();
  disposeGame = undefined;
  byId('dialog-title').textContent = game.title;
  dialog.dataset.game = game.id;

  if (progress.completed.includes(game.id)) {
    showTicket(game);
  } else if (game.id === 'zodiac') {
    showZodiac(game);
  } else if (game.id === 'slots') {
    showSlots(game);
  } else {
    disposeGame = mountPlatformer(content, guests, progress.platformStage, stage => {
      progress.platformStage = stage;
      save();
    }, () => finish(game));
  }

  dialog.showModal();
  dialog.scrollTop = 0;
}

function mountDashboard() {
  mountSound();
  byId('upgrades').innerHTML = upgrades.map(upgrade => `
    <div class="upgrade">
      <div class="upgrade-icon" aria-hidden="true">${upgrade.icon}</div>
      <div><h3>${upgrade.name}</h3><small id="level-${upgrade.id}"></small><small class="next-effect" id="effect-${upgrade.id}"></small></div>
      <button type="button" id="buy-${upgrade.id}"></button>
    </div>`).join('');

  byId('games').innerHTML = games.map(game => `
    <article class="card game ${game.id}">
      <span class="game-icon" aria-hidden="true">${game.icon}</span>
      <h3>${game.title}</h3>
      <p>${game.description}</p>
      <button type="button" id="open-${game.id}"></button>
    </article>`).join('');

  for (const upgrade of upgrades) {
    byId(`buy-${upgrade.id}`).addEventListener('click', () => {
      const cost = upgrade.costs[progress.levels[upgrade.id]];
      if (cost === undefined || progress.balance < cost) return;
      progress.balance -= cost;
      progress.levels[upgrade.id]++;
      playSound('upgrade');
      save();
      renderDashboard();
    });
  }
  for (const game of games) {
    byId(`open-${game.id}`).addEventListener('click', () => openGame(game));
  }

  byId('tap').addEventListener('click', () => {
    playSound('tap');
    earn(tapRate());
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const effect = document.createElement('span');
    effect.className = 'tap-float';
    effect.textContent = `+${tapRate()}`;
    effect.setAttribute('aria-hidden', 'true');
    byId('tap').after(effect);
    effect.addEventListener('animationend', () => effect.remove(), { once: true });
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    disposeGame?.();
    disposeGame = undefined;
  });
  setInterval(() => {
    if (!document.hidden && autoRate() > 0) earn(autoRate());
  }, 1000);
  renderDashboard();
}

const ticket = new URLSearchParams(location.search).get('ticket');
if (ticket !== null) showHostTicket(ticket);
else mountDashboard();
