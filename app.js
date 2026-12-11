import { guests, signs, games, slotMisses } from './data.js';
import { mountPlatformer } from './platformer.js';
import { QRCode, errorCorrection } from './assets/qr-code.js';

const byId = id => document.getElementById(id);
const format = new Intl.NumberFormat('ru');
const storageKey = 'dasha-birthday-quest-v1';
const maxSpins = 10;
const winChance = 0.12;
const upgrades = [
  { id: 'tap', name: 'Кудрявый турбонаддув', icon: '↗', effect: '+1 за тап', costs: [12, 26, 55, 100, 160] },
  { id: 'auto', name: 'Хохма на холостых', icon: '⏱', effect: '+1 в секунду', costs: [25, 60, 115, 195, 300] },
];

function loadProgress() {
  const initial = { balance: 0, total: 0, levels: { tap: 0, auto: 0 }, completed: [], guesses: {}, spins: 0, lastMiss: null };
  try {
    return { ...initial, ...JSON.parse(localStorage.getItem(storageKey)) };
  } catch {
    return initial;
  }
}

const progress = loadProgress();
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
  const nextGame = games.find(game => progress.total < game.threshold);
  const completed = progress.completed.length;
  byId('ticket-count').textContent = `Билеты ${completed} / ${games.length}`;
  byId('balance').textContent = format.format(progress.balance);
  byId('tap-rate').textContent = `+${1 + progress.levels.tap} за тап`;
  byId('progress-label').textContent = nextGame ? `До игры «${nextGame.title}»` : 'Все игры открыты';
  byId('progress-value').textContent = nextGame ? `${format.format(progress.total)} / ${nextGame.threshold}` : '✓';
  byId('progress').max = nextGame?.threshold ?? games.at(-1).threshold;
  byId('progress').value = progress.total;
  byId('complete').hidden = completed !== games.length;

  for (const upgrade of upgrades) {
    const level = progress.levels[upgrade.id];
    const cost = upgrade.costs[level];
    const button = byId(`buy-${upgrade.id}`);
    button.disabled = cost === undefined || progress.balance < cost;
    button.textContent = cost === undefined ? 'Макс.' : `${cost} ✦`;
    button.setAttribute('aria-label', cost === undefined
      ? `${upgrade.name}. Максимальный уровень`
      : `${upgrade.name}. Купить за ${cost} хохм`);
    byId(`level-${upgrade.id}`).textContent = `Ур. ${level}/${upgrade.costs.length} · ${upgrade.effect}`;
  }

  for (const game of games) {
    const button = byId(`open-${game.id}`);
    const hasTicket = progress.completed.includes(game.id);
    button.disabled = progress.total < game.threshold && !hasTicket;
    button.textContent = hasTicket ? 'Показать билет' : button.disabled ? `Откроется на ${game.threshold} ✦` : 'Играть →';
    button.setAttribute('aria-label', `${game.title}. ${button.textContent}`);
  }
}

function finish(game) {
  if (!progress.completed.includes(game.id)) {
    progress.completed.push(game.id);
    save();
  }
  renderDashboard();
  showTicket(game);
}

function ticketUrl(game) {
  const url = new URL('./', location.href);
  url.searchParams.set('ticket', game.id);
  return url;
}

