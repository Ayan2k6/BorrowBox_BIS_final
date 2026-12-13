# BorrowBox

A campus website for sharing things people only need occasionally: calculators, tools, a tent or a projector.

**Team:** Saken Ayan and Insar Batyrgeldi

**Course:** Basics of Information Systems

**Repository:** https://github.com/Ayan2k6/BorrowBox_BIS_final

## Run locally

Public hosting uses **Render Free + Turso Free**, with all data and photos in Turso. See [deployment instructions](docs/PUBLIC_HOSTING.md) and [Render configuration](render.yaml). Production refuses to start without Turso credentials. Local demo accounts are disabled on the public service.

Install Node.js 24 LTS or newer. Open the project folder in VS Code, then run:

```sh
npm start
```

Open http://localhost:3000. The server binds to the local computer only. No npm packages, paid APIs or separate database server are required.

For automatic server restarts during editing:

```sh
npm run dev
```

For the integration checks:

```sh
npm test
```

The VS Code debugger also includes a **Run BorrowBox** configuration.

## Demo accounts

| Account | Email | Password |
| --- | --- | --- |
| Saken Ayan | ayan@borrowbox.test | BorrowBox24! |
| Insar Batyrgeldi | insar@borrowbox.test | BorrowBox24! |
| Sample member | member@borrowbox.test | BorrowBox24! |

These are local demo credentials, not real email accounts. The sample items and illustrations are demonstration data.

The SQLite database is created in `data/borrowbox.sqlite` on first launch. Listings, photos, profiles, favorites and sessions remain after restarting. The database is ignored by Git; each teammate gets a separate local database.

## Work split

Public mode uses `NODE_ENV=production`, private account passwords, HTTPS cookies and Turso. `DATABASE_PATH` is for local development only; Render stores no working database on disk.

Both parts are integrated. Saken Ayan built the catalog and accounts; Insar Batyrgeldi added the lending workflow and administration.

| Saken Ayan: first half | Insar Batyrgeldi: second half |
| --- | --- |
| Project structure and SQLite database | Booking requests and date availability |
| Registration, sign-in and sign-out | Owner approval or rejection of requests |
| Profile editing | Pickup and return confirmation |
| Catalog, details, categories and locations | Booking status history and notifications |
| Search, filters, sorting and pagination | Reviews after a completed loan |
| Publish, edit, pause and restore listings | Admin panel with CRUD and role checks |
| Image upload and private favorites | Final integration and full demonstration |
| English and Russian interface | Translations for the new screens |

Both teammates should understand the database relationships and rehearse the final presentation together. The test suite covers both parts and their integration.

## Current behavior

Visitors can browse items, search and filter. Signed-in members can edit their profile, save items and manage their own listings. Pausing a listing removes it from the public catalog; its owner can restore it.

Photos accept JPG, PNG or WebP up to 2 MB. The server checks the file signature and stores image bytes in SQLite. Default illustrations work offline.

A member can lend their own item and borrow someone else's item. Borrower and owner are use-case roles. The stored account roles are `member` and `admin`; registration always creates a member.

Members can request another member's active item, follow their bookings, read notifications and leave one review after return. Owners approve or decline requests and confirm pickup and return. Both dates are included, in UTC. Pending requests do not reserve dates; approved and picked-up bookings do. Conflicting approvals are rejected inside a SQLite write transaction.

Administrators have a separate panel with listing CRUD, including owner selection, archive and restore. Deletion removes a listing with no booking history; items with history must be archived and keep their owner. This preserves bookings, events and reviews.

### Enable a local administrator

Start the app once to create the demo accounts, then run this trusted local command:

```sh
node server/set-role.js insar@borrowbox.test admin
```

Refresh the page or sign in again to see **Admin**. Public registration and profile editing cannot grant this role. To demote an administrator, use the same command with `member`; it refuses to remove the last administrator. There is no public role-changing endpoint. No demo account receives admin rights automatically.

Existing databases receive four additional tables automatically on startup. Existing accounts, listings, photos, favorites and sessions are retained. See [lending API](docs/LENDING_API.md) and [demo checklist](docs/FINAL_DEMO.md).

## Code map

| File or folder | Purpose |
| --- | --- |
| `server.js` | Local server entry point |
| `server/app.js` | HTTP routes and item access checks |
| `server/auth.js` | Password hashing and cookie sessions |
| `server/db.js` | Database setup and sample records |
| `server/schema.sql` | Current tables, keys and indexes |
| `server/http.js` | JSON, field and image validation |
| `server/lending.js` | Bookings, notifications, reviews and administrator routes |
| `server/set-role.js` | Trusted local role maintenance |
| `public/js/app.js` | Screens, forms and user interactions |
| `public/js/i18n.js` | English and Russian interface text |
| `public/js/lending-ui.js` | Booking, notification and admin screens |
| `public/js/lending-messages.js` | English and Russian text for part two |
| `public/js/api.js` | Browser requests to the server |
| `public/js/icons.js` | Small interface icons |
| `public/styles.css` | Responsive page styles |
| `public/assets/` | Local sample illustrations |
| `tests/app.test.js` | Server integration checks |
| `tests/lending.test.js` | Full lending flow, permissions, dates, migration and admin CRUD |
| `docs/` | Project brief, diagrams and handoff |

## Working together

Clone this repository into your own folder. Create a branch for each piece of work and open a pull request when it is ready. Do not commit a local database, real passwords or personal photos.

```sh
git clone https://github.com/Ayan2k6/BorrowBox_BIS_final.git
cd BorrowBox_BIS_final
git switch -c feature/booking-requests
```

Before pushing, run `npm test` and check the affected screens in English and Russian.

## Limits of this milestone

The current catalog is a local course prototype. It has no verified campus membership, email delivery, payment, deposit or damage-resolution process. Demo accounts are public and must not be used for an internet deployment. Public hosting would need HTTPS with secure cookies, private deployment credentials, backups and additional abuse controls.

Node.js may print an experimental SQLite warning on Node 24. The app uses its built-in SQLite API. Official reference: https://nodejs.org/docs/latest-v24.x/api/sqlite.html
