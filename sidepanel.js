// The side panel: groups the emails on the active Gmail tab by sender address.

const $ = (id) => document.getElementById(id);
const els = {
  refresh: $("refresh"),
  status: $("status"),
  search: $("search"),
  sort: $("sort"),
  list: $("list"),
  groupInGmail: $("group-in-gmail"),
};

let tabId = null; // the Gmail tab being shown
let rows = []; // emails on that tab, in Gmail's order (newest first)
const openAddresses = new Set();

const isGmail = (tab) => tab?.url?.startsWith("https://mail.google.com/");

function setStatus(text) {
  els.status.textContent = text;
}

async function loadActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!isGmail(tab)) {
    tabId = null;
    show({ rows: [] });
    setStatus("Open Gmail in this tab to see its emails grouped by sender.");
    return;
  }
  tabId = tab.id;
  try {
    show(await requestRows(tab.id));
  } catch (error) {
    console.error(error);
    setStatus("Couldn't read this Gmail tab. Reload the tab and try again.");
  }
}

async function requestRows(id) {
  try {
    return await chrome.tabs.sendMessage(id, { type: "getRows" });
  } catch {
    // Gmail was opened before the extension was installed or reloaded: add the script now.
    await chrome.scripting.insertCSS({ target: { tabId: id }, files: ["content.css"] });
    await chrome.scripting.executeScript({ target: { tabId: id }, files: ["content.js"] });
    return chrome.tabs.sendMessage(id, { type: "getRows" });
  }
}

function show(data) {
  rows = data.rows.map((row, index) => ({ ...row, index }));
  render();
  if (tabId === null) return;
  if (rows.length === 0) {
    setStatus("No emails on this page. Open a list, such as your inbox.");
  } else {
    const senders = new Set(rows.map((r) => r.address)).size;
    setStatus(`${senders} senders · ${rows.length} emails on this page`);
  }
}

function groupBySender() {
  const groups = new Map();
  for (const row of rows) {
    let group = groups.get(row.address);
    if (!group) {
      // Rows come newest first, so the first row sets the name and the recency.
      group = { address: row.address, name: row.name, newest: row.index, rows: [] };
      groups.set(row.address, group);
    }
    group.rows.push(row);
  }
  return [...groups.values()];
}

const sorters = {
  count: (a, b) => b.rows.length - a.rows.length || a.newest - b.newest,
  recent: (a, b) => a.newest - b.newest,
  name: (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
};

function render() {
  const query = els.search.value.trim().toLowerCase();
  const groups = groupBySender()
    .filter((g) => !query || g.name.toLowerCase().includes(query) || g.address.includes(query))
    .sort(sorters[els.sort.value]);

  const fragment = document.createDocumentFragment();
  for (const group of groups) fragment.append(renderGroup(group));
  if (groups.length === 0 && query) {
    const empty = document.createElement("p");
    empty.className = "empty muted";
    empty.textContent = "No senders match.";
    fragment.append(empty);
  }
  els.list.replaceChildren(fragment);
}

function renderGroup(group) {
  const details = document.createElement("details");
  details.open = openAddresses.has(group.address);
  details.addEventListener("toggle", () => {
    if (details.open) openAddresses.add(group.address);
    else openAddresses.delete(group.address);
  });

  const summary = document.createElement("summary");
  summary.append(
    span("name", group.name || "(no sender)"),
    span("count", String(group.rows.length)),
    span("address", group.address)
  );

  const list = document.createElement("ul");
  for (const row of group.rows) {
    const link = document.createElement("a");
    link.href = "#";
    link.title = row.fullDate ? `${row.subject}\n${row.fullDate}` : row.subject;
    link.append(
      span(row.unread ? "subject unread" : "subject", row.subject || "(no subject)"),
      span("date", row.date)
    );
    link.addEventListener("click", (event) => {
      event.preventDefault();
      if (tabId !== null) chrome.tabs.sendMessage(tabId, { type: "open", threadId: row.threadId });
    });
    const item = document.createElement("li");
    item.append(link);
    list.append(item);
  }

  details.append(summary, list);
  return details;
}

function span(className, text) {
  const element = document.createElement("span");
  element.className = className;
  element.textContent = text;
  return element;
}

// The Gmail tab reports its list whenever it changes.
chrome.runtime.onMessage.addListener((message, sender) => {
  if (message.type === "rows" && sender.tab?.id === tabId) show(message.data);
});

// Follow the active tab.
chrome.tabs.onActivated.addListener(loadActiveTab);
chrome.tabs.onUpdated.addListener((_id, change) => {
  if (change.url || change.status === "complete") loadActiveTab();
});

els.refresh.addEventListener("click", loadActiveTab);
els.search.addEventListener("input", render);
els.sort.addEventListener("change", () => {
  render();
  chrome.storage.local.set({ sort: els.sort.value });
});
els.groupInGmail.addEventListener("change", () => {
  chrome.storage.local.set({ groupInGmail: els.groupInGmail.checked });
});

const { sort, groupInGmail } = await chrome.storage.local.get(["sort", "groupInGmail"]);
if (sort) els.sort.value = sort;
els.groupInGmail.checked = groupInGmail ?? true;
loadActiveTab();
