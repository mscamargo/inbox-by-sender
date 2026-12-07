// Runs inside Gmail. It groups Gmail's own email list by sender, and reports the list to the
// side panel. Gmail's HTML is undocumented, so every Gmail selector lives in SELECTORS, to fix
// in one place when Gmail changes.
//
// Gmail tracks emails by their position in the page, so the extension never moves a row: it
// reorders them only visually, with CSS `order`, and draws each sender header with CSS above
// the first email of the group (see content.css).

// Wrapped in a function so the script can be injected again into an open Gmail tab.
(() => {
  const SELECTORS = {
    row: 'div[role="main"] tr.zA', // one email or conversation in the list
    sender: "[email]", // has `email` and `name` attributes
    subject: ".bog",
    threadId: "[data-legacy-thread-id]",
    date: "td.xW span",
    unreadRowClass: "zE",
  };

  // Attributes the extension adds to Gmail's list and rows.
  const GROUPED = "data-ibs-grouped"; // on a list the extension has grouped
  const COLLAPSED = "data-ibs-collapsed"; // on every row of a collapsed group
  const FIRST = "data-ibs-first"; // on a group's first row, which shows the header; value: sender key
  const CLOSED = "data-ibs-closed"; // on the first row of a collapsed group
  const NAME = "data-ibs-name"; // header text
  const ADDRESS = "data-ibs-address"; // header text, empty when the name is the address
  const COUNT = "data-ibs-count"; // header text
  const ROW_ATTRIBUTES = [COLLAPSED, FIRST, CLOSED, NAME, ADDRESS, COUNT];

  const SORTERS = {
    count: (a, b) => b.rows.length - a.rows.length || a.newest - b.newest,
    recent: (a, b) => a.newest - b.newest,
    name: (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  };

  let settings = null; // { grouped, sort }, loaded from storage
  const collapsedSenders = new Set();

  // ---- Reading Gmail's list ----

  function senderOf(row) {
    const element = row.querySelector(SELECTORS.sender);
    return {
      address: (element?.getAttribute("email") ?? "").toLowerCase(),
      name: element?.getAttribute("name") || element?.textContent.trim() || "",
    };
  }

  function readRow(row) {
    const threadId = row.querySelector(SELECTORS.threadId)?.getAttribute("data-legacy-thread-id");
    if (!threadId) return null;
    const date = row.querySelector(SELECTORS.date);
    return {
      threadId,
      ...senderOf(row),
      subject: row.querySelector(SELECTORS.subject)?.textContent.trim() ?? "",
      date: date?.textContent.trim() ?? "",
      fullDate: date?.getAttribute("title") ?? "",
      unread: row.classList.contains(SELECTORS.unreadRowClass),
    };
  }

  // Every email list in the page. Gmail keeps hidden copies of earlier views, so this includes those.
  function allLists() {
    return [...new Set([...document.querySelectorAll(SELECTORS.row)].map((row) => row.parentElement))];
  }

  // A hidden list's offsetParent is null.
  const isVisible = (list) => list.offsetParent !== null;

  // The rows stay in Gmail's order in the page, newest first.
  const rowsOf = (list) => [...list.children].filter((el) => el.matches("tr.zA"));

  function scrapeRows() {
    const rows = [];
    for (const list of allLists().filter(isVisible)) {
      for (const row of rowsOf(list)) {
        const data = readRow(row);
        if (data) rows.push(data);
      }
    }
    return { view: location.hash, rows };
  }

  // ---- Grouping Gmail's list ----

  function groupRows(rows) {
    const groups = new Map();
    rows.forEach((row, index) => {
      const { address, name } = senderOf(row);
      let group = groups.get(address);
      if (!group) {
        // Rows are newest first: the first row sets the name and the recency.
        group = { address, name, newest: index, rows: [] };
        groups.set(address, group);
      }
      group.rows.push(row);
    });
    return [...groups.values()].sort(SORTERS[settings.sort] ?? SORTERS.count);
  }

  // Changes an attribute only if needed. A null value removes it.
  function setAttr(element, name, value) {
    if (value === null) {
      if (element.hasAttribute(name)) element.removeAttribute(name);
    } else if (element.getAttribute(name) !== value) {
      element.setAttribute(name, value);
    }
  }

  function setOrder(row, order) {
    if (row.style.order !== order) row.style.order = order;
  }

  function ungroupRow(row) {
    setOrder(row, "");
    for (const name of ROW_ATTRIBUTES) setAttr(row, name, null);
  }

  function arrange(list) {
    const rows = rowsOf(list);
    const grouped = settings.grouped && rows.length > 0;
    setAttr(list, GROUPED, grouped ? "" : null);
    if (!grouped) {
      rows.forEach(ungroupRow);
      return;
    }

    let order = 0;
    for (const group of groupRows(rows)) {
      const collapsed = collapsedSenders.has(group.address);
      group.rows.forEach((row, index) => {
        setOrder(row, String(++order));
        setAttr(row, COLLAPSED, collapsed ? "" : null);
        const first = index === 0;
        setAttr(row, FIRST, first ? group.address : null);
        setAttr(row, CLOSED, first && collapsed ? "" : null);
        setAttr(row, NAME, first ? group.name || "(no sender)" : null);
        setAttr(row, ADDRESS, first ? (group.name === group.address ? "" : group.address) : null);
        setAttr(row, COUNT, first ? String(group.rows.length) : null);
      });
    }
  }

  function toggleSender(address) {
    if (collapsedSenders.has(address)) collapsedSenders.delete(address);
    else collapsedSenders.add(address);
    arrangeAll();
  }

  // A header is drawn above its row, so a click on it lands on the row but above the row's box.
  // Catch those clicks first, so Gmail doesn't open the email.
  function headerRowAt(event) {
    const row = event.target instanceof Element ? event.target.closest(`tr[${FIRST}]`) : null;
    return row && event.clientY < row.getBoundingClientRect().top ? row : null;
  }

  for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "dblclick"]) {
    window.addEventListener(
      type,
      (event) => {
        const row = headerRowAt(event);
        if (!row) return;
        event.stopImmediatePropagation();
        event.preventDefault();
        if (type === "click") toggleSender(row.getAttribute(FIRST));
      },
      true
    );
  }

  // ---- Keeping up with Gmail ----

  const observer = new MutationObserver(onPageChange);

  function watch() {
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class"],
    });
  }

  // Runs synchronously after Gmail changes the page, before the browser paints,
  // so Gmail's ungrouped list doesn't flash on screen.
  function arrangeAll() {
    if (!settings) return;
    observer.disconnect(); // Don't react to the extension's own changes.
    try {
      for (const list of allLists()) arrange(list);
    } finally {
      if (chrome.runtime?.id) watch();
    }
  }

  function onPageChange() {
    if (!chrome.runtime?.id) {
      // The extension was reloaded or removed: put Gmail's list back and stop.
      observer.disconnect();
      if (settings) {
        settings.grouped = false;
        for (const list of allLists()) arrange(list);
      }
      return;
    }
    arrangeAll();
    schedulePanelUpdate();
  }

  // Tell the side panel when the list changes.
  let lastSent = "";
  let panelTimer;
  function schedulePanelUpdate() {
    clearTimeout(panelTimer);
    panelTimer = setTimeout(() => {
      const data = scrapeRows();
      const serialized = JSON.stringify(data);
      if (serialized === lastSent) return;
      lastSent = serialized;
      // Fails harmlessly when the side panel is closed.
      chrome.runtime.sendMessage({ type: "rows", data }).catch(() => {});
    }, 400);
  }

  // Opens a conversation from the current list, so Gmail's Back button returns to it.
  function openThread(threadId) {
    const view = location.hash.replace(/\/p\d+$/, "") || "#inbox";
    location.hash = `${view}/${threadId}`;
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.type === "getRows") sendResponse(scrapeRows());
    if (message.type === "open") openThread(message.threadId);
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !settings) return;
    if (changes.sort) settings.sort = changes.sort.newValue;
    if (changes.groupInGmail) settings.grouped = changes.groupInGmail.newValue;
    arrangeAll();
  });

  chrome.storage.local.get(["sort", "groupInGmail"]).then(({ sort, groupInGmail }) => {
    settings = { sort: sort ?? "count", grouped: groupInGmail ?? true };
    arrangeAll();
  });

  watch();
})();
