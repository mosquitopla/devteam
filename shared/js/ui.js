/* Спільні довідники та хелпери інтерфейсу (використовуються обома сторінками). */
const STATUS_LABELS = {
  todo: 'До виконання',
  in_progress: 'В роботі',
  review: 'На перевірці',
  done: 'Готово'
};
const STATUSES = Object.keys(STATUS_LABELS);
const PRIORITY_LABELS = { low: 'Низький', medium: 'Середній', high: 'Високий' };
const TYPE_META = {
  feature:     { label: 'Нова функція', icon: '✨' },
  improvement: { label: 'Покращення',   icon: '⚡' },
  bug:         { label: 'Виправлення',  icon: '🐞' }
};
const TYPE_ORDER = ['feature', 'improvement', 'bug'];
const BUMP_META = {
  patch: { label: 'Патч',    icon: '🩹', hint: 'Лише виправлення помилок. Нічого нового для користувачів.' },
  minor: { label: 'Мінорна', icon: '✨', hint: 'Нові функції, які не ламають старі.' },
  major: { label: 'Мажорна', icon: '🚀', hint: 'Великі зміни, після яких усе працює інакше.' }
};

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function fmtDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('uk-UA', { dateStyle: 'short', timeStyle: 'short' });
}
function fmtDay(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('uk-UA', { day: 'numeric', month: 'long', year: 'numeric' });
}

/* Безпечний localStorage (може бути недоступний) */
const Pref = {
  get(k, d = '') { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* ігноруємо */ } }
};

/* Сесія розробника (хто увійшов у кабінет) */
const Session = {
  get() { return +Pref.get('dt_session', '0') || null; },
  set(id) { Pref.set('dt_session', String(id)); },
  clear() { try { localStorage.removeItem('dt_session'); } catch { /* ігноруємо */ } }
};

/* Нормалізація імені для порівняння: регістр, зайві пробіли, різні апострофи */
const normName = s => (s || '').trim().replace(/[\u2019\u02bc`]/g, "'").replace(/\s+/g, ' ').toLowerCase();

/* Тости */
function toast(msg, kind = 'info') {
  let box = document.getElementById('toasts');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toasts';
    document.body.appendChild(box);
  }
  const t = document.createElement('div');
  t.className = 'toast ' + kind;
  t.textContent = msg;
  box.appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, 4200);
}

/* Тема: світла/темна */
function initTheme(btn) {
  const apply = th => {
    document.documentElement.dataset.theme = th;
    btn.textContent = th === 'dark' ? '☀️' : '🌙';
    btn.title = th === 'dark' ? 'Світла тема' : 'Темна тема';
  };
  const saved = Pref.get('dt_theme', '') ||
    (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  apply(saved);
  btn.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    Pref.set('dt_theme', next);
    apply(next);
  });
}

/* Журнал змін, згрупований за типом: [{type,title}] → HTML */
function changelogHtml(items) {
  if (!items || !items.length) return '<div class="meta">Без змін у списку задач</div>';
  return TYPE_ORDER.map(type => {
    const list = items.filter(i => (i.type || 'feature') === type);
    if (!list.length) return '';
    return `<div class="cl-group"><div class="cl-title">${TYPE_META[type].icon} ${TYPE_META[type].label}</div>
      <ul>${list.map(i => `<li>${esc(i.title)}</li>`).join('')}</ul></div>`;
  }).join('');
}

/* Аватар із ініціалами; колір залежить від id користувача */
function avatar(name, id, size = '') {
  const letter = esc((name || '?').trim().charAt(0).toUpperCase());
  const hue = id ? (id * 67) % 360 : 220;
  return `<span class="avatar ${size}" style="--a:hsl(${hue} 55% 45%)" title="${esc(name)}">${letter}</span>`;
}

const typeBadge = t => `<span class="badge type-${t || 'feature'}">${TYPE_META[t || 'feature'].icon} ${TYPE_META[t || 'feature'].label}</span>`;
const prioBadge = p => `<span class="badge prio-${p}">${PRIORITY_LABELS[p]}</span>`;
const historyHtml = h => `<ul class="timeline">${(h || []).map(x =>
  `<li><time>${fmtDate(x.at)}</time><span>${esc(x.text)}</span></li>`).join('')}</ul>`;
