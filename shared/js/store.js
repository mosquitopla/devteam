/**
 * Сховище задач, версій і користувачів: бізнес-логіка + два патерни.
 *  - Repository: tasksRepo / versionsRepo / usersRepo (доступ до даних)
 *  - Observer:   TaskStore extends Subject (сповіщення інтерфейсу)
 */

/* Семантичне версіонування: MAJOR.MINOR.PATCH */
const Semver = {
  parse(name) {
    const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(name || '');
    return m ? [+m[1], +m[2], +m[3]] : [0, 0, 0];
  },
  format: parts => 'v' + parts.join('.'),
  compare(a, b) {
    const x = this.parse(a), y = this.parse(b);
    for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
    return 0;
  },
  bump(name, kind) {
    const [major, minor, patch] = this.parse(name);
    if (kind === 'major') return this.format([major + 1, 0, 0]);
    if (kind === 'minor') return this.format([major, minor + 1, 0]);
    return this.format([major, minor, patch + 1]);
  }
};

class TaskStore extends Subject {
  constructor() {
    super();
    this.tasksRepo = new Repository('tasks');
    this.versionsRepo = new Repository('versions');
    this.usersRepo = new Repository('users');
    this.state = { tasks: [], versions: [], users: [], error: null };
    this._sig = '';
    this.loaded = false;   // чи вже було хоча б одне успішне завантаження
  }

  /* ---------- читання ---------- */
  get currentVersion() {
    const names = this.state.versions.map(v => v.name).sort((a, b) => Semver.compare(a, b));
    return names.length ? names[names.length - 1] : 'v0.0.0';
  }

  nextVersion(bump) { return Semver.bump(this.currentVersion, bump); }

  userById(id) { return this.state.users.find(u => u.id === id); }

  /** Ім'я виконавця: з актуального списку, а якщо людину видалено — зі збереженого знімка */
  assigneeName(t) { return this.userById(t.assigneeId)?.name || t.assigneeName || '—'; }

  /** Задачі розробника, що ще не випущені в релізі */
  activeTasksOf(userId) {
    return this.state.tasks.filter(t => t.assigneeId === userId && !t.version);
  }

  /** Задачі зі статусом «Готово», які ще не потрапили у версію */
  readyForRelease() {
    return this.state.tasks.filter(t => t.status === 'done' && !t.version);
  }

  /* ---------- завантаження ---------- */
  async load() {
    let next;
    try {
      const [tasks, versions, users] = await Promise.all([
        this.tasksRepo.getAll(), this.versionsRepo.getAll(), this.usersRepo.getAll()
      ]);
      users.sort((a, b) => a.name.localeCompare(b.name, 'uk'));
      next = { tasks, versions, users, error: null };
      this.loaded = true;
    } catch (e) {
      next = { ...this.state, error: 'Немає зв’язку з API. Запустіть: npm run api' };
    }
    // Сповіщаємо спостерігачів ЛИШЕ якщо дані справді змінилися
    const sig = JSON.stringify(next);
    if (sig !== this._sig) {
      this._sig = sig;
      this.state = next;
      this.notify(this.state);
    }
  }

  startPolling(ms = 3000) {
    this.load();
    setInterval(() => this.load(), ms);
  }

  /* ---------- внутрішні хелпери ---------- */
  _commit() {
    this._sig = JSON.stringify(this.state);
    this.notify(this.state);
  }

  _fail(e) {
    this.notify(this.state, { type: 'error', message: 'Помилка збереження: ' + e.message });
  }

  _log(task, text) {
    return [...(task.history || []), { at: new Date().toISOString(), text }];
  }

  /** Оптимістичне оновлення: інтерфейс реагує миттєво, сервер підтверджує потім */
  async _updateTask(id, makePatch) {
    const t = this.state.tasks.find(x => x.id === id);
    if (!t) return;
    const patch = makePatch(t);
    if (!patch) return;
    Object.assign(t, patch);
    this._commit();
    try { await this.tasksRepo.update(id, patch); } catch (e) { this._fail(e); }
    await this.load();
  }

  /* ================= ЗАДАЧІ (тімлід) ================= */
  async createTask({ title, description, type, priority, assigneeId }) {
    const user = this.userById(assigneeId);
    if (!user) throw new Error('Оберіть виконавця');
    const now = new Date().toISOString();
    try {
      await this.tasksRepo.create({
        title, description, type, priority,
        assigneeId: user.id, assigneeName: user.name,
        status: 'todo', version: '', createdAt: now,
        history: [{ at: now, text: `Задачу створено тімлідом. Виконавець: ${user.name}` }]
      });
    } catch (e) { this._fail(e); }
    await this.load();
  }