function showTicket(game) {
  const number = games.indexOf(game) + 1;
  byId('dialog-title').textContent = `Билет № ${number}`;
  content.innerHTML = `
    <div class="player-ticket">
      <p>Покажи этот QR-код ведущему. Он скажет, какой подарок тебя ждёт!</p>
      <canvas class="qr" role="img" aria-label="QR-код билета"></canvas>
      <a class="ticket-link" target="_blank" rel="noopener">Открыть билет</a>
    </div>`;
  const url = ticketUrl(game);
  content.querySelector('a').href = url;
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
    <p>Обойди гостей, узнай день и месяц рождения каждого и выбери их знаки. Себя тоже посчитай!</p>
    <form id="zodiac-form">
      <div class="guest-grid"></div>
      <p class="feedback" role="status"></p>
      <button class="primary" type="submit">Проверить знаки</button>
    </form>`;

  const grid = content.querySelector('.guest-grid');
  for (const [index, guest] of guests.entries()) {
    const card = document.createElement('label');
    card.className = 'guest';
    card.innerHTML = '<span class="avatar" aria-hidden="true"></span><span class="guest-name"></span><select></select>';
    const avatar = card.querySelector('.avatar');
    avatar.textContent = guest.name.slice(0, 1).toUpperCase();
    if (guest.photo) {
      const photo = document.createElement('img');
      photo.alt = '';
      photo.addEventListener('load', () => avatar.replaceChildren(photo), { once: true });
      photo.src = guest.photo;
    }
    card.querySelector('.guest-name').textContent = guest.name;
    const select = card.querySelector('select');
    select.name = String(index);
    select.append(new Option('Выбери знак', ''), ...signs.map(sign => new Option(sign, sign)));
    select.value = progress.guesses[index] ?? '';
    select.addEventListener('change', () => {
      progress.guesses[index] = select.value;
      save();
      card.classList.remove('wrong');
      select.removeAttribute('aria-invalid');
      content.querySelector('.feedback').textContent = '';
    });
    grid.append(card);
  }

  content.querySelector('form').addEventListener('submit', event => {
    event.preventDefault();
    const fields = [...grid.querySelectorAll('select')];
    let firstWrong;
    let correct = 0;
    for (const [index, field] of fields.entries()) {
      const matches = field.value === guests[index].sign;
      field.closest('.guest').classList.toggle('wrong', !matches);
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
      content.querySelector('.feedback').textContent = `Верно ${correct} из ${guests.length}. Проверь выделенные карточки.`;
      firstWrong.focus();
    }
  });
}

function showSlots(game) {
  content.innerHTML = `
    <p>Поймай три подарка подряд. Попытки бесплатные, выигрыш выпадет максимум за десять прокрутов.</p>
    <div class="reels" aria-hidden="true"><span></span><span></span><span></span></div>
    <p class="feedback" role="status"></p>
    <button class="primary spin" type="button">Крутить</button>`;
  const reels = content.querySelector('.reels');
  const button = content.querySelector('button');
  const feedback = content.querySelector('.feedback');
  const showSymbols = symbols => [...reels.children].forEach((reel, index) => {
    reel.textContent = symbols[index];
  });
  const showLastRoll = () => {
    const miss = slotMisses[progress.lastMiss];
    showSymbols(miss?.symbols ?? ['⭐', '🍒', '🔔']);
    const attempts = `Прокруты ${progress.spins} / ${maxSpins}`;
    feedback.textContent = miss ? `${miss.message} ${attempts}` : attempts;
  };

  let spinTimer;
  let animationTimer;
  disposeGame = () => {
    clearTimeout(spinTimer);
    clearInterval(animationTimer);
  };
  showLastRoll();

  button.addEventListener('click', () => {
    if (progress.completed.includes(game.id)) {
      showTicket(game);
      return;
    }
    button.disabled = true;
    progress.spins++;
    const won = progress.spins >= maxSpins || Math.random() < winChance;
    if (won) {
      progress.completed.push(game.id);
    } else {
      progress.lastMiss = Math.floor(Math.random() * slotMisses.length);
    }
    save();
    renderDashboard();
    feedback.textContent = 'Барабаны крутятся…';
    reels.classList.add('spinning');
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reducedMotion) {
      animationTimer = setInterval(() => showSymbols(slotMisses[Math.floor(Math.random() * slotMisses.length)].symbols), 100);
    }
    spinTimer = setTimeout(() => {
      clearInterval(animationTimer);
      reels.classList.remove('spinning');
      if (won) {
        showSymbols(['🎁', '🎁', '🎁']);
        feedback.textContent = 'Три подарка! Билет открыт.';
        button.disabled = false;
        button.textContent = 'Показать билет';
      } else {
        showLastRoll();
        button.disabled = false;
      }
    }, reducedMotion ? 150 : 760);
  });
}

function openGame(game) {
  disposeGame?.();
  disposeGame = undefined;
  byId('dialog-title').textContent = game.title;

  if (progress.completed.includes(game.id)) {
    showTicket(game);
  } else if (game.id === 'zodiac') {
    showZodiac(game);
  } else if (game.id === 'slots') {
    showSlots(game);
  } else {
    disposeGame = mountPlatformer(content, guests, () => finish(game));
  }

  dialog.showModal();
  dialog.scrollTop = 0;
}

function mountDashboard() {
  byId('upgrades').innerHTML = upgrades.map(upgrade => `
    <div class="upgrade">
      <div class="upgrade-icon" aria-hidden="true">${upgrade.icon}</div>
      <div><h3>${upgrade.name}</h3><small id="level-${upgrade.id}"></small></div>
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
      save();
      renderDashboard();
    });
  }
  for (const game of games) {
    byId(`open-${game.id}`).addEventListener('click', () => openGame(game));
  }

  byId('tap').addEventListener('click', () => {
    earn(1 + progress.levels.tap);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const effect = document.createElement('span');
    effect.className = 'tap-float';
    effect.textContent = `+${1 + progress.levels.tap}`;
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
    if (!document.hidden && progress.levels.auto > 0) earn(progress.levels.auto);
  }, 1000);
  renderDashboard();
}

const ticket = new URLSearchParams(location.search).get('ticket');
if (ticket !== null) showHostTicket(ticket);
else mountDashboard();
