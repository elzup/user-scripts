// ==UserScript==
// @name         Query button
// @namespace    local.query.ui
// @version      0.5.0
// @description  指定ページに設定ラジオを追加してURLクエリを更新
// @match        *://*/*
// @run-at       document-start
// @grant        none
// @noframes
// @require      https://raw.githubusercontent.com/elzup/user-scripts/main/query-params-manager.js
// ==/UserScript==

;(function () {
  'use strict'

  const CONFIG = {
    debug: true,
    logLabel: 'DetailRange',
    pollInterval: 500,
    panelId: 'query-config-fab',
    panelTitle: '詳細 / 期間',
    matchPattern: /\/tags\/[^/]+\/artworks(?:\/|$)/i,
    dragHandle: { text: 'ドラッグ', title: 'ドラッグで移動' },
    reloadOnChange: true,
  }

  const SECTIONS = [
    {
      name: 'detail',
      type: 'radio',
      options: [
        { value: 'detail_on', label: '詳細あり' },
        { value: 'detail_off', label: '詳細なし', isDefault: true },
      ],
      omitDefault: true,
      fromQuery: (p) => ({
        value: p.get('order') === 'date_d' ? 'detail_on' : 'detail_off',
      }),
      toQuery: (s) => {
        const val = s.value === 'detail_on' ? 'date_d' : 'date'
        return { order: val }
      },
    },
    {
      name: 'range',
      type: 'radio',
      options: [
        { value: 'all', label: '全期間' },
        { value: '1d', label: '1日' },
        { value: '7d', label: '1週間' },
        { value: '1m', label: '1ヶ月' },
        { value: '6m', label: '6ヶ月' },
        { value: '1y', label: '1年' },
      ],
      footer: { id: 'current-scd', className: 'small' },
      fromQuery: (p) => ({
        value: p.get('scd') ? null : 'all',
        meta: { scd: p.get('scd') || null },
      }),
      computeState: (v, h) => ({
        value: v,
        meta: { scd: !v || v === 'all' ? null : h.resolveRangeScd(v) },
      }),
      toQuery: (s) => ({ scd: s.meta?.scd ?? null }),
    },
  ]

  const RANGE_MAP = { '1d': 1, '7d': 7, '1m': 30, '6m': 180, '1y': 365 }

  const dateHelpers = {
    resolveRangeScd: (key) => {
      const days = RANGE_MAP[key]
      if (!days) return null
      const d = new Date(Date.now() - days * 86400000)
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    },
  }

  if (!CONFIG.matchPattern.test(location.pathname)) return

  const log = (...args) => CONFIG.debug && console.log(`[${CONFIG.logLabel}]`, ...args)

  // QueryParamsManager のインスタンス化
  const manager = new QueryParamsManager(SECTIONS, dateHelpers)

  let panel = null

  // UI層: パネル構築
  function ensurePanel() {
    panel = document.getElementById(CONFIG.panelId)
    if (!panel) {
      insertStyle()
      panel = buildPanel()
      document.body.appendChild(panel)
      enableDrag(panel, panel.querySelector('.btn'))
      log('panel inserted')
    }
    if (!panel.dataset.bound) {
      panel.addEventListener('change', handleChange)
      panel.dataset.bound = '1'
    }
    return panel
  }

  function buildPanel() {
    const div = document.createElement('div')
    div.id = CONFIG.panelId
    div.innerHTML = `<div class="bar"><h4>${CONFIG.panelTitle}</h4><span class="btn" title="${CONFIG.dragHandle.title}">${CONFIG.dragHandle.text}</span></div>`

    SECTIONS.forEach((sec) => {
      if (sec.type !== 'radio') return
      const group = document.createElement('div')
      group.className = 'group'
      const row = document.createElement('div')
      row.className = 'row'

      sec.options.forEach((opt) => {
        const lbl = document.createElement('label')
        const inp = document.createElement('input')
        inp.type = 'radio'
        inp.name = sec.name
        inp.value = opt.value
        if (opt.title) inp.title = opt.title
        lbl.appendChild(inp)
        lbl.append(opt.label)
        row.appendChild(lbl)
      })
      group.appendChild(row)

      if (sec.footer) {
        const ft = document.createElement('div')
        ft.className = sec.footer.className || ''
        ft.id = sec.footer.id
        if (sec.footer.text) ft.textContent = sec.footer.text
        group.appendChild(ft)
      }
      div.appendChild(group)
    })
    return div
  }

  // UI層: 状態をUIに反映
  function applyState(state) {
    SECTIONS.forEach((sec) => {
      if (sec.type !== 'radio') return
      const st = state[sec.name] || { value: null }
      panel.querySelectorAll(`input[name="${sec.name}"]`).forEach((inp) => {
        inp.checked = st.value != null && inp.value === st.value
      })
    })
  }

  // UI層: カスタムレンダリング (onRender)
  function renderSections(state) {
    SECTIONS.forEach((sec) => {
      if (sec.name === 'range') {
        const el = panel.querySelector('#current-scd')
        if (el) {
          const s = state[sec.name] || { meta: {} }
          el.textContent = s.meta?.scd
            ? `開始日(scd): ${s.meta.scd}`
            : '開始日(scd): なし（全期間）'
        }
      }
    })
  }

  // UI層: 入力変更ハンドラ
  function handleChange() {
    const inputs = {}
    SECTIONS.forEach((sec) => {
      if (sec.type === 'radio') {
        const sel = panel.querySelector(`input[name="${sec.name}"]:checked`)
        inputs[sec.name] = sel ? sel.value : null
      }
    })
    manager.computeStates(inputs)
  }

  // Manager のイベント購読
  manager.on('change', (state) => {
    applyState(state)
    renderSections(state)
  })

  manager.on('urlUpdate', (url) => {
    if (CONFIG.reloadOnChange) {
      log('navigate ->', url)
      location.assign(url)
    }
  })

  // URL同期からの初期化
  function syncFromURL() {
    ensurePanel()
    manager.syncFromURL()
  }

  // URL変更を監視してリロードなしで同期
  function handleChange() {
    const inputs = {}
    SECTIONS.forEach((sec) => {
      if (sec.type === 'radio') {
        const sel = panel.querySelector(`input[name="${sec.name}"]:checked`)
        inputs[sec.name] = sel ? sel.value : null
      }
    })
    manager.computeStates(inputs)
    const updates = manager.generateQueryUpdates()
    manager.updateURL(updates)
  }

  function startWatchers() {
    setInterval(() => {
      if (location.href === manager.lastHref) return
      manager.lastHref = location.href
      log('url changed')
      ensurePanel()
      syncFromURL()
    }, CONFIG.pollInterval)

    new MutationObserver(() => {
      if (!document.getElementById(CONFIG.panelId) && document.body) {
        log('reinsert')
        ensurePanel()
        syncFromURL()
      }
    }).observe(document.documentElement, { childList: true, subtree: true })
  }

  function enableDrag(box, handle) {
    if (!handle) return
    let startX, startY, startRight, startBottom, dragging = false

    handle.addEventListener('pointerdown', (e) => {
      dragging = true
      handle.setPointerCapture(e.pointerId)
      startX = e.clientX
      startY = e.clientY
      const rect = box.getBoundingClientRect()
      startRight = window.innerWidth - rect.right
      startBottom = window.innerHeight - rect.bottom
    })

    handle.addEventListener('pointermove', (e) => {
      if (!dragging) return
      box.style.right = Math.max(8, startRight - (e.clientX - startX)) + 'px'
      box.style.bottom = Math.max(8, startBottom - (e.clientY - startY)) + 'px'
    })

    const release = () => { dragging = false }
    handle.addEventListener('pointerup', release)
    handle.addEventListener('pointercancel', release)
  }

  function insertStyle() {
    if (document.getElementById(`style-${CONFIG.panelId}`)) return
    const style = document.createElement('style')
    style.id = `style-${CONFIG.panelId}`
    style.textContent = `
      #${CONFIG.panelId}{position:fixed;right:16px;bottom:16px;z-index:2147483647;
        background:rgba(32,32,32,.92);color:#fff;border-radius:12px;padding:12px 14px;
        font:14px/1.4 system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial;
        box-shadow:0 6px 24px rgba(0,0,0,.25);backdrop-filter:blur(6px);max-width:300px}
      #${CONFIG.panelId} h4{margin:0 0 6px;font-size:13px;font-weight:600;color:#b9cdfb}
      #${CONFIG.panelId} .group{margin-top:8px}
      #${CONFIG.panelId} label{margin-right:10px;white-space:nowrap;cursor:pointer}
      #${CONFIG.panelId} input[type=radio]{margin-right:4px;vertical-align:middle}
      #${CONFIG.panelId} .row{display:flex;flex-wrap:wrap;gap:8px 12px}
      #${CONFIG.panelId} .small{font-size:12px;opacity:.75;margin-top:6px}
      #${CONFIG.panelId} .bar{display:flex;justify-content:space-between;align-items:center;gap:10px}
      #${CONFIG.panelId} .btn{cursor:grab;padding:2px 8px;border:1px solid rgba(255,255,255,.15);border-radius:8px}
    `
    ;(document.head || document.documentElement).appendChild(style)
  }

  const start = () => {
    ensurePanel()
    syncFromURL()
    startWatchers()
  }

  if (document.body) start()
  else document.addEventListener('DOMContentLoaded', start, { once: true })
})()