  editTask(id, { title, description, type, priority, assigneeId }) {
    const user = this.userById(assigneeId);
    if (!user) throw new Error('Оберіть виконавця');
    return this._updateTask(id, t => {
      if (t.version) return null;
      const notes = [];
      if (t.assigneeId !== user.id) notes.push(`Виконавця змінено: ${this.assigneeName(t)} → ${user.name}`);
      if (t.title !== title || t.description !== description || t.type !== type || t.priority !== priority)
        notes.push('Тімлід відредагував задачу');
      let history = t.history || [];
      notes.forEach(n => { history = [...history, { at: new Date().toISOString(), text: n }]; });
      return { title, description, type, priority, assigneeId: user.id, assigneeName: user.name, history };
    });
  }

  async deleteTask(id) {
    const t = this.state.tasks.find(x => x.id === id);
    if (!t || t.version) return;
    this.state.tasks = this.state.tasks.filter(x => x.id !== id);
    this._commit();
    try { await this.tasksRepo.remove(id); } catch (e) { this._fail(e); }
    await this.load();
  }

  /** Розробник змінює статус СВОЄЇ задачі (чужі змінювати не можна) */
  setStatus(id, status, actor) {
    const task = this.state.tasks.find(x => x.id === id);
    if (task && actor && task.assigneeId !== actor.id) {
      this.notify(this.state, { type: 'error', message: 'Змінювати статус можна лише у своїх задачах' });
      return Promise.resolve();
    }
    return this._updateTask(id, t => {
      if (t.status === status || t.version || !STATUSES.includes(status)) return null;
      return {
        status,
        history: this._log(t, `Статус: ${STATUS_LABELS[t.status]} → ${STATUS_LABELS[status]}${actor ? ` (${actor.name})` : ''}`)
      };
    });
  }

  /** Тімлід повертає готову (ще не випущену) задачу на доопрацювання */
  returnToWork(id) {
    return this._updateTask(id, t => {
      if (t.version || t.status !== 'done') return null;
      return { status: 'in_progress', history: this._log(t, 'Тімлід повернув задачу на доопрацювання') };
    });
  }

  /* ================= РЕЛІЗ ================= */
  /**
   * Випуск версії: тімлід обирає задачі та тип збільшення версії (patch/minor/major).
   * Назва нової версії обчислюється автоматично за семантичним версіонуванням.
   */
  async release({ bump, taskIds }) {
    const ready = this.readyForRelease();
    const tasks = taskIds.map(id => ready.find(t => t.id === id)).filter(Boolean);
    if (!['patch', 'minor', 'major'].includes(bump)) throw new Error('Оберіть тип версії');
    if (!tasks.length) throw new Error('Оберіть хоча б одну задачу');

    const name = this.nextVersion(bump);
    const now = new Date().toISOString();
    try {
      await this.versionsRepo.create({
        name, bump, state: 'released', createdAt: now, releasedAt: now,
        taskIds: tasks.map(t => t.id),
        items: tasks.map(t => ({ id: t.id, title: t.title, type: t.type || 'feature' }))
      });
      await Promise.all(tasks.map(t => this.tasksRepo.update(t.id, {
        version: name,
        history: this._log(t, `Випущено у ${name}`)
      })));
    } catch (e) { this._fail(e); }
    await this.load();
    return name;
  }

  /* ================= КОМАНДА (користувачі) ================= */
  _validateUser({ lastName, firstName, position }, exceptId = null) {
    const clean = v => (v || '').trim().replace(/\s+/g, ' ');
    lastName = clean(lastName); firstName = clean(firstName);
    if (!lastName) throw new Error('Вкажіть прізвище');
    if (!firstName) throw new Error('Вкажіть ім\u2019я');
    const name = `${lastName} ${firstName}`;
    const dup = this.state.users.some(u => u.id !== exceptId && normName(u.name) === normName(name));
    if (dup) throw new Error(`Розробник «${name}» уже існує`);
    return { lastName, firstName, name, position: clean(position) };
  }

  async addUser(data) {
    const user = this._validateUser(data);
    try { await this.usersRepo.create(user); } catch (e) { this._fail(e); }
    await this.load();
    return user;
  }

  async editUser(id, data) {
    const user = this._validateUser(data, id);
    try {
      await this.usersRepo.update(id, user);
      // Оновлюємо збережене ім'я у задачах цього розробника
      await Promise.all(this.state.tasks.filter(t => t.assigneeId === id && t.assigneeName !== user.name)
        .map(t => this.tasksRepo.update(t.id, { assigneeName: user.name })));
    } catch (e) { this._fail(e); }
    await this.load();
  }

  async deleteUser(id) {
    const u = this.userById(id);
    if (!u) return;
    const active = this.activeTasksOf(id).length;
    if (active) throw new Error(`У «${u.name}» є незавершені чи невипущені задачі (${active}). Спочатку перепризначте їх іншому розробнику.`);
    try { await this.usersRepo.remove(id); } catch (e) { this._fail(e); }
    await this.load();
  }
}
