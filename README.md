# Epic Kütüphane Ayırıcı

**English** | [Türkçe](README.tr.md)

A browser extension that sorts the games in your Epic Games Store library into three groups:

- **Games I bought**: games you bought (at full price, on sale, with a coupon or with your rewards balance)
- **Given away by Epic**: games that are sold at a price in the store but that Epic gave away for free
- **Always free**: games that are free for everyone, all the time

Add-ons you bought (DLC, upgrades, in-game currency and packs) are kept apart from the games, on a tab of their own called **Add-ons I bought**.

Epic's own library does not make this distinction. The extension reads your account's purchase history, places each game by the price and the discount on its order record, and shows the result on a searchable page with cover art.

The name is Turkish for "Epic library sorter". The extension's page is available in English and in Turkish.

![The extension's page: tabs and cover art](docs/screenshot.png)

*The games in the screenshot are sample data.*

Works in Chrome and Edge, and can be loaded in Firefox. Open source (MIT). Not affiliated with Epic Games.

**Status:** 1.5.0. The grouping rules were checked against the order records of one real account; the extension itself was tested end to end in Chrome, against a server that imitates Epic. If something looks wrong with your account, open an issue.

## Installation

### Chrome and Edge

1. Download this repository (**Code → Download ZIP**) and unpack the zip file. Put the folder somewhere permanent: the extension runs from this folder, and it goes away if you move or delete the folder.
2. Type `chrome://extensions` in the address bar (`edge://extensions` in Edge).
3. Turn on **Developer mode**.
4. Press **Load unpacked** and select the `extension` folder inside this repository.
5. Press the puzzle icon in the toolbar and pin the extension.

Chrome may show a warning at startup about extensions loaded in developer mode; the extension keeps working.

### Updating to a new version (Chrome and Edge)

1. On `chrome://extensions`, press **Remove** on the extension's card.
2. Delete the old folder and unpack the new version's zip file.
3. Press **Load unpacked** and select the `extension` folder inside the new folder.
4. Open the extension's page and press **Read my library**.

### Firefox

1. Type `about:debugging#/runtime/this-firefox` in the address bar.
2. Press **Load Temporary Add-on** and select the file `extension/manifest.json`.

Firefox removes an extension loaded this way when it closes. A permanent installation needs the extension to be signed by Mozilla; the ID this requires is already in `manifest.json`.

The extension has not been run in Firefox yet; it passes Mozilla's own checker (`web-ext lint`) without errors.

## Usage

1. Press the extension's icon in the toolbar. The extension's page opens.
2. Press **Read my library**. If you are not signed in to Epic in this browser, Epic's sign-in page opens; reading continues by itself once you are signed in.
3. Move between the groups with the tabs, and search with the **Search games** box.
4. Press **Refresh** when you get new games.

Reading can take up to a minute, depending on the number of orders.

Hovering over a card shows the date you got it and, for games and add-ons you bought, the amount paid (after discounts, coupons and rewards balance).

The **Monthly summary** button opens a table of your games by the month you got them: how many you bought, how many Epic gave away, how many are always free, and what you paid for the games bought that month. The table covers games only, not add-ons; months without any games are left out. **Back to games** returns to the list.

Clicking a card opens the game's page in the Epic Games Launcher (Windows and macOS). The browser asks for confirmation before it opens the application. On systems Epic does not publish the Launcher for (such as Linux), the store's web page opens instead.

The page starts in your browser's language: Turkish in a Turkish browser, English in every other. The link at the top right (**Türkçe** / **English**) switches between the two, and the choice is remembered.

## How the groups are decided

In an order record, Epic keeps each item's **list price**, not the amount paid; discounts are written separately, next to the order. The record of a game that was given away does not have a price of zero: it has a store discount as large as the price. So the extension does not look at the price, but at whether anything is left to pay once the store's discount is taken off.

| Group | Rule |
| --- | --- |
| Games I bought | The item has a price, and after the store's discount there is something left to pay on the order. It makes no difference whether that amount was paid by card, with a coupon or with rewards balance. |
| Given away by Epic | The item has a price, and the store's discount covers the whole order. Games whose price was zero when you got them but that are sold at a price in the store today are here too. |
| Always free | The price was zero when you got it, and the regular price in the store is zero as well, or is not known. |
| Add-ons I bought | Items that are not games but add-ons (DLC, upgrades, in-game currency and packs, extras such as soundtracks) and that were bought at least once. An item bought several times is shown as one card; hovering over it tells how many times it was bought and what was paid in total. |

Not listed:

- Add-ons you got without paying (given away, or always free)
- Demos, and applications that are not games
- Refunded purchases (a game bought or claimed again after a refund is listed by its latest state)
- Content from the Unreal Engine marketplace
- Games bought as a gift for someone else

A record the store no longer lists is counted as a game and placed by its order record. In three cases it is counted as an add-on instead: when it was bought more than once (like in-game currency), when it shares a namespace with a differently named game that the store does list (it is that game's content), or when it is a purchase inside Fortnite. Unreal Engine content goes into no group.

## Known limits

- The extension uses two undocumented Epic addresses. If Epic changes them, the extension will need an update.
- The extension reads the purchase history only. Epic keeps what was added with a code ("Code redemptions") and what was received as a gift ("Gifts") in separate lists; these do not appear.
- Games that entered the library without a purchase record do not appear either. Example: a free game that is added by itself when a free add-on (DLC) is claimed.
- If you came to own a game by buying an "upgrade", Epic records that purchase as an add-on. The game does not appear under "Games I bought"; the upgrade appears under "Add-ons I bought".
- Epic records a discount per order, not per item. When several items were bought in one order and something was left to pay, every priced game in that order counts as bought: a game that was being given away, if taken in the same basket as paid items, appears under "Games I bought" too. For such orders, if a discount was applied, the game's card does not show an amount paid.
- If a game whose price was zero when you got it has since been removed from the store, today's price cannot be found out; the game appears under "Always free".
- In the monthly summary, the amount for a game bought in a discounted basket together with other items is a calculation: Epic records only the total of such an order, and the extension works out the game's share in proportion to list prices. If everything in the basket is a bought game, the month's total is still exact; otherwise the amount is marked with "≈".
- A bundle purchase appears as one record; the games inside the bundle are not listed separately and are not found by search.
- On Windows and macOS, cards open in the Epic Games Launcher. If the Launcher is not installed, clicking does nothing.
- The extension changes nothing in Epic's own launcher; the grouping is visible only on the extension's page.
- The grouping rules were checked with a single account, whose orders are in Turkish lira. Orders from other regions may be recorded differently (how tax is written, for example); if a group looks wrong, open an issue.

## Privacy and permissions

- The extension uses the Epic session that is already open in your browser. It never sees your password and never asks for it.
- It changes nothing in your account; it only reads.
- It keeps what it reads in the browser's extension storage, on this computer; it sends nothing to any other server. There is no tracking or statistics code.
- It talks to these addresses only:
  - `accounts.epicgames.com`: purchase history
  - `store.epicgames.com`: each game's name, type, regular price and the address of its cover image
  - Cover images are loaded from the addresses the Epic catalogue gives.

Permissions it asks for:

| Permission | Why |
| --- | --- |
| Access to `epicgames.com` sites | To read the purchase history and the game details. Epic moves these addresses between subdomains, so access is asked for all of them rather than one by one. |
| `storage` | To keep the list on this computer. |
| `scripting` | To make the same request from an open Epic tab when Epic refuses a direct one. |

## Troubleshooting

**"Not signed in to Epic"**: Sign in to your Epic Games account in the same browser, then press **Try again**.

**"No permission to access Epic's sites"**: Press **Try again** and approve the permission the browser asks for.

**"The purchase history could not be read"**: Make sure you are signed in to Epic and that your internet connection works, then try again. If the problem continues, download the file with the **Download diagnostics file** link, open an issue and attach it.

**Covers are missing, or a notice about store details appears**: Open `store.epicgames.com` once, wait for the page to load, then press **Refresh**.

**A game is in the wrong group**: Open an issue with the game's name and the group it should be in; attach the diagnostics file too.

The diagnostics file describes how the last refresh went: which route worked, how many records were read, and the field names Epic sent. It holds no game titles, order numbers, amounts or account details.

## Release notes

**1.5.0**

- The extension's page is now available in English as well as Turkish. It starts in the browser's language, and the link at the top right switches it.
- English README.

**1.4.0**

- New view: "Monthly summary". The number of games by the month you got them, and the amount paid for the ones you bought.

**1.3.0**

- Clicking a card opens the game's page in the Epic Games Launcher instead of on the website (Windows and macOS).

**1.2.0**

- New tab: "Add-ons I bought". Add-ons that were paid for (DLC, upgrades, in-game packs) are listed here.

**1.1.0**

- Grouping fixed. 1.0.0 took the list price on the order record for the amount paid, and so showed games that were given away under "Games I bought". The distinction is now made by the difference between the price and the store's discount.
- The amount paid is shown after discounts, coupons and rewards balance.
- Orders from the Unreal Engine marketplace and games bought as gifts for others are not listed.

**1.0.0**

- First version.

## Development

There is no build step and there are no dependencies; the `extension` folder is loaded as it is.

```
extension/
  manifest.json
  _locales/   the extension's description, in English and Turkish
  popup/      the toolbar button: opens the library page
  library/    the library page (HTML, CSS, JS)
  lib/
    epic-client.js   requests to Epic (the same file on the page and in the Epic tab)
    collector.js     the part that runs in the Epic tab
    tab-runner.js    opens the Epic tab, waits for sign-in, runs the job
    sync.js          one whole refresh
    model.js         the pure logic that works out the groups from the orders
    strings.js       every word the page shows, in Turkish and English
    i18n.js          which language the page speaks
    storage.js, format.js, diagnostics.js, browser.js
tests/        unit tests
```

The tests run with Node.js 20 or later:

```
cd epic-kutuphane-ayirici
npm test
```

## License

[MIT](LICENSE)

This project is not developed, supported or endorsed by Epic Games. "Epic Games" and "Epic Games Store" are the property of their owners.
