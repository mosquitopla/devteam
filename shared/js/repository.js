/**
 * ПАТЕРН №1: REPOSITORY
 * Інкапсулює всю роботу з json-server (fetch/REST) в одному класі.
 * Решта коду не знає про URL, заголовки чи формат запитів —
 * вона викликає лише getAll / create / update / remove.
 */
const API_URL = 'https://github.com/mosquitopla/devteam.git';

class Repository {
  constructor(resource) {
    this.url = `${API_URL}/${resource}`;
  }

  async _request(url, options) {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json' },
      ...options
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.status === 204 ? null : res.json();
  }

  getAll()        { return this._request(`${this.url}?_sort=id&_order=desc`); }
  getById(id)     { return this._request(`${this.url}/${id}`); }
  create(data)    { return this._request(this.url, { method: 'POST', body: JSON.stringify(data) }); }
  update(id, data){ return this._request(`${this.url}/${id}`, { method: 'PATCH', body: JSON.stringify(data) }); }
  remove(id)      { return this._request(`${this.url}/${id}`, { method: 'DELETE' }); }
}
