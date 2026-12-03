# Role management and shared IDS plan: setup

The dashboard is a static page, so the real gatekeeper is the Apps Script proxy. Role management therefore has two halves:

- **Dashboard** (this repository): shows each user only the menus given to them. Dispatchers on an IDS page see the map, the dispatch board and team setup (available teams and crew).
- **Apps Script proxy**: checks the Google sign-in (email registered in Role management), knows which user each request belongs to, and answers only the sheet tabs that user's menus need. A dispatcher key cannot read CSAT, chat or other tabs, even outside the dashboard.
- **Shared IDS plan**: the proxy also keeps one IDS plan (WWR and WCM) for everyone. A change on one screen shows on every other screen within about 10 seconds.

Until step 1–4 are done, the dashboard keeps working as before: every existing key is treated as the owner (Admin).

## 1. Add the role code to the proxy

Apps Script editor of the proxy → **+** next to Files → **Script** → name it `roles` → paste the whole of `apps-script/roles.gs` from this repository → Save.

## 2. Rename your existing functions

In your existing proxy file, rename only the function names:

- `function doGet(e)` → `function doGetData_(e)`
- `function doPost(e)` → `function doPostData_(e)` (only if you have a doPost, for example from AI_SETUP.md)

Do not change anything inside them. The new `doGet` / `doPost` in `roles.gs` check the user first and then call your original functions.

## 3. Script property GX_DATA_KEY

Project Settings → Script properties → **Add script property**:

- Property: `GX_DATA_KEY`
- Value: one of your existing owner access keys

After the role check, data requests from role-managed users are passed to your original code with this key, so your original key check keeps working unchanged. The key never leaves Apps Script.

`GX_USERS` and `GX_IDS_…` are created by the dashboard. Do not edit them by hand.

## 4. Deploy a new version

Deploy → Manage deployments → edit the current deployment → Version: **New version** → Deploy. Keep "Who has access: Anyone". The URL stays the same.

Since 2026-10-25 `roles.gs` reads the Drive CSV folder for dispatchers. The first time, Apps Script asks for permission: **Review permissions** → choose the account that owns the proxy (it must be able to open the CSV folder) → **Advanced** → **Go to … (unsafe)** → **Allow**. If no prompt appears, run any function once from the editor (for example select `doGet` → Run) to trigger it, then deploy the new version again.

## 5. Add users (sign-in with email, since LIVE28)

Everyone signs in on the dashboard's login page with **Sign in with Google**. The proxy checks the Google account and looks up its email in Role management, so only registered emails get in. Nobody needs to type a key.

**First time (once):** open the login page → **Use an access key instead** → type your owner key → **Role management** → **+ Add user** → your own name and Google email, role **Admin** → **Create user**. From then on you sign in with Google like everyone else.

Then for every colleague: **Role management** → **+ Add user**:

1. Name, for example `Dispatcher Bali · Andi`.
2. Email: the Google account they sign in with (office Google account or any Gmail). One email per user.
3. Role: **Viewer** (only the ticked menus, read only), **FO Maintenance** (like Viewer, plus team names and technicians on IDS), **Dispatcher** (only the ticked menus) or **Admin** (everything, including Role management).
4. Menus: a new dispatcher starts with *IDS · WWR wiredown* and *IDS · WCM maintenance*.
5. **Create user**. Nothing to send: tell them to open the dashboard and press Sign in with Google.

Users made before LIVE28 have no email yet: the list shows *No email yet* in red. Press **Edit**, add the email, **Save changes**. Until then they can still use their old access key.

**Disable** and **Remove** stop access at once. **New backup key** signs the user out on every device and shows a new backup key (only needed if someone cannot use Google sign-in).

Everyone, admins included, reads the Drive CSV files through the proxy, so nobody needs access to the Drive folder.

## Viewer role

A Viewer sees the ticked menus read only. On IDS pages that is the map and the dispatch board with live ETAs, card colours, statuses, check-in and check-out times, breaks and work-order notes, updated every 10 seconds. The arrivals board (IDS dispatch → WWR / WCM · arrivals board) comes with the same IDS menu; there is no separate menu to tick. A viewer cannot move jobs, change statuses or check-out times, rename teams, open Teams & crew or Settings, re-plan, or change tracking. The proxy also refuses any change sent with a viewer key, so the limit holds outside the dashboard too. A plan a dispatcher prepared the evening before (Prepare plan) shows as soon as it is made and stays the same the next morning. When the last plan is from an earlier day, a viewer sees a note until a dispatcher makes today's plan.

The Viewer role needs the `roles.gs` of 2026-10-26 or later. Deploy it before creating viewers: an older proxy saves them as dispatchers.

## Good to know

- Owner keys (the keys your original code accepts) are always Admin and are not listed on the page.
- What a user may read is decided per menu: IDS and Customer map read the Customers and Tickets tabs; Tickets is always allowed because every page reads it for the period list. The Tickets tab holds full ticket rows, so a dispatcher key can read ticket data, but not CSAT, chat, FRT/RT, DotAI or human-handled tabs unless those menus are given.
- Drive CSV files (proxy actions `csvls` / `csvget`): a user gets only the data sets of their menus. IDS and Customer map: customers and work orders. Tickets, CSAT and churn files only with those menus. Files are cached in each browser and downloaded again only when they change in Drive.
- If the proxy cannot give the work-order files (not updated, not authorized, Drive error), the IDS board is hidden with the reason instead of planning from old data.
- AI consultant notes are for admins only.

## Shared technician tracking

- The Traccar connection an admin saves on **Tracking setup** is kept on the proxy (`GX_TRACK`) and used by every screen with Customer map or IDS. Only admins can change it.
- An admin browser that already has a live Traccar connection shares it automatically the first time it opens the dashboard after this update.
- The read-only Traccar token reaches the browsers of users with those menus. Use the read-only "dashboard" Traccar user with an expiry date, and generate a new token if it leaks.

## Shared IDS plan

- One plan per work-order type (WWR, WCM) for everyone. Board, H+1, team names, crew, customer confirmations, technician statuses, breaks and problems are shared. Map view preferences (opacity, branch chip) stay per screen.
- Every open IDS screen checks for changes every 10 seconds. The board shows **Shared plan · last change … by …**.
- Two people changing the same thing at the same moment: the first one to arrive is kept. Card moves (drag, Move to, ↑↓) of the second person are re-applied on top automatically; for other changes the second person sees the new version and a short note to redo it if still needed.
- A screen whose work-order data is older than the data the plan was built from reloads its data first, so it never removes new work orders or brings back closed ones.
- The first screen that opens IDS after the update seeds the shared plan from its own browser. After that, every screen starts from the shared plan.
- The change log records who made each change.
- Only users with the IDS menus (and admins) can read or change the plan. Dispatchers can change the number of teams and the crew, not other planner settings.
