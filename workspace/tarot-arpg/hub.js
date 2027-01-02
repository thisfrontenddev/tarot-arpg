// Section tabs for the hub. The hash keeps the open section on reload and
// makes each section linkable (#arcana, #prototypes, ...).
(() => {
  const tabs = [...document.querySelectorAll('.rail-nav [role="tab"]')]
  const pages = tabs.map(tab => document.getElementById(tab.dataset.page))
  const scroller = document.querySelector('.pages')

  function show(id, focus) {
    const index = Math.max(0, tabs.findIndex(tab => tab.dataset.page === id))
    tabs.forEach((tab, i) => {
      const on = i === index
      tab.setAttribute('aria-selected', String(on))
      tab.tabIndex = on ? 0 : -1
      pages[i].hidden = !on
    })
    if (focus) tabs[index].focus()
    scroller.scrollTo(0, 0)
    window.scrollTo(0, 0)
    const next = `#${tabs[index].dataset.page}`
    if (location.hash !== next) history.replaceState(null, '', next)
  }

  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => show(tab.dataset.page))
    tab.addEventListener('keydown', event => {
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key]
      if (event.key === 'Home') { event.preventDefault(); show(tabs[0].dataset.page, true) }
      else if (event.key === 'End') { event.preventDefault(); show(tabs.at(-1).dataset.page, true) }
      else if (step) { event.preventDefault(); show(tabs[(i + step + tabs.length) % tabs.length].dataset.page, true) }
    })
  })
  document.querySelectorAll('[data-go]').forEach(button => button.addEventListener('click', () => show(button.dataset.go)))
  document.querySelector('.brand').addEventListener('click', event => { event.preventDefault(); show('overview') })
  window.addEventListener('hashchange', () => show(location.hash.slice(1)))
  show(location.hash.slice(1))
})()
