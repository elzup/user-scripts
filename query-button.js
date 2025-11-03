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
    return new FloatingQueryPanel(userConfig)
  }

  class FloatingQueryPanel {
    constructor(userConfig) {
      const defaultPanel = {
        id: 'query-panel',
        title: 'Filters',
        dragHandleText: 'Drag',
        dragHandleTitle: 'Drag to move',
        styles: '',
      }

      const defaults = {
        logLabel: 'QueryPanel',
        match: () => true,
        pollInterval: 500,
        panel: defaultPanel,
        sections: [],
        stateFromQuery: () => ({}),
        stateFromInputs: (inputs) => ({ ...inputs }),
        computeUpdates: () => ({}),
        renderState: () => {},
      }

      const merged = {
        ...defaults,
        ...(userConfig || {}),
      }

      merged.panel = { ...defaultPanel, ...(userConfig?.panel || {}) }
      merged.sections = Array.isArray(userConfig?.sections)
        ? userConfig.sections.slice()
        : defaults.sections

      this.config = merged
      this.log = createLogger(merged.logLabel)
      this.panelNode = null
      this.lastHref = location.href
      this.intervalId = null
      this.observer = null
      this.handlePanelChange = this.handlePanelChange.bind(this)
    }

    boot() {
      if (!this.config.match(location)) {
        this.log('not target', location.pathname)
        return
      }

      const start = () => {
        this.mount()
        this.startObservers()
      }

      if (document.body) start()
      else document.addEventListener('DOMContentLoaded', start, { once: true })
    }

    mount() {
      const node = this.ensurePanel()
      if (node) this.syncFromURL()
    }

    ensurePanel() {
      const existing = document.getElementById(this.config.panel.id)
      if (existing) {
        this.panelNode = existing
        return existing
      }
      if (!document.body) return null

      ensureStyle(
        this.config.panel.id,
        defaultPanelCSS(this.config.panel.id) + (this.config.panel.styles || '')
      )

      const node = buildPanelElement(this.config, this.log)
      enableDrag(node, node.querySelector('.btn'))
      node.addEventListener('change', this.handlePanelChange)
      document.body.appendChild(node)
      this.panelNode = node
      this.log('panel inserted')
      return node
    }

    startObservers() {
      if (this.intervalId == null) {
        this.intervalId = window.setInterval(() => {
          if (location.href !== this.lastHref) {
            this.lastHref = location.href
            this.log('url changed')
            this.syncFromURL()
          }
        }, this.config.pollInterval)
      }

      if (!this.observer) {
        this.observer = new MutationObserver(() => {
          if (!document.getElementById(this.config.panel.id) && document.body) {
            this.log('reinsert')
            this.panelNode = null
            this.mount()
          }
        })

        this.observer.observe(document.documentElement, {
          childList: true,
          subtree: true,
        })
      }
    }

    handlePanelChange() {
      const node =
        this.panelNode || document.getElementById(this.config.panel.id)
      if (!node) return

      const inputs = readInputs(node, this.config.sections)
      const stateInputs = this.config.stateFromInputs({ ...inputs })
      const state = stateInputs || inputs
      this.config.renderState(node, state)
      const updates = this.config.computeUpdates(state) || {}
      this.applyQueryUpdates(updates)
    }

    syncFromURL() {
      const node =
        this.panelNode || document.getElementById(this.config.panel.id)
      if (!node) return

      const params = new URLSearchParams(location.search)
      const state = this.config.stateFromQuery(params) || {}
      applyState(node, state, this.config.sections)
      this.config.renderState(node, state)
    }

    applyQueryUpdates(updates) {
      const url = new URL(location.href)
      for (const [key, value] of Object.entries(updates)) {
        if (value == null || value === '') url.searchParams.delete(key)
        else url.searchParams.set(key, value)
      }
      const next = url.toString()
      this.log('navigate ->', next)
      location.assign(next)
    }
  }

  function createLogger(label) {
    return (...args) => DEBUG && console.log(`[${label}]`, ...args)
  }

  function ensureStyle(id, css) {
    const styleId = `style-${id}`
    if (document.getElementById(styleId)) return
    const style = document.createElement('style')
    style.id = styleId
    style.textContent = css
    ;(document.head || document.documentElement).appendChild(style)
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

  function buildPanelElement(config, log) {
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
      const group = buildSection(section, log)
      if (group) node.appendChild(group)
    })

    return node
  }

  function buildSection(section, log) {
    if (section.type === 'radio') {
      return buildRadioSection(section)
    }
    log('unsupported section type', section.type)
    return null
  }

  function buildRadioSection(section) {
    const group = document.createElement('div')
    group.className = 'group'

    const row = document.createElement('div')
    row.className = 'row'

    section.options.forEach((option) => {
      row.appendChild(buildRadioOption(section.name, option))
    })

    group.appendChild(row)

    if (section.footer) {
      const footer = document.createElement('div')
      footer.className = section.footer.className || ''
      footer.id = section.footer.id
      if (section.footer.text) footer.textContent = section.footer.text
      group.appendChild(footer)
    }

    return group
  }

  function buildRadioOption(name, option) {
    const label = document.createElement('label')
    const input = document.createElement('input')
    input.type = 'radio'
    input.name = name
    input.value = option.value
    if (option.title) input.title = option.title
    label.appendChild(input)
    label.append(document.createTextNode(option.label))
    return label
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
    let startX = 0
    let startY = 0
    let startRight = 16
    let startBottom = 16
    let dragging = false

    handle.addEventListener('pointerdown', (event) => {
      dragging = true
      handle.setPointerCapture(event.pointerId)
      startX = event.clientX
      startY = event.clientY
      const rect = box.getBoundingClientRect()
      startRight = window.innerWidth - rect.right
      startBottom = window.innerHeight - rect.bottom
    })

    handle.addEventListener('pointermove', (event) => {
      if (!dragging) return
      const deltaX = event.clientX - startX
      const deltaY = event.clientY - startY
      box.style.right = Math.max(8, startRight - deltaX) + 'px'
      box.style.bottom = Math.max(8, startBottom - deltaY) + 'px'
    })

    const release = () => {
      dragging = false
    }
    handle.addEventListener('pointerup', release)
    handle.addEventListener('pointercancel', release)
  }
})()
