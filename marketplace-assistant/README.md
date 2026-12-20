# AndBeyond Marketplace Assistant

A Chrome extension that fills in Facebook Marketplace vehicle listings from a dealership's inventory file. A person always reviews the form and clicks Publish. The extension never clicks Next or Publish, never reads Messenger, and never touches passwords or cookies. All data stays in your Chrome on your computer.

## What's in this folder

| Item | What it is |
|---|---|
| `manifest.json`, `background.js` | The extension itself |
| `popup/` | The queue you see when you click the extension icon |
| `options/` | Settings: stores, import, reports, backup |
| `content/fb-selectors.js` | The one file that describes Facebook's form. When Facebook changes its form, only this file changes |
| `content/fill.js` | Fills the form when you click Fill |
| `lib/` | Shared code (CSV reading, templates, saving) |
| `sample/` | Two practice inventory files with 5 fake vehicles |
| `tests/` | Checks a developer can run |

---

## 1. Install

You do this once per computer.

1. Download the extension. On GitHub, open the repository, click the green **Code** button, then **Download ZIP**.
2. Unzip it. Move the `marketplace-assistant` folder somewhere it will stay, like `Documents\Marketplace Assistant`. Don't delete it later: Chrome runs the extension from this folder.
3. In Chrome, type `chrome://extensions` in the address bar and press Enter.
4. Turn on **Developer mode** (switch in the top right corner).
5. Click **Load unpacked** and select the `marketplace-assistant` folder (the one that has `manifest.json` inside).
6. Click the puzzle piece icon in Chrome's toolbar, then the pin next to **AndBeyond Marketplace Assistant** so its icon stays visible.

Chrome may show a "Disable developer mode extensions" message when it starts. Click the X to close it. Don't click Disable.

## 2. Add a store

1. Right-click the extension icon and choose **Options** (or click the gear in the popup).
2. Under **You**, type your name and click **Save name**. It appears as "Posted by" in reports.
3. Under **Stores**, fill in:
   1. **Dealership name**
   2. **Daily posting limit.** Starts at 10. See "Daily limit" below.
   3. **Max photos per listing**
   4. **Condition for new / used vehicles.** The condition rating Facebook asks for. You can change it on any listing before you publish.
   5. **Description template.** Write it the way you want listings to read. Placeholders like `{year}` get swapped for the vehicle's details. The preview underneath shows the result.
   6. **Disclaimer**
4. Click **Save store**.

To add another dealership, click **Add a store**.

## 3. Import inventory

