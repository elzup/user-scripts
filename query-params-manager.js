/**
 * Query Params Manager
 * URLクエリパラメータと状態を同期するユーティリティ関数群
 *
 * @version 3.0.0
 * @license MIT
 * @description シンプルなキー単位の読み書き
 */

// パラメータ変更監視用
const listeners = {}
let watcherStarted = false

/**
 * URLクエリパラメータから値を読み取る
 * @param {string} key - パラメータ名
 * @param {Function} parser - (value: string|null) => any の変換関数
 * @param {string} url - デフォルトは現在のURL
 * @returns {*} 読み取った値
 */
function readParam(key, parser, url = location.href) {
  const params = new URLSearchParams(url.split('?')[1] || '')
  const value = params.get(key)
  return parser ? parser(value) : value
}

/**
 * URLクエリパラメータに値を書き込む（URL更新＋オプションでリロード）
 * @param {string} key - パラメータ名
 * @param {string|null} value - 値（null で削除）
 * @param {boolean} reload - true の場合、即座にリロード
 * @returns {string|null} 新しいURL、または変更なしの場合 null
 */
function writeParam(key, value, reload = false) {
  const url = new URL(location.href)
  let changed = false

  if (value == null || value === '') {
    if (url.searchParams.has(key)) {
      url.searchParams.delete(key)
      changed = true
    }
  } else {
    const next = String(value)
    if (url.searchParams.get(key) !== next) {
      url.searchParams.set(key, next)
      changed = true
    }
  }

  if (!changed) return null

  const newUrl = url.toString()
  if (reload) {
    location.assign(newUrl)
  } else {
    // リロードなしの場合は history.replaceState を使う
    history.replaceState(null, '', newUrl)
  }
  return newUrl
}

/**
 * 複数のクエリパラメータを一括更新
 * @param {Object} updates - { key: value }
 * @param {boolean} reload - true の場合、即座にリロード
 * @returns {string|null} 新しいURL、または変更なしの場合 null
 */
function updateParams(updates, reload = false) {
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

  if (!changed) return null

  const newUrl = url.toString()
  if (reload) {
    location.assign(newUrl)
  } else {
    // リロードなしの場合は history.replaceState を使う
    history.replaceState(null, '', newUrl)
  }
  return newUrl
}

/**
 * パラメータの変更を監視
 * @param {string} key - 監視するパラメータ名
 * @param {Function} callback - (newValue, oldValue) => void
 * @returns {Function} 監視を停止する関数
 */
function onChangeParam(key, callback) {
  if (!listeners[key]) {
    listeners[key] = []
  }
  listeners[key].push(callback)

  // 初回監視開始
  if (!watcherStarted) {
    startWatcher()
  }

  // アンサブスクライブ関数を返す
  return () => {
    const index = listeners[key].indexOf(callback)
    if (index > -1) {
      listeners[key].splice(index, 1)
    }
  }
}

/**
 * URL変更を監視してリスナーを呼び出す
 */
function startWatcher() {
  if (watcherStarted) return
  watcherStarted = true

  let prevParams = new URLSearchParams(location.search)

  const checkChanges = () => {
    const currentParams = new URLSearchParams(location.search)

    Object.keys(listeners).forEach((key) => {
      const oldValue = prevParams.get(key)
      const newValue = currentParams.get(key)

      if (oldValue !== newValue) {
        listeners[key].forEach((callback) => callback(newValue, oldValue))
      }
    })

    prevParams = currentParams
  }

  // ブラウザバック/フォワード
  window.addEventListener('popstate', checkChanges)

  // history.pushState / replaceState を監視
  const originalPushState = history.pushState
  const originalReplaceState = history.replaceState

  history.pushState = function (...args) {
    originalPushState.apply(this, args)
    checkChanges()
  }

  history.replaceState = function (...args) {
    originalReplaceState.apply(this, args)
    checkChanges()
  }
}

// Export
const QueryParamsUtils = {
  readParam,
  writeParam,
  updateParams,
  onChangeParam,
}

if (typeof module !== 'undefined' && module.exports)
  module.exports = QueryParamsUtils

if (typeof window !== 'undefined') window.QueryParamsUtils = QueryParamsUtils
