export const guests = [
  // Стрелец по предварительной дате 9 декабря. Уточнить перед праздником.
  { name: 'Даша', sign: 'Стрелец', photo: './assets/guests/dasha.jpg', photoFocus: '46% 51%',
    appearance: { hair: '#3b2d29', shirt: '#34323c', hairStyle: 'waves', accessory: 'mic' } },
  { name: 'Аделина', sign: 'Рыбы', photo: './assets/guests/adelina.jpg', photoFocus: '56% 35%',
    appearance: { hair: '#80553c', shirt: '#f3db9d', hairStyle: 'long' } },
  { name: 'Аделла', sign: 'Козерог', photo: './assets/guests/adella.jpg', photoFocus: '51% 28%',
    appearance: { hair: '#332526', shirt: '#dddfea', hairStyle: 'long', detail: 'checks', accent: '#242635' } },
  { name: 'Азалия', sign: 'Водолей', photo: './assets/guests/azaliya.jpg', photoFocus: '45% 40%',
    appearance: { hair: '#48322f', shirt: '#e8b6c2', hairStyle: 'waves' } },
  { name: 'Виолетта', sign: 'Овен', photo: './assets/guests/violetta.jpg', photoFocus: '72% 36%',
    appearance: { hair: '#a45b3f', shirt: '#4d5149', hairStyle: 'long' } },
  { name: 'Геля', sign: 'Козерог', photo: './assets/guests/gelya.jpg', photoFocus: '64% 46%',
    appearance: { hair: '#433934', shirt: '#efc63a', hairStyle: 'bob', detail: 'sleeves', accessory: 'glasses', frames: '#b7546c', accent: '#e6bf83' } },
  { name: 'Глеб', sign: 'Лев', photo: './assets/guests/gleb.jpg', photoFocus: '62% 44%',
    appearance: { hair: '#493528', shirt: '#27394a', hairStyle: 'short' } },
  { name: 'Даня', sign: 'Водолей', photo: './assets/guests/danya.jpg', photoFocus: '54% 38%',
    appearance: { hair: '#76523d', shirt: '#252932', hairStyle: 'short', detail: 'sleeves', accessory: 'bouquet', accent: '#efbf32' } },
  { name: 'Инга', sign: 'Телец', photo: './assets/guests/inga.jpg', photoFocus: '49% 30%',
    appearance: { hair: '#dabe82', shirt: '#253449', hairStyle: 'long', detail: 'collar', accent: '#f0e7da' } },
  { name: 'Лиза', sign: 'Скорпион', photo: './assets/guests/liza.jpg', photoFocus: '44% 29%',
    appearance: { hair: '#70343a', shirt: '#28252e', hairStyle: 'bob', accessory: 'glasses' } },
  { name: 'Рудя', sign: 'Близнецы', photo: './assets/guests/rudya.jpg', photoFocus: '50% 39%',
    appearance: { hair: '#634831', shirt: '#28252c', hairStyle: 'short', accessory: 'beanie', accent: '#9d3846' } },
  { name: 'Юля', sign: 'Лев', photo: './assets/guests/yulya.jpg', photoFocus: '67% 66%',
    appearance: { hair: '#302a29', shirt: '#d4c5ab', hairStyle: 'long' } },
];

export const signs = [
  'Овен', 'Телец', 'Близнецы', 'Рак', 'Лев', 'Дева', 'Весы',
  'Скорпион', 'Стрелец', 'Козерог', 'Водолей', 'Рыбы',
];

export const games = [
  { id: 'zodiac', title: 'Зодиак', icon: '♐', threshold: 450, gift: 'Венерина мухоловка', description: 'Узнай дни рождения гостей и угадай их знаки.' },
  { id: 'slots', title: 'Игровой автомат', icon: '🎰', threshold: 2200, gift: 'Новогодняя игрушка', description: 'Крути барабаны до выигрышной комбинации.' },
  { id: 'platformer', title: 'Все на праздник', icon: '🎈', threshold: 7000, gift: 'Набор для глинтвейна', description: 'Собери друзей и приведи их на день рождения.' },
];

export const slotMisses = [
  { symbols: ['🍋', '🍒', '🍋'], message: 'Почти получилось.' },
  { symbols: ['⭐', '🍋', '⭐'], message: 'Так держать!' },
  { symbols: ['🍒', '⭐', '🍋'], message: 'Барабаны разминаются.' },
  { symbols: ['🔔', '🍒', '🔔'], message: 'Вперёд, лохушка!' },
  { symbols: ['🎁', '⭐', '🎁'], message: 'Два из трёх. Кудрявая, давай ещё!' },
  { symbols: ['🍒', '🔔', '⭐'], message: 'Ну же, Жигуль, заводись!' },
  { symbols: ['⭐', '🎁', '🍋'], message: 'Вот-вот повезёт!' },
];
