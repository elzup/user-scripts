// ==UserScript==
// @name         Query button
// @namespace    local.query.ui
// @version      0.3.0
// @description  指定ページにAI切替と期間ラジオを追加してURLクエリを更新
// @match        *://*/*
// @run-at       document-start
// @grant        none
// @noframes
// ==/UserScript==

;(function () {
  'use strict'
  const DEBUG = true
  const log = (...a) => DEBUG && console.log('[QueryPanel]', ...a)

  const script = createQueryPanelScript({
    logLabel: 'QueryPanel',
    match: (loc) => /\/tags\/[^/]+\/artworks(?:\/|$)/i.test(loc.pathname),
    panel: {
      id: 'query-ai-range-fab',
      title: '詳細 / 期間',
      dragHandleText: 'ドラッグ',
      dragHandleTitle: 'ドラッグで移動',
    },
    sections: [
      {
        name: 'detail',
        type: 'radio',
        options: [
          { value: 'detail_on', label: '詳細あり' },
          { value: 'detail_off', label: '詳細なし' },
        ],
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
        footer: {
          id: 'current-scd',
          className: 'small',
        },
      },
    ],
    stateFromQuery(params) {
      const scd = params.get('scd') || null
      return {
        detail: params.get('ai_type') === '1' ? 'detail_on' : 'detail_off',
        range: scd ? null : 'all',
        scd,
      }
    },
    stateFromInputs(inputs) {
      const range = inputs.range
      return {
        ...inputs,
        scd: !range || range === 'all' ? null : resolveRangeScd(range),
      }
    },
    computeUpdates(state) {
      return {
        ai_type: state.detail === 'detail_on' ? '1' : null,
        scd: state.scd,
      }
    },
    renderState(panel, state) {
      const summary = panel.querySelector('#current-scd')
      if (summary) {
        summary.textContent = state.scd
          ? `開始日(scd): ${state.scd}`
          : '開始日(scd): なし（全期間）'
      }
    },
  })

  script.boot()

  function resolveRangeScd(key) {
    const now = new Date()
    switch (key) {
      case '1d':
        return fmt(addDays(now, -1))
      case '7d':
        return fmt(addDays(now, -7))
      case '1m':
        return fmt(addMonthsSafe(now, -1))
      case '6m':
        return fmt(addMonthsSafe(now, -6))
      case '1y':
        return fmt(addMonthsSafe(now, -12))
      default:
        return null
    }
  }

  function fmt(d) {
    const z = (n) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`
  }

  function addDays(d, n) {
    const x = new Date(d)
    x.setDate(x.getDate() + n)
    return x
  }

  function addMonthsSafe(d, n) {
    const y = d.getFullYear()
    const m = d.getMonth()
    const day = d.getDate()
    const end = new Date(y, m + n + 1, 0)
    return new Date(
      end.getFullYear(),
      end.getMonth(),
      Math.min(day, end.getDate())
    )
  }

  function createQueryPanelScript(userConfig) {
    const defaultPanel = {
      id: 'query-panel',
      title: 'Filters',
      dragHandleText: 'Drag',
      dragHandleTitle: 'Drag to move',
      styles: '',
    }
    const config = {
      match: () => true,
      panel: defaultPanel,
      sections: [],
      pollInterval: 500,
      stateFromQuery: () => ({}),
      stateFromInputs: (inputs) => inputs,
      computeUpdates: () => ({}),
      renderState: () => {},
      ...userConfig,
      panel: { ...defaultPanel, ...(userConfig?.panel || {}) },
    }

    let panelNode = null
    let lastHref = location.href

    function boot() {
      if (!config.match(location)) {
        log('not target', location.pathname)
        return
      }

      const start = () => {
        panelNode = ensurePanel()
        syncFromURL()
      }

      if (document.body) start()
      else document.addEventListener('DOMContentLoaded', start, { once: true })

      setInterval(() => {
        if (location.href !== lastHref) {
          lastHref = location.href
          log('url changed')
          syncFromURL()
        }
      }, config.pollInterval)

      const mo = new MutationObserver(() => {
        if (!document.getElementById(config.panel.id) && document.body) {
          log('reinsert')
          panelNode = null
          start()
        }
      })
      mo.observe(document.documentElement, { childList: true, subtree: true })

      return { disconnect: () => mo.disconnect() }
    }

    function ensurePanel() {
      let node = document.getElementById(config.panel.id)
      if (node) {
        panelNode = node
        return node
      }
      if (!document.body) return null

      ensureStyle(
        config.panel.id,
        defaultPanelCSS(config.panel.id) + config.panel.styles
      )

      node = buildPanelElement(config)
      panelNode = node
      document.body.appendChild(node)
      enableDrag(node, node.querySelector('.btn'))
      node.addEventListener('change', handleChange)
      log('panel inserted')
      return node
    }

    function handleChange() {
      const node = panelNode || document.getElementById(config.panel.id)
      if (!node) return
      const inputs = readInputs(node, config.sections)
      const state = config.stateFromInputs(inputs) || inputs
      config.renderState(node, state || {})
      const updates = config.computeUpdates(state || {})
      bulkSetQuery(updates)
    }

    function syncFromURL() {
      const node = panelNode || document.getElementById(config.panel.id)
      if (!node) return
      const params = getQuery()
      const state = config.stateFromQuery(params) || {}
      applyState(node, state, config.sections)
      config.renderState(node, state)
    }

    return { boot, syncFromURL }
  }

  function defaultPanelCSS(id) {
    return `
      #${id}{position:fixed;right:16px;bottom:16px;z-index:2147483647;
        background:rgba(32,32,32,.92);color:#fff;border-radius:12px;padding:12px 14px;
        font:14px/1.4 system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial;
        box-shadow:0 6px 24px rgba(0,0,0,.25);backdrop-filter:blur(6px);max-width:300px}
      #${id} h4{margin:0 0 6px;font-size:13px;font-weight:600;color:#b9cdfb}
      #${id} .group{margin-top:8px}
      #${id} label{margin-right:10px;white-space:nowrap;cursor:pointer}
      #${id} input[type=radio]{margin-right:4px;vertical-align:middle}
      #${id} .row{display:flex;flex-wrap:wrap;gap:8px 12px}
      #${id} .small{font-size:12px;opacity:.75;margin-top:6px}
      #${id} .bar{display:flex;justify-content:space-between;align-items:center;gap:10px}
      #${id} .btn{cursor:grab;padding:2px 8px;border:1px solid rgba(255,255,255,.15);border-radius:8px}
    `
  }

  function ensureStyle(id, css) {
    const styleId = `style-${id}`
    if (document.getElementById(styleId)) return
    const s = document.createElement('style')
    s.id = styleId
    s.textContent = css
    ;(document.head || document.documentElement).appendChild(s)
  }

  function buildPanelElement(config) {
    const node = document.createElement('div')
    node.id = config.panel.id

    const bar = document.createElement('div')
    bar.className = 'bar'
    const title = document.createElement('h4')
    title.textContent = config.panel.title
    const handle = document.createElement('span')
    handle.className = 'btn'
    handle.textContent = config.panel.dragHandleText
    handle.title = config.panel.dragHandleTitle
    bar.appendChild(title)
    bar.appendChild(handle)
    node.appendChild(bar)

    config.sections.forEach((section) => {
      const group = document.createElement('div')
      group.className = 'group'

      const row = document.createElement('div')
      row.className = 'row'

      if (section.type === 'radio') {
        section.options.forEach((option) => {
          const label = document.createElement('label')
          const input = document.createElement('input')
          input.type = 'radio'
          input.name = section.name
          input.value = option.value
          if (option.title) input.title = option.title
          label.appendChild(input)
          label.append(document.createTextNode(option.label))
          row.appendChild(label)
        })
      } else {
        log('unsupported section type', section.type)
      }

      group.appendChild(row)

      if (section.footer) {
        const footer = document.createElement('div')
        footer.className = section.footer.className || ''
        footer.id = section.footer.id
        if (section.footer.text) footer.textContent = section.footer.text
        group.appendChild(footer)
      }

      node.appendChild(group)
    })

    return node
  }

  function readInputs(node, sections) {
    return sections.reduce((acc, section) => {
      if (section.type === 'radio') {
        acc[section.name] =
          node.querySelector(`input[name="${section.name}"]:checked`)?.value ||
          null
      }
      return acc
    }, {})
  }

  function applyState(node, state, sections) {
    const safeState = state || {}
    sections.forEach((section) => {
      if (section.type === 'radio') {
        const value = safeState[section.name] ?? null
        node
          .querySelectorAll(`input[name="${section.name}"]`)
          .forEach((input) => {
            input.checked = value != null && input.value === value
          })
      }
    })
  }

  function enableDrag(box, handle) {
    if (!handle) return
    let sx = 0
    let sy = 0
    let ox = 16
    let oy = 16
    let dragging = false

    handle.addEventListener('pointerdown', (e) => {
      dragging = true
      handle.setPointerCapture(e.pointerId)
      sx = e.clientX
      sy = e.clientY
      const rect = box.getBoundingClientRect()
      ox = window.innerWidth - rect.right
      oy = window.innerHeight - rect.bottom
    })

    handle.addEventListener('pointermove', (e) => {
      if (!dragging) return
      const dx = e.clientX - sx
      const dy = e.clientY - sy
      box.style.right = Math.max(8, ox - dx) + 'px'
      box.style.bottom = Math.max(8, oy - dy) + 'px'
    })

    const release = () => {
      dragging = false
    }
    handle.addEventListener('pointerup', release)
    handle.addEventListener('pointercancel', release)
  }

  function bulkSetQuery(updates) {
    const url = new URL(location.href)
    for (const [key, value] of Object.entries(updates)) {
      if (value == null || value === '') url.searchParams.delete(key)
      else url.searchParams.set(key, value)
    }
    const next = url.toString()
    log('navigate ->', next)
    location.assign(next)
  }

  function getQuery() {
    return new URLSearchParams(location.search)
  }
})()
