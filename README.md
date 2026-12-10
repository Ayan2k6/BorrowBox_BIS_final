# BorrowBox

A campus website for sharing things people only need occasionally: calculators, tools, a tent or a projector.

**Team:** Saken Ayan and Insar Batyrgeldi  
**Course:** Basics of Information Systems  
**Repository:** https://github.com/Ayan2k6/BorrowBox_BIS_final

## Run locally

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

This milestone covers Saken Ayan's first half. Insar continues from the same project.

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

Both teammates should understand the database relationships, test their own changes and rehearse the final presentation together. The complete final project still needs Insar's modules.

## Current behavior

Visitors can browse items, search and filter. Signed-in members can edit their profile, save items and manage their own listings. Pausing a listing removes it from the public catalog; its owner can restore it.

Photos accept JPG, PNG or WebP up to 2 MB. The server checks the file signature and stores image bytes in SQLite. Default illustrations work offline.

A member can lend their own item and borrow someone else's item. Borrower and owner are use-case roles. The stored account roles are `member` and `admin`; registration always creates a member.

Booking and admin endpoints are intentionally not implemented in this milestone. The catalog does not pretend to accept reservations. See [Insar's handoff](docs/INSAR_HANDOFF.md).

## Code map

| File or folder | Purpose |
| --- | --- |
| `server.js` | Local server entry point |
| `server/app.js` | HTTP routes and item access checks |
| `server/auth.js` | Password hashing and cookie sessions |
| `server/db.js` | Database setup and sample records |
| `server/schema.sql` | Current tables, keys and indexes |
| `server/http.js` | JSON, field and image validation |
| `public/js/app.js` | Screens, forms and user interactions |
| `public/js/i18n.js` | English and Russian interface text |
| `public/js/api.js` | Browser requests to the server |
| `public/js/icons.js` | Small interface icons |
| `public/styles.css` | Responsive page styles |
| `public/assets/` | Local sample illustrations |
| `tests/app.test.js` | Server integration checks |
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
