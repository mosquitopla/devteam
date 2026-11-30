/**
 * ПАТЕРН №2: OBSERVER (Спостерігач)
 * Subject зберігає список підписників і сповіщає їх про зміни.
 * TaskStore (store.js) успадковує Subject, а сторінки підписуються через
 * store.subscribe(fn). Сповіщення йде ЛИШЕ коли дані справді змінилися,
 * тому інтерфейс не «смикається» при кожному опитуванні сервера.
 */
class Subject {
  constructor() {
    this._observers = new Set();
  }

  subscribe(fn) {
    this._observers.add(fn);
    return () => this._observers.delete(fn); // функція відписки
  }

  /** event: { type: 'change' } або { type: 'error', message } */
  notify(data, event = { type: 'change' }) {
    this._observers.forEach(fn => fn(data, event));
  }
}
