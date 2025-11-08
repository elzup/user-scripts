/**
 * Query Params Manager
 * URLクエリパラメータと状態を同期する軽量ライブラリ
 *
 * @version 1.0.0
 * @license MIT
 * @description 状態管理とURL同期のみに責務を絞った設計
 */

class QueryParamsManager {
  constructor(sections, helpers = {}) {
    this.sections = sections
    this.helpers = helpers
    this.state = {}
    this.listeners = { change: [], urlUpdate: [] }
    this.lastHref = location.href
  }

  /**
   * URLから状態を読み取る
   */
  syncFromURL() {
    const params = new URLSearchParams(location.search)
    this.sections.forEach((sec) => {
      const read = sec.fromQuery
        ? sec.fromQuery(params, this.helpers, this.state[sec.name])
        : { value: null }
      this.state[sec.name] = this.normalizeState(read)
    })
    this.emit('change', this.state)
  }

  /**
   * 入力値から状態を計算
   */
  computeStates(inputs) {
    this.sections.forEach((sec) => {
      const curr = this.state[sec.name]
      const comp = sec.computeState
        ? sec.computeState(inputs[sec.name], this.helpers, curr)
        : { value: inputs[sec.name] }
      if (comp !== undefined) {
        this.state[sec.name] = this.normalizeState(comp)
      }
    })
    this.emit('change', this.state)
  }

  /**
   * 状態からURLクエリパラメータを生成
   */
  generateQueryUpdates() {
    const updates = {}
    this.sections.forEach((sec) => {
      if (!sec.toQuery) return
      const upd = sec.toQuery(this.state[sec.name], this.helpers, this.state)
      if (upd && typeof upd === 'object') {
        Object.entries(upd).forEach(([key, val]) => {
          // omitDefault が true で isDefault なオプションの場合は null に
          if (sec.omitDefault && val != null) {
            const defaultOpt = sec.options?.find((o) => o.isDefault)
            if (
              defaultOpt &&
              this.state[sec.name]?.value === defaultOpt.value
            ) {
              updates[key] = null
              return
            }
          }
          updates[key] = val
        })
      }
    })
    return updates
  }

  /**
   * URLを更新（リロードなし）
   */
  updateURL(updates) {
    const url = new URL(location.href)
    let changed = false

    Object.entries(updates).forEach(([key, val]) => {
      if (val == null || val === '') {
        if (url.searchParams.has(key)) {
          changed = true
          url.searchParams.delete(key)
        }
      } else {
        const next = String(val)
        if (url.searchParams.get(key) !== next) {
          changed = true
          url.searchParams.set(key, next)
        }
      }
    })

    if (changed) {
      this.emit('urlUpdate', url.toString())
      return url.toString()
    }
    return null
  }

  /**
   * 状態の正規化
   */
  normalizeState(s) {
    if (s == null) return { value: null, meta: {} }
    if (typeof s !== 'object') return { value: s, meta: {} }
    return {
      value: 'value' in s ? s.value : null,
      meta: s.meta && typeof s.meta === 'object' ? s.meta : {},
    }
  }

  /**
   * イベントリスナーを登録
   * @param {string} event - 'change' or 'urlUpdate'
   * @param {Function} callback
   */
  on(event, callback) {
    if (this.listeners[event]) {
      this.listeners[event].push(callback)
    }
  }

  /**
   * イベントを発火
   */
  emit(event, data) {
    if (this.listeners[event]) {
      this.listeners[event].forEach((cb) => cb(data))
    }
  }

  /**
   * 現在の状態を取得
   */
  getState(name) {
    return name ? this.state[name] : this.state
  }
}

// Export
if (typeof module !== 'undefined' && module.exports) {
  module.exports = QueryParamsManager
}
if (typeof window !== 'undefined') {
  window.QueryParamsManager = QueryParamsManager
}