1. Export the inventory CSV from vAuto (or the dealer's system).
2. In Options, under **Import inventory**, click **Choose File** and pick the CSV.
3. **The first time only:** check the column matches. Each of our fields has a dropdown with the column from your file. The **First row** column shows what came through, so you can spot mistakes. VIN is required. For photos, pick every column that holds photo links (hold Ctrl, or Cmd on a Mac, to pick more than one).
4. Click **Import**. A summary shows what was new, updated, flagged or removed.
5. If Chrome asks to allow photo downloads from the dealer's photo site, click **Allow photo downloads**, then **Allow**.

Import a fresh CSV every day you post. That's how sold vehicles get caught.

**What happens to each vehicle on import (matched by VIN):**
- Not in the queue yet: added as **Not posted**.
- Already there: details and price are updated. Status and listing link stay the same.
- Posted but missing from the new file: flagged **Needs removal**.
- Never posted and missing from the new file: quietly taken off the queue.
- Posted and the price changed: shows **Price changed**.

If a file is missing more than half your posted vehicles, the extension asks you to confirm first. That usually means the wrong file or a partial export.

## 4. Post a vehicle

1. Go to Facebook Marketplace while signed in to your own account, and start a new **vehicle** listing.
2. Click the extension icon. The top right should say **On the create listing page**.
3. Click a vehicle in the queue, then **Fill the form**.
4. The extension downloads the photos, fills the fields and attaches the photos. A box in the corner of the page lists anything it couldn't fill.
5. **Review everything:** each field, the photos, the description. Fix anything that's off. Tick **clean title** and **no significant damage** yourself, only if they're true for this vehicle. The extension never ticks them.
6. Click **Next** and **Publish** yourself.
7. Open your new listing and copy its link from the address bar.
8. Back in the popup, select the vehicle, paste the link and click **Mark posted**.

If you marked the wrong vehicle Posted, select it and click **Undo posted**.

**Daily limit.** Once a store hits its limit for the day, Fill switches off until tomorrow. Facebook doesn't publish a safe number. Start at 10, keep it steady for a couple of weeks, and only raise it slowly if the account has no warnings. If Facebook ever warns or restricts the account, lower the limit and stop posting for a few days.

## 5. Handle removals and price changes

1. After an import, open the popup and click the **Needs removal** tab.
2. Click a vehicle and open its listing link.
3. On Facebook, mark it sold or delete it.
4. Back in the popup, click **Removed from Facebook**. It leaves the queue, and the report keeps a record with the removal date.

If a vehicle shows "filled but never marked posted", check your Marketplace listings for it. It may have been published without anyone marking it.

**Price changed:** open the listing on Facebook, edit the price, then click **Price updated** in the popup.

## 6. Client reports

1. In Options, under **Posting report**, pick the From and To dates.
2. Click **Download report**. You get a CSV with date, time, store, stock, VIN, year, make, model, trim, price, listing link, who posted it, and the date it was removed.

## 7. Backup

Everything lives only in this Chrome profile. If Chrome is reset or the computer dies, the data is gone.

1. In Options, click **Download backup** once a week. Save the file somewhere safe, like Google Drive.
2. To move to a new computer, install the extension there, then click **Restore from backup** and pick the file. Restoring replaces everything on that computer.

## 8. Update the extension

1. Download the new ZIP from GitHub and unzip it.
2. Replace the files in your `marketplace-assistant` folder with the new ones (same folder, same location).
3. Go to `chrome://extensions` and click the circular arrow on the extension's card.

Your stores and queue stay as they are. Download a backup before updating, just in case.

---

## Connecting to Facebook's form

The Fill button only works once `content/fb-selectors.js` describes Facebook's real form. Until then, Fill shows "The Facebook field map is not set up yet." The extension doesn't guess at Facebook's form.

To set it up (and again whenever Facebook changes the form), send the developer the following.

**A. The page link**
1. Open Marketplace, click **Create new listing**, then **Vehicle for sale**.
2. Copy the full address from the address bar.

**B. The form's HTML**
1. On that page, choose **Car/Truck** as the vehicle type so every field appears. Don't type anything else.
2. Right-click any empty spot on the form and choose **Inspect**. A panel opens.
3. At the top of the Elements tab, find the line that starts with `<html`. Right-click it, then **Copy**, then **Copy outerHTML**.
4. Open Notepad (or TextEdit on a Mac, set to plain text), paste, and save as `fb-form.html`.
5. Close the panel. Leave the listing unpublished and close the tab.

The file includes your name and profile picture link, like any Facebook page. It doesn't include your password.

**C. Screenshots**
1. The whole form, top to bottom. Take more than one screenshot if needed.
2. Each dropdown opened, so its options show: Year, Make, Model (if it's a dropdown), Body style, Exterior color, Interior color, Vehicle condition, Fuel type, Transmission.
3. The photo upload area.

---

## For developers

- Plain JavaScript, Manifest V3, no build step.
- Logic tests: from this folder, run `node --test tests/unit.test.js`.
- Data model (all in `chrome.storage.local`): `settings`, `stores`, `vehicles_<storeId>` (keyed by VIN), `log_<storeId>` (posting log).
- Facebook form details live only in `content/fb-selectors.js`. Fields are found by visible label text and aria attributes, never by generated class names. Set `verified: true` only after mapping from a real capture.
- Safety: `fill.js` refuses to click any element whose name matches `forbiddenButtons` (Next, Publish, Post, Submit and similar). The only waits are fixed 150 ms pauses so dropdown menus can open.
- Permissions: `activeTab` and `scripting` (Fill runs only in the tab you're on, only when you click), `storage`, and optional per-site access for photo hosts, which Chrome asks you about.
