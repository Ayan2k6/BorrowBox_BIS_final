# Final demonstration

Run `npm start`, then open http://localhost:3000. Use today's dates rather than copying old example dates. Both dates count, in UTC. Demo credentials are local sample accounts: `ayan@borrowbox.test` and `insar@borrowbox.test`, password `BorrowBox24!`.

## Saken Ayan: accounts and catalog

1. Show the catalog, item descriptions, search by item/category/location and EN/RU selector.
2. Sign in, save an item, edit the profile, publish a listing with a photo and edit/pause/restore it.
3. Explain that the server checks ownership and stores data in SQLite, not in localStorage.

## Insar Batyrgeldi: lending and administration

1. Sign in as Insar and open Saken's Scientific calculator. Request today through tomorrow (maximum three inclusive days).
2. Open Bookings: the request is pending. Sign out, sign in as Saken, open Notifications and the incoming booking.
3. Approve it, then confirm pickup while physically handing over the item. Confirm return after receiving it. Show all four events and actor names.
4. Sign back in as Insar. Read the three status notifications, open the returned booking and publish a rating/comment. The review form disappears. Show the review on the item.
5. For conflict handling, submit two pending requests for overlapping dates before either is approved. Confirm the first, then try the second: it is refused. Cancel the first and the dates become available again.
6. Show a declined request and a borrower-cancelled request; both keep their history.
7. Enable a local administrator with `node server/set-role.js insar@borrowbox.test admin` after starting the app. Refresh. Open Admin, create a listing, inspect and edit it, archive/restore it, then delete the unused listing. A listing with booking history is retained and has deletion disabled.
8. Switch between English and Russian on Bookings, Notifications and Admin. Newly opened forms, statuses, history and errors use the chosen language.

## Explain the rules

- A member may be a borrower for one item and owner of another; admin is a server-enforced account role.
- Registration/profile requests cannot grant admin. A trusted local maintenance command grants/revokes it.
- Both dates are included. Pending requests do not reserve a thing. Approved and borrowed requests do.
- Approval checks overlaps inside `BEGIN IMMEDIATE`; two concurrent confirmations cannot reserve the same dates.
- Only the owner confirms pickup and return. Reviews require returned status and are unique per booking.
- Admin CRUD manages listings. Items with lending history are archived, preserving all related records and their owner.
- Notifications stay inside the website. There is no email/push delivery, payment system or verified campus identity.

## Automated checks

`npm test` runs 28 integration checks: the original 12 plus 16 for full lending, identities/permissions, date validation, concurrent approval, boundaries, cancellations, transitions, reviews, notifications, admin CRUD, old-database migration/restart and matching EN/RU keys.

The real browser flow also needs rehearsal: account switch, request, owner approval, pickup, return, borrower review and reading notifications. Never present automated API tests as evidence of untested browser behavior.
