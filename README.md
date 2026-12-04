# Pack & Go — Version 1.1.5

A local-first, dependency-free packing PWA. The public app starts empty. **Do not upload your personal seed or backup JSON to the public repository.**

## Install on iPhone (GitHub Pages)

1. Extract the ZIP. Create a new public GitHub repository, e.g. `pack-and-go`.
2. Upload the contents of the extracted folder into the repository root (keep the `icons` folder). Commit to `main`.
3. In the repository, open **Settings → Pages → Build and deployment**. Select **Deploy from a branch**, then `main` and `/ (root)`, and Save.
4. Open the published Pages URL in Safari on your iPhone. It will usually be `https://YOUR-USERNAME.github.io/pack-and-go/`. Verify the address shown by GitHub.
5. In Safari, use **Share → Add to Home Screen** (enable Open as Web App if offered). Launch from the new icon.
6. In the installed app choose **Import personal data** or **Settings → Import JSON**, and choose the separately supplied personal seed JSON saved in Files. Confirm import. Do this inside the installed app: Safari and the installed web app may have separate storage.
7. Create a packing instance. Select the activities or contexts and tap Create list. You can opt in to provisional historical links, which are visibly labelled.

The public code is generic; personal data is imported on the phone and stays in browser storage. No API or third-party scripts. The service worker caches the app after a successful initial visit; do not assume offline use until the app has finished loading online. GitHub Pages hosts code, not your data. Back up regularly with Settings → Export backup. Import replaces current data. No cross-device sync in V1.

## Use

- **Packing:** named trips; choose multiple activities; deduplicated checklist; expand or tick entire containers; edit quantities, add one-off items, remove one-off items; regenerate explicitly; duplicate, archive, or delete. Copy produces Apple Notes-friendly plain text. Existing lists are snapshots; catalogue changes do not silently alter them.
- **Items:** create, search, rename and categorise each physical item. Assign the same item to multiple activities. Conditional and provisional links are edited under View rules.
- **Activities:** create activities, contexts or presets, select direct items, and define activities included by a preset. Edit rules to combine required activities (AND) and exclusions (NOT). Multiple rules for the same item act as OR. Mark a provisional rule confirmed by clearing its review checkbox. Review incomplete definitions and clear the Partial flag when satisfied.
- **Containers:** edit unconditional contents, conditional contents and inclusion rules. An item appears once, even if it belongs to multiple selected contexts/containers. If more than one selected container includes it, the first matching container displays it; all inclusion reasons are retained.
- **Settings:** import/export JSON and manage categories. Storage uses IndexedDB with localStorage fallback. Backups include personal data and packing history. Clearing website data, changing the site URL, browser eviction or using a different device can lose or separate saved data.

## Local development

From the extracted folder run `python -m http.server 8000`, then open `http://localhost:8000/`. This is the normal way to test the PWA locally. The separately supplied private HTML preview contains your personal seed: never publish it. File-URL storage behaviour varies by browser and service workers are disabled there.

## Data structure

`items`, `activities`, `bags`, `rules`, `trips` are separate collections. Rule targets are item or bag IDs; `all` and `none` list required and excluded activity IDs; `review` marks unconfirmed links. Bag members can carry their own conditions. Activity `implies` provides reusable presets. Each packing instance stores a snapshot of entries, sources, quantities and packing status. Seed JSON and full backups share schema version 1. All code uses relative paths and works under a GitHub Pages project subdirectory.

## Version 1.1

- Quick pack: start or resume a single activity, context or preset directly from Packing or Activities. Use + New for a fresh or combined instance. Partial definitions still exclude provisional rules unless explicitly enabled in Edit.
- Categories: manage shared categories under Items or Settings. Add, rename and delete with reassignment. Category renames/reassignments also update saved list headings without altering packing ticks.
- Quantities: set a default on an item, override in an item inclusion rule or container membership, or tap × quantity on a packing row for a one-off change. The highest applicable quantity wins when several activities share an item; quantities are not added together automatically. Regeneration preserves explicit quantity overrides, and clears the tick if the required quantity changes. Existing backups and data remain compatible with schema version 1.

## Version 1.1.1

- Tapping Packing while already on that tab returns to the packing home screen without deleting the open checklist or losing ticks. Switching to Packing from another tab resumes the previously open checklist.
- Removed the About your lists panel from Settings. Seed notes remain in the data and backups.

## Version 1.1.2

- Current packing lists: tap Select, tick individual lists or Select all, then Delete selected and confirm. Cancel exits selection mode. Only the selected current packing instances and their progress are deleted; archived lists, items, activities, categories, containers and rules are preserved.

## Version 1.1.3

- Containers have a dedicated contents editor, accessible through Items, Activities and the View containers link on relevant categories. Existing contents are shown directly with effective quantities, conditional requirements and exclusions. Add existing or new catalogue items, remove memberships, and edit quantities and conditions in one form. Save container commits the changes together; cancelling discards unsaved edits. Removing a membership does not delete the catalogue item. Existing packing instances remain snapshots until explicitly regenerated.

## Version 1.1.4

- Manage categories: tap a category name or View contents to see every item and container assigned to it. Edit an individual item, create an item or container in that category, or move multiple existing items and containers into it. A category is a classification, not a container: moving an item changes its category only, retaining its activity rules, bag membership, quantities and packing ticks. Saved packing entries are recategorised by item or container ID. Editors opened from a category return to its contents after saving.

## Version 1.1.5

- Create new items directly inside the new or existing activity editor. Choose a category and default quantity, then add each item to the activity. New items are selected automatically, and are saved to the catalogue and linked to the activity when Save activity is pressed. Cancelling leaves the catalogue unchanged. Existing items and activity relationships remain available.

## Scope

No login, AI, synchronisation, automatic weather/calendar integration, or quantity formulas. The user can set quantities manually. No external dependencies or analytics.
