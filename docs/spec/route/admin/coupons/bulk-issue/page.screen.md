# `/admin/coupons/bulk-issue` Bulk Coupon Issuance (Screen Requirements)

> Functional requirements: [`page.function.md`](page.function.md).

The page presents one form with discount, scope and required expiry, followed by a confirmation and a result report. It says that the recipients are all users who have not withdrawn and offers no recipient control.

## Form and Confirmation

The discount and scope controls reuse the management forms. No discount, scope or expiry is selected by default. Errors appear after a field is touched; opening confirmation exposes all remaining errors. The confirmation repeats the entered terms and gives the three irreversible distribution warnings in the functional requirements. Canceling confirmation sends nothing.

While a response is uncertain, the form is disabled and the confirmation remains available for retry with unchanged content. The heading of its message then says that the result could not be confirmed, not that the issuance failed. A settled field rejection closes confirmation and leaves the fields editable.

## Result and Navigation

The result reports recipient and issued coupon counts and the issue time. Zero counts are shown as a successful issuance with no coupons. It says that the result disappears on reload and offers a new issuance and a link to the campaign list. Leaving with unsaved input asks for confirmation.

The breadcrumb is **販促 > クーポン一括発行**. The page has a skeleton while category options load. Narrow screens stack the fields and actions.

## Catalog and Browser Checks

Storybook covers empty, mobile, confirming, submitting, success, zero recipients, recipient limit, missing scope, invalid expiry, unavailable service and a conflict on a retry. The browser journey checks navigation to this route, confirmation, submission and result counts.

## Related

- [`../../campaigns/page.screen.md`](../../campaigns/page.screen.md) — management navigation
