# `/admin/coupons/bulk-issue` Bulk Coupon Issuance (Functional Requirements)

> Screen requirements: [`page.screen.md`](page.screen.md).
>
> Admin authorization and the layout shell follow [`../../layout.function.md`](../../layout.function.md).

An administrator issues one coupon with the same discount, scope and expiry to every user who has not withdrawn. Recipients cannot be selected or narrowed on this screen. The backend owns the recipient set, its size limit, the issuance transaction and the validity of the submitted terms.

## Input and Confirmation

Discount is either a fixed USD amount or a rate with an optional cap. Scope is all products, one category or one product. Expiry is required. Dates entered in the administrator's time zone are sent as instants. The same local validation runs before confirmation and in the Server Action.

Issuance starts only from a confirmation that repeats the terms and states that every eligible user receives one coupon, that issuance cannot be undone, and that a new issuance distributes another coupon to everyone.

## Submission and Result

The Server Action verifies the admin role independently of the page. Every request carries an Idempotency-Key. While the result is uncertain, the form stays locked and a retry sends the same terms and key. A settled result uses a new key on the next issuance. A 409 on a key's first submission means the recipient limit was exceeded and is settled. The backend returns the same 409 while a submission under the same key is still being processed, so a 409 on a retry whose first result is uncertain may be either: the result stays uncertain, and the key and terms are kept.

On success the page reports `recipientCount`, `issuedCouponCount` and `issuedAt`, including zero recipients and zero coupons. It keeps the submitted terms visible, hides the form, and offers a deliberate new issuance. Reloading clears this local report. The backend does not expose a distribution history.

## Failures

| Outcome | Presentation |
| --- | --- |
| Local input error | Field messages before sending |
| 404 for a missing category or product | The corresponding scope field; no coupon issued |
| 409 on a key's first submission (recipient limit exceeded) | Confirmation message; fields unlocked and next submission gets a new key |
| 409 on a retry while the result is uncertain | Confirmation message worded for both the recipient limit and a submission still being processed; fields locked and retry keeps the key and terms |
| 422 with a named expiry field | Expiry field; confirmation closes |
| 422 without a usable field name | Confirmation message |
| Uncertain network or service result | Confirmation message; fields locked and retry keeps the key and terms |
| Insufficient role | Submission is rejected independently of page access |

## Related

- [`src/features/admin/README.md`](../../../../../../src/features/admin/README.md) — implementation ownership
- [`../../campaigns/page.function.md`](../../campaigns/page.function.md) — management of campaigns
