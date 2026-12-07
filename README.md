# Inbox by Sender

A Chrome extension that groups the emails on your Gmail page by sender address, in two places:

- **In Gmail itself:** each sender's emails are shown together under a header with the sender's name and count. Click a header to collapse or expand that sender.
- **In Chrome's side panel:** a separate grouped list, to compare with the in-Gmail view.

It reads the page Gmail is showing. It doesn't use the Gmail API, needs no sign-in, and never changes your mail.

## Install

It works in Chrome and other Chromium-based browsers.

1. Clone this repository, or download it as a ZIP and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the repository folder.
4. Open Gmail, then click the extension's toolbar icon to open the side panel.

## Use

- Gmail's list is grouped as soon as you open Gmail, and stays grouped as you move between pages, labels and searches.
- The rows in Gmail are still Gmail's own, so checkboxes, stars and the hover buttons keep working.
- In the side panel, sort by most emails, most recent or name. The sort applies to both views. Turn off **Group in Gmail too** to see Gmail's normal order.
- In the side panel, filter senders by name or address, click a sender to see their emails, and click an email to open it in Gmail. Unread emails are bold.

## Limits

- It only sees the emails on the current Gmail page: 50 by default. To show up to 100, go to Gmail **Settings → See all settings → General → Maximum page size**.
- For a conversation, it uses the first sender Gmail lists in that row.
- Keyboard shortcuts such as `j` and `k` still move through Gmail's original order, not the grouped one.
- Gmail redraws the list when mail arrives or you act on an email. The extension regroups it right away, but you may see a brief flicker.
- After you reload or update the extension, reload Gmail too.
- Gmail's HTML isn't a public API, so a Gmail update can break it. All the selectors are at the top of `content.js`.

## How it works

Gmail tracks emails by their position in the page, so moving its rows would make clicks open the wrong email. Instead, the extension leaves every row where Gmail put it and reorders the rows only visually, with CSS `order`. Each sender header is drawn with CSS above the first email of its group.

## Files

- `manifest.json`: extension config and permissions
- `content.js`: runs in Gmail, groups its email list, reads it for the side panel and opens emails
- `content.css`: the visual grouping and the sender headers in Gmail
- `background.js`: opens the side panel when you click the toolbar icon
- `sidepanel.html`, `sidepanel.css`, `sidepanel.js`: the side panel UI

## License

[MIT](LICENSE)
