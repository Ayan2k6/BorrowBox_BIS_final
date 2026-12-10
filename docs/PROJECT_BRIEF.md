# BorrowBox project brief

## Topic

BorrowBox: a web-based campus platform for lending and borrowing everyday items.

## Problem and aim

A student may need a calculator for one exam or a projector for one presentation. Buying the item can be unnecessary when another student already has one they are willing to lend. BorrowBox aims to make those items easier to find within one campus.

This is the project hypothesis. We have not conducted a user survey or measured financial or environmental savings.

## Objectives

1. Give members a searchable catalog with categories, pickup locations and clear item descriptions.
2. Let owners publish and manage their own listings with photos.
3. Provide English and Russian interface text and accessible forms.
4. Add booking, pickup and return tracking in the second development milestone.
5. Give an administrator the tools to manage records and access in the final version.

## Competitive analysis

| Service | Existing approach | Difference in the proposed BorrowBox scope |
| --- | --- | --- |
| Peerby | People lend, borrow and rent goods from people nearby; its website describes requesting an item, checking availability and booking | BorrowBox starts with one campus, campus pickup locations and free lending |
| Library of Things | Members reserve useful items and collect them from local kiosks | BorrowBox uses members' own items and direct handovers rather than a centrally held inventory |

Sources checked on 10 December 2026:

- Peerby: https://www.peerby.com/en-us
- Library of Things: https://www.libraryofthings.co.uk/how-borrowing-works

These comparisons describe the services' published workflows. They do not establish that BorrowBox has lower costs, better safety or greater adoption.

## SWOT

| Strengths | Weaknesses |
| --- | --- |
| Small campus scope; clear item categories; free lending; local pickup; two interface languages | Limited inventory at launch; trust depends on participants; manual handovers; no verified campus identity in the prototype |

| Opportunities | Threats |
| --- | --- |
| A pilot with a student club; shared study supplies; collaboration with a residence or library | Late returns; damage or loss; misleading listings; low participation; competing informal chats |

## Current milestone

Saken Ayan's part includes accounts, profiles, catalog search, categories and pickup locations, item descriptions, image uploads, private favorites, listing management and English/Russian interface text.

Insar Batyrgeldi's part includes bookings, date conflicts, approvals, pickup and return states, notifications, reviews and the admin panel. Those functions are planned, not implemented in the current catalog milestone.

## Exam requirements and ownership

| Requirement | Status or responsibility |
| --- | --- |
| Topic, aim and 3–5 objectives | Drafted here; adapt into the joint presentation |
| Competitive analysis of 2–3 services | Two official service sources above |
| SWOT | Drafted above |
| Use-case diagram: 3 actors and 5+ cases | Full-system design in use-cases.puml; planned cases are marked |
| ER diagram: 5+ entities with PK and FK | Current database diagram in DATABASE.md |
| Working version with more than 5 functions | First milestone has accounts, profile, catalog, publishing/editing/pausing, photos, favorites and search |
| At least two languages | English and Russian in the first milestone; Insar translates his screens |
| Search across 2–3 entity types | Items, categories and pickup locations |
| Admin panel with CRUD and role-based access | Still required; Insar's milestone |

The complete final must include the admin panel and demonstrate the borrowing workflow. This first milestone is not the finished final submission.

## Short introduction for Saken

"Hello, we are Saken Ayan and Insar Batyrgeldi. Our project is BorrowBox. It helps students find useful items that other people on campus are willing to lend.

For example, someone may need a scientific calculator for one exam. Another student may have one they are not using. Our idea is to make that exchange easier to arrange.

My part covers accounts, the catalog, search, item listings, photographs and the interface in English and Russian. I will show how a member adds an item, finds it through search and manages the listing. Insar is responsible for the booking and return workflow and the admin panel."

Use this wording while the second part is still in development. Update the final sentence to describe the completed version once Insar's modules are integrated.
