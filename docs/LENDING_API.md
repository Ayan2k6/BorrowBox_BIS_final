# Lending and administration API

These routes extend the catalog API in API.md. Mutations require same-origin JSON requests and an HttpOnly session cookie. Errors have the shape `{ "error": "code" }` and English/Russian translations. Unauthorized requests return 401; forbidden actions return 403; missing records return 404; conflicts return 409; invalid fields return 400.

| Method | Route | Access and result |
| --- | --- | --- |
| GET | /api/bookings | Member; incoming and outgoing bookings for the signed-in account |
| POST | /api/bookings | Member; request an active item belonging to someone else |
| GET | /api/bookings/:id | Borrower or owner; booking, events with actor names and optional review |
| PATCH | /api/bookings/:id | Participant; permitted status transition |
| POST | /api/bookings/:id/review | Borrower; one review after returned |
| GET | /api/items/:id/availability | Public active item; reserved date periods only, without borrower details |
| GET | /api/items/:id/reviews | Public active item; ratings, comments and author names, no emails |
| GET | /api/notifications | Member; their latest 200 notifications and total unread count |
| PATCH | /api/notifications/:id | Recipient; mark one notification as read |
| PATCH | /api/notifications/read-all | Member; mark their notifications as read |
| GET | /api/admin/items | Administrator; all active and archived listings, with has_history |
| POST | /api/admin/items | Administrator; create listing for an existing owner |
| GET | /api/admin/items/:id | Administrator; inspect any listing |
| PATCH | /api/admin/items/:id | Administrator; edit, archive or restore listing |
| DELETE | /api/admin/items/:id | Administrator; delete only if no booking history exists |
| GET | /api/admin/users | Administrator; owner choices (id, name, email, role), no password hashes |

## Request examples

```json
{
  "item_id": 1,
  "start_date": "2026-12-10",
  "end_date": "2026-12-11",
  "message": "For my statistics class."
}
```

Both dates must be real ISO `YYYY-MM-DD` calendar dates, start from today or later in UTC, and fit within the item's inclusive maximum lending period. Messages allow 0–500 characters. The server derives borrower and owner; client-supplied identities and status are ignored on creation. Pending requests can overlap. Approved and borrowed requests block overlapping days, including a shared boundary date. Approval revalidates active state, dates, duration and overlap in the same write transaction.

PATCH a booking with `{ "status": "approved" }` (or another permitted target):

| Current | Target | Who |
| --- | --- | --- |
| pending | approved or rejected | Item owner |
| pending | cancelled | Borrower |
| approved | borrowed | Owner, during the booked dates |
| approved | cancelled | Owner or borrower |
| borrowed | returned | Owner, including a late return |

Returned, rejected and cancelled are terminal. The API intentionally has no arbitrary admin status override. Notifications are added for the other participant, with a language-neutral message key. Read state is separate per recipient; GET never changes it.

POST a review with `{ "rating": 5, "comment": "Useful for class." }`. Rating is an integer 1–5, comment allows 0–1000 characters, and only the booking's borrower can author it. It becomes publicly visible on the item. Repeated reviews return 409.

Admin item input uses the catalog fields plus an optional `owner_id` referencing an existing user. `active` must be a JSON boolean. Photos follow the same signature/size checks as member listings. A listing with any booking history cannot be deleted or transferred to another owner; use `active=false` to archive it. Deleting an unused listing cascades to its photo and favorites. This panel's CRUD scope is **listings**; categories/locations remain fixed reference data. Account roles are maintained by the trusted local CLI, not the public API.

## Important error codes

`invalid_dates`, `dates_unavailable`, `own_item_booking`, `booking_forbidden`, `owner_required`, `borrower_required`, `invalid_transition`, `item_inactive`, `pickup_outside_dates`, `return_required`, `already_reviewed`, `invalid_rating`, `admin_required`, `item_has_history`.
