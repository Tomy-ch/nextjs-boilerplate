---
imports-allowed: [model, components, adapters, capabilities, stores, errors, logging, observability] # Generated: regenerate with `pnpm gen:architecture`
forbidden: [features] # whole-screen stories are the exception
test-requirement: [feature, component, unit]
coverage-exclusions:
  - "src/features/admin/analytics/analytics.fixture.ts"
  - "src/features/admin/products/products.fixture.ts"
  - "src/features/admin/products/discontinue/discontinue.fixture.ts"
  - "src/features/admin/products/list/list.fixture.ts"
  - "src/features/admin/users/list/list.fixture.ts"
  - "src/features/admin/users/coupon-new/coupon-new.fixture.ts"
  - "src/features/admin/campaigns/list/list.fixture.ts"
  - "src/features/admin/campaigns/new/campaign-new.fixture.ts"
---

# admin

The screen slice for the side that manages products, users and campaigns.

Even when it handles the same subjects as the user-facing slices, **it shares no components**. The buying side
looks at one item and chooses; the managing side compares the same attributes across items. Merging things
whose presentation requirements differ into one component leaks one side's needs into the other.

## What Belongs Here

- Orchestrating fetches for management operations (interpreting the list position and search terms, building pagination URLs)
- Displays dedicated to these screens (the product table, search field, loading UI)

## What Does Not Belong Here

- Direct dependencies on another feature
- Displays usable generically (`StaticDataTable` / `Badge` / `CursorPagination` and the like come from `components`)
- The authorization judgment itself (role declarations are held by `model/authz`, the definitive authorization by the route's layout)

## Routes and Contracts

**Authentication is "role: admin" throughout**. The two-stage protection is described under Authorization. The
outer frame's promises are held by [the `admin` layout](../../../docs/spec/route/admin/layout.function.md).

| Route | Specification |
| --- | --- |
| `/admin` | [`screen`](../../../docs/spec/route/admin/page.screen.md) / [`function`](../../../docs/spec/route/admin/page.function.md) |
| `/admin/analytics` | [`screen`](../../../docs/spec/route/admin/analytics/page.screen.md) / [`function`](../../../docs/spec/route/admin/analytics/page.function.md) |
| `/admin/products` | [`screen`](../../../docs/spec/route/admin/products/page.screen.md) / [`function`](../../../docs/spec/route/admin/products/page.function.md) |
| `/admin/products/new` | [`screen`](../../../docs/spec/route/admin/products/new/page.screen.md) / [`function`](../../../docs/spec/route/admin/products/new/page.function.md) |
| `/admin/products/[id]/edit` | [`screen`](<../../../docs/spec/route/admin/products/[id]/edit/page.screen.md>) / [`function`](<../../../docs/spec/route/admin/products/[id]/edit/page.function.md>) |
| `/admin/products/[id]/stock` | [`screen`](<../../../docs/spec/route/admin/products/[id]/stock/page.screen.md>) / [`function`](<../../../docs/spec/route/admin/products/[id]/stock/page.function.md>) |
| `/admin/products/[id]/discontinue` | [`screen`](<../../../docs/spec/route/admin/products/[id]/discontinue/page.screen.md>) / [`function`](<../../../docs/spec/route/admin/products/[id]/discontinue/page.function.md>) |
| `/admin/inquiries` | [`screen`](../../../docs/spec/route/admin/inquiries/page.screen.md) / [`function`](../../../docs/spec/route/admin/inquiries/page.function.md) |
| `/admin/inquiries/[inquiryId]` | [`screen`](<../../../docs/spec/route/admin/inquiries/[inquiryId]/page.screen.md>) / [`function`](<../../../docs/spec/route/admin/inquiries/[inquiryId]/page.function.md>) |
| `/admin/shipments` | [`screen`](../../../docs/spec/route/admin/shipments/page.screen.md) / [`function`](../../../docs/spec/route/admin/shipments/page.function.md) |
| `/admin/users` | [`screen`](../../../docs/spec/route/admin/users/page.screen.md) / [`function`](../../../docs/spec/route/admin/users/page.function.md) |
| `/admin/users/[id]/coupons/new` | [`screen`](<../../../docs/spec/route/admin/users/[id]/coupons/new/page.screen.md>) / [`function`](<../../../docs/spec/route/admin/users/[id]/coupons/new/page.function.md>) |
| `/admin/coupons/bulk-issue` | [`screen`](../../../docs/spec/route/admin/coupons/bulk-issue/page.screen.md) / [`function`](../../../docs/spec/route/admin/coupons/bulk-issue/page.function.md) |
| `/admin/campaigns` | [`screen`](../../../docs/spec/route/admin/campaigns/page.screen.md) / [`function`](../../../docs/spec/route/admin/campaigns/page.function.md) |
| `/admin/campaigns/new` | [`screen`](../../../docs/spec/route/admin/campaigns/new/page.screen.md) / [`function`](../../../docs/spec/route/admin/campaigns/new/page.function.md) |

**The contracts, states and Actions of `/admin/shipments` are held by [shipments/README.md](shipments/README.md),
and those of `/admin/inquiries` by [inquiries/README.md](inquiries/README.md).**
This README holds the route map, but a screen's contents belong to the side that has its own README. That is
why the tables below have no rows for shipments and inquiries.

The operationIds this slice's screens go through. **This feature does not call the mutating ones** — the
Server Actions live in the app layer; the reason is under Action Return Contract.

| operationId | Purpose | Caller |
| --- | --- | --- |
| `GetDashboardSummary` | Figures for the entry screen and analytics | feature |
| `GetProductsRankingQuantity` | The best-seller table | feature |
| `GetProducts` | The product list, including filtering by discontinuation, and the product candidates a coupon scope searches | feature |
| `GetProductsDetail` | The single item read by edit, restock and discontinuation | feature |
| `GetProductsDiscontinueImpact` | The estimate shown before discontinuing | feature |
| `GetPurchases` | The in-progress purchases that keep a product from being discontinued | feature |
| `GetProductCategories` / `GetProductStatuses` | Candidates for filters and forms | feature |
| `GetUsers` | The user list | feature |
| `GetUsersDetail` | The recipient a coupon is issued to, read by the issuing screen and its hierarchy | feature |
| `GetCampaigns` | The campaign list | feature |
| `PostProductsImages` | Image upload | An app-layer Action |
| `PostProducts` / `PatchProductsDetail` | Creating and editing products | An app-layer Action |
| `PatchProductsStock` | Increasing and decreasing stock | An app-layer Action |
| `PostProductsDiscontinue` | Discontinuing a product and issuing replacement coupons | An app-layer Action |
| `DeleteUsersDetail` | Closing a user's account | An app-layer Action |
| `PostCoupons` | Issuing one coupon to one user. On a `404` the Action rereads the recipient through `GetUsersDetail` to tell the recipient from the scope target | An app-layer Action |
| `PostCouponsBulkIssue` | Issuing one coupon to every user who has not withdrawn; the Action maps the recipient limit and missing scope target to the screen | An app-layer Action |
| `PostCampaigns` | Defining a campaign | An app-layer Action |
| `PostCampaignsSuspend` | Suspending a campaign's distribution | An app-layer Action |

## States and Design References

| Screen | State | story |
| --- | --- | --- |
| Entry | success | `Page/Admin/Dashboard/Default` |
| | empty (no purchases) | `Page/Admin/Dashboard/NoPurchases` |
| | loading | `Features/Admin/Skeleton/{Default,Mobile}` |
| Analytics | Period selected | `Page/Admin/Analytics/RangeSelected` |
| | Ends reversed | `Page/Admin/Analytics/RangeReversed` |
| | Period unreadable | `Page/Admin/Analytics/InvalidPeriod` |
| | No best sellers | `Page/Admin/Analytics/NoRanking` |
| | loading (while only the lower part refetches) | `Page/Admin/Analytics/SummaryPending` |
| Product list | success (including discontinued rows) | `Page/Admin/Products/List/Default` |
| | empty | `Page/Admin/Products/List/Empty` |
| | Filtering, search, pagination | `Page/Admin/Products/List/{MultipleFiltered,DiscontinuedOnly,Searched,MiddlePage,LastPage}` |
| | loading | `Features/Admin/Products/List/Skeleton/Default` |
| Product creation | Input, confirmation, rejection | `Page/Admin/Products/Create/{Default,Confirm,Rejected}` |
| | loading | `Features/Admin/Products/New/Skeleton/Default` |
| Product edit | Rejection / version mismatch | `Page/Admin/Products/Edit/{Rejected,Conflicted}` |
| | loading | `Features/Admin/Products/Edit/Skeleton/Default` |
| Restock | Replenish / deduct / out of stock | `Page/Admin/Products/Stock/{Replenishing,Deducting,OutOfStock}` |
| | Unreadable quantity / version mismatch / cannot refetch | `Page/Admin/Products/Stock/{RejectedQuantity,Conflicted,Unavailable}` |
| | loading | `Features/Admin/Products/Stock/Skeleton/Default` |
| Discontinuation | success (can discontinue) / empty (in no cart) | `Page/Admin/Products/Discontinue/{Default,NoImpact}` |
| | In-progress purchases remain / not all of them listed / they could not be read | `Page/Admin/Products/Discontinue/{InProgressRemaining,InProgressPartial,RemainingUnavailable}` |
| | Confirmation, sending, unreadable condition, rejected condition | `Page/Admin/Products/Discontinue/{Confirming,Submitting,InvalidCondition,RejectedCondition}` |
| | In-progress purchase found when sending (conflict) / other failure / conditions held while the outcome is open | `Page/Admin/Products/Discontinue/{Conflicted,Unavailable,UnavailableLocked}` |
| | Result shown / already discontinued | `Page/Admin/Products/Discontinue/{Discontinued,AlreadyDiscontinued}` |
| | loading | `Features/Admin/Products/Discontinue/Skeleton/Default` |
| Users | success / empty | `Page/Admin/Users/List/{Default,Empty}` |
| | Account closure confirmation, success, conflict | `Page/Admin/Users/List/{WithdrawConfirm,Withdrawn,WithdrawConflicted}` |
| | loading | `Features/Admin/Users/List/Skeleton/Default` |
| Coupon issue to a user | Input, filled, per band | `Page/Admin/Users/CouponNew/{Default,DefaultTablet,DefaultMobile,Filled}` |
| | Invalid fields, usable from after the expiry | `Page/Admin/Users/CouponNew/{InvalidFields,UsableAfterExpiry}` |
| | Confirmation, sending, issued (stays on the screen) | `Page/Admin/Users/CouponNew/{Confirming,ConfirmingMobile,Submitting,Issued}` |
| | Recipient already closed at load / lost when sending / scope target lost when sending | `Page/Admin/Users/CouponNew/{RecipientWithdrawn,RecipientLost,ScopeTargetLost}` |
| | Rejected fields, other rejection, outcome open (inputs held), a request under the same key still in progress | `Page/Admin/Users/CouponNew/{RejectedFields,Rejected,Unavailable,ResendConflicted}` |
| | loading | `Features/Admin/Users/CouponNew/Skeleton/Default` |
| Campaigns | success (every status, a fully distributed row) / empty | `Page/Admin/Campaigns/List/{Default,Empty}` |
| | Pagination, a long code | `Page/Admin/Campaigns/List/{MiddlePage,LastPage,SinglePage,LongCode}` |
| | Suspension confirmation, sending | `Page/Admin/Campaigns/List/SuspendConfirm`, `Features/Admin/Campaigns/List/SuspendDialog/Submitting` |
| | Suspended, already suspended (conflict), other failure | `Page/Admin/Campaigns/List/{Suspended,SuspendConflicted,SuspendFailed}` |
| | loading | `Page/Admin/Campaigns/List/Loading`, `Features/Admin/Campaigns/List/Skeleton/Default` |
| Campaign creation | Input, filled, per band | `Page/Admin/Campaigns/New/{Default,DefaultTablet,DefaultMobile,Filled}` |
| | Invalid fields, period or limits reversed | `Page/Admin/Campaigns/New/{InvalidFields,PeriodReversed}` |
| | Confirmation, sending | `Page/Admin/Campaigns/New/{Confirming,ConfirmingMobile,Submitting}` |
| | Code already used (conflict), rejected fields, other rejection, outcome open (inputs held), conflict on a resend | `Page/Admin/Campaigns/New/{CodeConflicted,RejectedFields,Rejected,Unavailable,ResendConflicted}` |
| | loading | `Features/Admin/Campaigns/New/Skeleton/Default` |
| Every screen beneath | error | `Features/Admin/ErrorState/{Default,WithDigest}` |

**loading and error cannot be reached from a screen's composition.** The loading UI is the `Suspense` fallback
and the failure display is rendered by the `/admin` error boundary; neither appears in the E2E screen
comparison, which captures screens after fetching has succeeded. Stories are the only path into VRT, so the
components themselves are given stories.

The table above maps screen states to stories. The states the components themselves can express (width per
band, the contract's maximum length, sending, a rejected result) are held by each component's story
(`Features/Admin/**`).

## Structure

Create a directory per screen and divide each by nature.

**Products have five screens (list, create, edit, restock, discontinue), so they are split along the screen axis.** What
several screens share belongs to none of them, so the level above (directly under `products/` and
`products/ui/`) owns it. Users are dug along the screen axis (`users/list/` and `users/coupon-new/`), and the display name the user screens share sits directly under `users/`.
Campaigns are dug along the screen axis (`campaigns/list/` and `campaigns/new/`), since listing and creating campaigns are separate screens.
The user list and the campaign list both page by offset and both confirm a row operation before sending it, so
what they share — choosing the page numbers, the pagination itself and the confirmation open/close policy — sits
directly under the feature rather than under either screen. Likewise the input fields, master options and result
freshness shared by product and campaign forms, and the reading of a coupon discount shared by the discontinue and
campaign creation screens, sit directly under the feature. So do the reading of a coupon scope, the discount and scope
input fields, the product candidates a scope searches, fixing a wall-clock date-time into an instant, the input values
and touched markers of such a form, and where a confirmed submission's failures are shown, which every screen that
defines or issues a coupon asks for.

| File | Role |
| --- | --- |
| `paths.ts` | Admin screen paths. Drawn on by the paths between screens and by the entry point from the user-facing layout shell |
| `analytics/period.ts` | The analytics URL contract (the period kind and the dates at both ends) and the key names. Also holds the judgment of whether a selection is valid |
| `analytics/read-period.ts` | The side that reads the URL. Kept apart from the building side ([`rules.md`](../../../docs/rules.md#url)) |
| `analytics/period-window.ts` | The calendar days the selected period covers. The contract does not return them, so the same rule is followed |
| `summary-cards.ts` | Maps the composed summary to the row of figure cards. Attaches a caveat about the population to the values |
| `analytics/ranking-rows.ts` | One row of the best-seller table. The rank is the position in the order the contract returned |
| `dashboard/page-content.tsx` | Fetching and assembling the entry screen (today) |
| `analytics/page-content.tsx` | Interpreting the analytics URL and bounding the refetch scope. Holds no fetching |
| `analytics/summary-section.tsx` | The section refetched when the period changes. Also holds the guidance shown when no period is set |
| `analytics/ranking-section.tsx` | The section that does not follow the period selection. Placed in a separate wait |
| `dashboard/view.tsx` | The entry screen. Figure cards and breakdowns, and the path to period selection |
| `analytics/view.tsx` | The analytics screen. Receives the refetched sections through a slot, below the period selection |
| `ui/stat-cards/` | The row of figure cards. Places notes in the same frame as the values |
| `ui/status-bars/` | The horizontal bar rendering itself. Brings in no charting kit; renders with elements and CSS only |
| `ui/status-breakdown/` | Horizontal bars side by side with a figure table. Shows no total |
| `analytics/ui/period-switch/` | Re-selecting the analysis period. The two that need no dates are links |
| `analytics/ui/period-caption/` | Notes which calendar days the figures shown refer to |
| `analytics/ui/range-dialog/` | Selects both ends of the period in an overlay. The contents are a native GET form |
| `analytics/ui/ranking-table/` | The best-seller table. Does not follow the period selection; product names lead to the product surface |
| `ui/skeleton/` | The analytics loading UI |
| `products/field-limits.ts` | The limits the contract imposes, and the accepted image formats |
| `products/product-rules.ts` | The judgment and wording for one input field. Both the sending and receiving sides go through it |
| `products/form-state.ts` | The product form's result type and the submission target's type. Also holds the version mismatch wording |
| `products/parse-product-form.ts` | Reading what was sent. Also the only holder of the input field names |
| `products/form-sections.ts` | The steps the form has and their order. Confirmation exists only on the create screen, so it is not included |
| `products/use-product-values.ts` | Input values, touched markers, and validity per step |
| `products/use-product-images.ts` | The list of selected images, and uploading and reordering |
| `products/use-image-rejection.ts` | Wording for files rejected before sending |
| `products/use-product-form.ts` | Assembling the state shared by create and edit. Also holds the freshness of submission results |
| `products/form-names.ts` | The input fields' `name`s. The sending and reading sides see the same spelling |
| `products/validation-summary.ts` | Maps per-field errors to the shape the summary lists |
| `products/image-rejection.ts` | How rejected files are described, and size formatting |
| `products/ui/basics-section/` `description-section/` `images-section/` `publish-section/` `confirm-section/` | The step contents shared by create and edit. They do not know they are steps |
| ↳ `description-editor.tsx` / `confirm-details.tsx` | The split between **when to load** a heavy component and **what to render**. Kept apart so loading concerns do not mix into the container |
| `products/ui/submit-button/` `products/ui/form-feedback/` | The submit control and the submission result |
| `products/list/query.ts` | The list URL contract (filters and pagination position) and the key names, and the names of the discontinuation choices. Also holds the path the user came by |
| `products/list/read-location.ts` | Reading the list URL back into conditions. Kept apart from building it, because only the screen assembly reads while client parts build |
| `products/list/page-size.ts` | How many items one page lists |
| `products/list/filter-option.ts` | The shape of the candidates selectable in filters, and the copy from master data |
| `products/list/active-filters.ts` | Maps the active conditions to a list with removal destinations |
| `products/list/row.ts` | The shape of one table row. Matches products against master data to decide the status appearance, and shows discontinued before the label. Carries whether the product is discontinued, so the row offers discontinuation only where it applies |
| `products/list/status-tone.ts` | The mapping between status codes and appearance. This screen holds the meaning the contract does not return |
| `products/list/page-content.tsx` | Interpreting the URL and assembling the screen. Bounds the refetch scope here |
| `products/list/results.tsx` | Fetching one page, and assembling the table and pagination |
| `products/list/view.tsx` | Search field, filters, active conditions, path to creation. Receives the list body |
| `products/list/ui/table/` | The product table. Per-row operations fold into a menu |
| `products/list/ui/keyword-field/` | The input field that searches product names and descriptions. Does not search on keystrokes; fires on the confirming operation |
| `products/list/ui/filter-control/` | The category and status selectors themselves. Holds nothing about how a selected value is handled |
| `products/list/ui/filter-select/` | Filters applied as soon as they are selected. Used on wide bands |
| `products/list/ui/filter-sheet/` | Filtering on narrow bands. Opens from the bottom operation and confirms everything together inside an overlay |
| `products/list/ui/discontinued-control/` | The discontinuation selector itself. Two exclusive choices; neither chosen means not filtering |
| `products/list/ui/discontinued-select/` | Filtering by discontinuation applied as soon as it is selected. Used on wide bands |
| `products/list/ui/skeleton/` | The table loading UI |
| `products/new/page-content.tsx` `products/new/view.tsx` | Creation. Proceeds in stages, with a confirmation at the end |
| `products/new/ui/skeleton/` | The form loading UI. Has the stage progress at the top |
| `products/edit/page-content.tsx` `products/edit/view.tsx` | Editing. Corrects by switching perspectives. Carries the version along |
| `products/edit/ui/skeleton/` | The form loading UI. Has the perspective switch at the top |
| `products/stock/stock-direction.ts` | The direction stock moves, and how it folds into the signed delta the contract accepts |
| `products/stock/stock-quantity.ts` | The rule for whether a value reads as a movable quantity. The side reading the submission and the side showing the projection see the same thing |
| `products/stock/form-state.ts` | The stock form's result type and the submission target's type |
| `products/stock/form-names.ts` | The stock form's `name`s. The sending and reading sides see the same spelling |
| `products/stock/parse-stock-form.ts` | Reading the submitted direction and quantity |
| `products/stock/page-content.tsx` `products/stock/view.tsx` | Restock. The form container looks only at the result |
| `products/stock/breadcrumb-content.tsx` | The hierarchy down to the restock screen. Fetches for the product name |
| `products/stock/ui/current-stock/` | The stock currently known, its freshness, and the path to refetch |
| `products/stock/ui/amount-fields/` | Direction and quantity. Holds the value being typed and adds the projection |
| `products/stock/ui/projection/` | The projection after submission. That it is a reference value, and the caveat when negative |
| `products/stock/ui/skeleton/` | The form loading UI |
| `products/discontinue/coupon-rules.ts` | How the coupon validity days are read and worded. The discount rate is read by `coupon-discount.ts`; this screen keeps only what it alone asks for. Both the sending and receiving sides go through it |
| `products/discontinue/form-state.ts` `products/discontinue/form-names.ts` | The discontinuation result type, the submission target's type, the wording only this screen can give, and the submission's `name`s |
| `products/discontinue/parse-discontinue-form.ts` | Reading the submitted target, idempotency key, confirmation signal and conditions |
| `products/discontinue/discontinue-rejection.ts` | Maps the fields the connection target named in a rejection onto this screen's input fields |
| `products/discontinue/page-content.tsx` | Fetching the product and, unless it is already discontinued, the estimate |
| `products/discontinue/remaining-purchases-section.tsx` | Fetching the in-progress purchases. A separate wait and a separate unit of failure from the estimate |
| `products/discontinue/view.tsx` | The only client island. Holds the submission state, the key and the conditions being typed, and branches between the three standings inside itself so a refetch never unmounts it |
| `products/discontinue/discontinue-feedback.ts` | Which conditions block opening the confirmation, which result closes it, and where each failure message is shown — in the confirmation or beside the field |
| `products/discontinue/breadcrumb-content.tsx` | The hierarchy down to the discontinue screen. Fetches for the product name |
| `products/discontinue/ui/impact-summary/` | The estimate, the population each number counts, its freshness, and the path to refetch |
| `products/discontinue/ui/remaining-purchases/` | The purchases that keep the product from being discontinued. Says so when they are not all listed, and when they could not be read |
| `products/discontinue/ui/conditions-fields/` | The coupon conditions. The caller holds the values |
| `products/discontinue/ui/confirm-dialog/` | The confirmation. States that it is irreversible and what happens to carts. Receives only `formAction` |
| `products/discontinue/ui/result/` | What the execution reported. A place that remains after the confirmation closes |
| `products/discontinue/ui/discontinued-state/` | The product is already discontinued, and since when |
| `products/discontinue/ui/skeleton/` | The screen loading UI |
| `master-option.ts` | Turns master data into candidates selectable in a form. The value sent is the identifier |
| `use-action-result-freshness.ts` | Whether the result of the previous submission may be shown now |
| `ui/text-field/` `ui/select-field/` | One input field. The caller holds the value |
| `coupon-discount.ts` | Reading and wording a coupon's discount and its minimum purchase. Turns a percentage into the contract's decimal string and dollars into cents without going through a number. Both the sending and receiving sides go through it |
| `coupon-scope.ts` | Reading and wording a coupon's scope: the kind and its one target |
| `coupon-summary.ts` | The discount and scope fields a confirmation sends, and how the discount, scope and wall-clock values read back in it |
| `use-product-candidates.ts` | Product candidates a scope searches by name, fetched from the browser as typed |
| `wall-clock.ts` | Fixes a `datetime-local` wall-clock value into an instant in the time zone of the person who typed it, and reads that instant back. Called in the browser. A value it cannot read is kept as typed, so the reader rejects it instead of it passing as an empty optional field |
| `use-coupon-form-values.ts` | Input values, touched markers and per-field errors of a form that takes the discount and scope from the shared fields. The screen supplies its own empty values and its judgment |
| `open-outcome.ts` | The heading of a failure whose outcome is open, shared by the screens that hold a submission until its outcome is known |
| `confirmation-feedback.ts` | Where each failure message of a confirmed submission is shown — in the confirmation or beside the field. The screen decides which result closes the confirmation |
| `ui/coupon-discount-fields/` | The discount kind, amount and cap. The amount field appears once a kind is chosen; the cap only for a rate |
| `ui/coupon-scope-fields/` | The scope kind and its target — a category choice, or a product search |
| `ui/radio-field/` | One choice among a few. The caller holds the value |
| `page-window.ts` | How the page numbers listed in offset pagination are chosen, and attaching each its destination. Collapses distant ranges into an ellipsis marker; the screen supplies how a destination is built |
| `use-confirmation-target.ts` | Which row is being confirmed, and closing the confirmation once a result for it returns. The caller decides what it holds per confirmation, and may say which row a result answers |
| `use-row-action-state.ts` | Sending an operation on a row and keeping its result together with the row it answers, read from the submitted form. The confirmation is closable while sending, so a result need not belong to the row open now |
| `ui/offset-pagination/` | Pagination that jumps to any page. Receives the links and the accessible name as data, so it renders on either side of the client boundary |
| `users/display-name.ts` | Lines up family and given names into the display name. The order is a presentation decision the contract leaves open |
| `users/list/query.ts` | The user list URL contract (scope and page number) and the key names. Receives the upper bound from the caller |
| `users/list/read-location.ts` | Reading the list URL back into a location. Receives the upper bound from the caller |
| `users/list/page-size.ts` | How many items one page lists |
| `users/list/page-content.tsx` | Interpreting the URL and assembling the screen. Bounds the refetch scope here |
| `users/list/row.ts` | The shape of one table row. Takes the display name from `display-name.ts`, and reduces whether the account is closed to a boolean |
| `users/list/form-state.ts` `users/list/form-names.ts` | The account closure result type, the submission target's type, and the submission's `name`s |
| `users/list/results.tsx` | Fetching one page, and assembling the list and pagination |
| `users/list/view.tsx` | Filtering. Receives the list body |
| `users/list/ui/withdrawable-list/` | The layer connecting rows, confirmation and result. The only place that knows which ones concern the same person |
| `users/list/ui/table/` | The user table. Rows of closed accounts show no operations |
| `users/list/ui/scope-select/` | Re-selecting the target scope. Navigates as soon as it is selected |
| `users/list/ui/withdraw-dialog/` | The account closure confirmation. States that it is irreversible and that the cleanup does not finish at the same time |
| `users/list/ui/withdraw-feedback/` | The account closure result. A place that remains after the confirmation closes |
| `users/list/ui/submit-button/` | Submitting the account closure. Extracted as a child of the form to read `useFormStatus` |
| `users/list/ui/skeleton/` | The table loading UI |
| `users/coupon-new/issue-rules.ts` | Reading and wording the expiry, usable-from and minimum purchase, and their order. The discount and scope are left to `coupon-discount.ts` / `coupon-scope.ts`. Both the sending and receiving sides go through it |
| `users/coupon-new/form-state.ts` `users/coupon-new/form-names.ts` | The issue result type, the submission target's type, field labels, and the submission's `name`s. The recipient travels as a hidden field |
| `users/coupon-new/use-issue-values.ts` | Binds `use-coupon-form-values.ts` to this screen's fields and judgment. The view empties the values once an issue succeeds |
| `users/coupon-new/parse-issue-form.ts` | Reading the submitted recipient, coupon, idempotency key and confirmation signal |
| `users/coupon-new/issue-rejection.ts` | Maps the fields the connection target named onto this screen's input fields, and tells a lost recipient from a lost scope target on a `404` |
| `users/coupon-new/issue-feedback.ts` | Tells whether the recipient was lost; the view uses `confirmation-feedback.ts` for the shared confirmation close rule |
| `users/coupon-new/issue-summary.ts` | The values and the read-back the confirmation and the issued result show |
| `users/coupon-new/recipient.ts` | The recipient's shape handed to the client: only the items the screen shows, copied out of the tainted user |
| `users/coupon-new/page-content.tsx` | Fetching the recipient and the categories a scope can choose. An absent recipient becomes `notFound()` |
| `users/coupon-new/view.tsx` | The only client island. Holds the submission state, the key and the values being typed; holds the inputs while an outcome is open, and swaps the form for the issued result after success |
| `users/coupon-new/breadcrumb-content.tsx` | The hierarchy down to the issuing screen. Shows no trail when the recipient does not exist, and a trail without the name when it cannot be read otherwise |
| `users/coupon-new/ui/recipient-card/` | The recipient. Shown, never chosen |
| `users/coupon-new/ui/validity-fields/` | The expiry, usable-from and minimum purchase. The caller holds the values |
| `users/coupon-new/ui/confirm-dialog/` | The confirmation. Names the recipient and states that an issue cannot be undone. Receives only `formAction` |
| `users/coupon-new/ui/issued-result/` | What was issued and to whom. A place that remains after the confirmation closes; offers issuing another and going back to the list |
| `users/coupon-new/ui/unavailable-recipient/` | The recipient cannot receive: closed at load, or lost when sending. Only the way back to the list |
| `users/coupon-new/ui/skeleton/` | The screen loading UI |
| `coupons/bulk-issue/issue-rules.ts` `coupons/bulk-issue/parse-issue-form.ts` | Reads discount, scope and required expiry for the same validation before sending and in the Server Action; requires confirmation and an idempotency key |
| `coupons/bulk-issue/issue-rejection.ts` | Maps backend validation and missing scope targets to input fields |
| `coupons/bulk-issue/issue-feedback.ts` | How a resend's conflict is read |
| `coupons/bulk-issue/issue-summary.ts` | The submitted fields and the terms repeated in confirmation and the result |
| `coupons/bulk-issue/page-content.tsx` | Fetches categories for the scope choices |
| `coupons/bulk-issue/view.tsx` | Holds the form, confirmation, idempotency key and result; locks terms while an outcome is uncertain |
| `coupons/bulk-issue/breadcrumb-content.tsx` | The promotion hierarchy for the route |
| `coupons/bulk-issue/ui/` | The confirmation, issuance result and loading skeleton |
| `campaigns/list/query.ts` | The campaign list URL contract (page number) and the key name |
| `campaigns/list/read-location.ts` | Reading the list URL back into a location. Receives the upper bound from the caller |
| `campaigns/list/page-size.ts` | How many items one page lists |
| `campaigns/list/distribution-status.ts` | The four distribution statuses, their names, and the judgment against "now". Suspension comes before the period; the period excludes its end |
| `campaigns/list/status-tone.ts` | The mapping between distribution statuses and appearance |
| `campaigns/list/row.ts` | The shape of one table row. Formats dates and the discount on the server and derives the remaining count from the total and the issued count |
| `campaigns/list/form-state.ts` `campaigns/list/form-names.ts` | The suspension result type, the submission target's type, the wording only this screen can give, and the submission's `name`s |
| `campaigns/list/use-suspend-attempts.ts` | One idempotency key per row's suspension attempt. Kept after a failure whose outcome is open, and dropped once a response settles the attempt for the row the response answered |
| `campaigns/list/page-content.tsx` | Interpreting the URL and assembling the screen. Receives "now" from the route and bounds the refetch scope here |
| `campaigns/list/results.tsx` | Fetching one page, mapping it to rows, and assembling the list and pagination |
| `campaigns/list/view.tsx` | The note on how the distribution period ends. Receives the list body |
| `campaigns/list/ui/suspendable-list/` | The layer connecting rows, confirmation and result. Takes each row's idempotency key from `use-suspend-attempts.ts` |
| `campaigns/list/ui/table/` | The campaign table. Rows of suspended campaigns show no operations; a fully distributed row says so in words |
| `campaigns/list/ui/suspend-dialog/` | The suspension confirmation. States that it is irreversible and that coupons already handed out stay valid |
| `campaigns/list/ui/suspend-feedback/` | The suspension result. A place that remains after the confirmation closes |
| `campaigns/list/ui/submit-button/` | Submitting the suspension. Extracted as a child of the form to read `useFormStatus` |
| `campaigns/list/ui/skeleton/` | The table loading UI |
| `campaigns/new/campaign-rules.ts` | Reading and wording the code, period and limits, and their order relations. Both the sending and receiving sides go through it |
| `campaigns/new/form-state.ts` `campaigns/new/form-names.ts` | The definition result type, the submission target's type, field labels, and the submission's `name`s |
| `campaigns/new/use-campaign-values.ts` | Binds `use-coupon-form-values.ts` to this screen's fields and judgment |
| `campaigns/new/parse-campaign-form.ts` | Reading the submitted definition, idempotency key and confirmation signal |
| `campaigns/new/campaign-rejection.ts` | Maps a code conflict and the fields the connection target named onto this screen's input fields |
| `campaigns/new/campaign-feedback.ts` | Which result closes the confirmation, and how a resend's conflict is read |
| `campaigns/new/campaign-summary.ts` | The values and the read-back the confirmation shows |
| `campaigns/new/page-content.tsx` | Fetching the categories a scope can choose |
| `campaigns/new/view.tsx` | The only client island. Holds the submission state, the key and the values being typed; holds the inputs while an outcome is open |
| `campaigns/new/breadcrumb-content.tsx` | The hierarchy down to the creation screen |
| `campaigns/new/ui/period-fields/` `campaigns/new/ui/limit-fields/` | The distribution period, coupon validity and limits. The caller holds the values |
| `campaigns/new/ui/confirm-dialog/` | The confirmation. States that a definition cannot be changed afterwards. Receives only `formAction` |
| `campaigns/new/ui/skeleton/` | The form loading UI |
| `ui/error-state/` | What is shown when fetching fails. Used by the `/admin` error boundary. There is one boundary, so it names no screen |
| `shipments/` | The shipments screen. **Has its own README** ([README](shipments/README.md)) |
| `inquiries/` | The inquiry list and handling. **Has its own README** ([README](inquiries/README.md)) |

**The `feature` declaration applies to what is assembled at the screen level**. `page-content.tsx` / `view.tsx` /
`*-section.tsx` are its subjects, and carry behavior that holds only once the components come together.
**A single component under `ui/` takes the `component` shape** — that one component's rendering contract and the
mandatory automated a11y check — and **pure functions that cross screens (`summary-cards.ts` / `paths.ts` /
`analytics/period.ts` / `page-window.ts` / `coupon-discount.ts` and so on) take the `unit` shape** — no rendering; return values and branches are matched
directly. Imposing composition tests on something with no composition leaves nothing to verify.

## Kernel Dependencies

| Kernel | Purpose |
| --- | --- |
| `adapters` | Fetching analytics, products, purchases, users and campaigns, and resolving image URLs. The contract's limits that input fields read in the browser come from `adapters/client` |
| `model` | Display models (`Product` / `Purchase` / `Dashboard` / `Campaign` / `CampaignDraft` / `CouponIssueDraft`), pagination, periods, number and date formatting, coupon discount and scope wording, `ActionState`, idempotency keys |
| `components` | The containers screens are built from (tables, pagination, file upload, leave warnings, input summaries) |
| `errors` | Maps fetch and submission failures to the wording the screen shows |
| `logging` | Recording a partial fetch failure the screen absorbs in place instead of throwing to the boundary |
| `observability` | Putting rendering on spans |

**No components are drawn from other features' `facade/`.** The opening line — handling the same subjects as the
user-facing slices without sharing components — shows up in the dependencies as is. Only route identifiers are
drawn: the user-facing screen for viewing one product comes from `products`' `facade/detail-url/`
(`productDetailPath` in `paths.ts`).

## Action Return Contract

**This slice's Server Actions live in the app layer, not under the feature.**

| Action | Location | Return value | After success | On failure |
| --- | --- | --- | --- | --- |
| `uploadProductImageAction` | `src/app/admin/products/actions.ts` | `ProductImageUploadState` | Returns the key of what was uploaded | Shows why it was rejected on the surface where it was selected |
| `createProductAction` | Same as above | `ProductFormState` | `redirect` to the list | Returns per-field errors to their steps |
| `updateProductAction` | Same as above | `ProductFormState` | Same as above | Same as above. A version mismatch is told apart |
| `adjustProductStockAction` | Same as above | `StockFormState` | Same as above | Same as above |
| `discontinueProductAction` | Same as above | `DiscontinueProductState` | **Stays, has the screen refetched with `refresh()`, and returns what the execution reported** | A conflict (in-progress purchases) is told apart and also has the screen refetched. Fields the connection target named go to their input fields |
| `withdrawUserAction` | `src/app/admin/users/actions.ts` | `WithdrawUserState` | **Does not make the list refetch** | A conflict is told apart, and shown in a place that remains after the confirmation closes |
| `issueUserCouponAction` | `src/app/admin/users/actions.ts` | `IssueCouponState` | **Stays on the screen** and refetches nothing; the screen shows what was issued | A lost recipient replaces the form; a lost scope target goes to its field; fields the connection target named go to their input fields; a `409` is read as a request under the same key still in progress and keeps the inputs held; anything else is shown in the confirmation |
| `bulkIssueCouponsAction` | `src/app/admin/coupons/actions.ts` | `BulkIssueState` | **Stays on the screen** and reports the backend's recipient and coupon counts | A `409` is a settled recipient-limit refusal — except on a resend while the outcome is open, where it is worded for a submission still being processed as well and the inputs stay held; a missing scope target goes to its field; an uncertain outcome holds the inputs and key for an identical retry |
| `createCampaignAction` | `src/app/admin/campaigns/actions.ts` | `CreateCampaignState` | Has the list refetched, then `redirect` to it | A code already used (conflict) goes to the code field — except a conflict on a resend while the outcome is open, which is shown in the confirmation with the inputs still held; fields the connection target named go to their input fields; anything else is shown in the confirmation. While the outcome is open the inputs are held |
| `suspendCampaignAction` | `src/app/admin/campaigns/actions.ts` | `SuspendCampaignState` | Stays on the list and has it refetched with `refresh()` | An already suspended campaign (conflict) is told apart and also has the list refetched; shown in a place that remains after the confirmation closes |

**Only account closure does not make the list refetch.** The cleanup continues with eventual consistency, so
refetching right after would only show the list before it is reflected. The submission result reports what
happened.

**Row operations on a list stay on the list.** Account closure and suspension act on one row, and their result
is read in that list, so neither moves to another URL.

**Issuing a coupon to a user stays on its screen too.** No management screen lists the coupons a user holds, so a
destination could not show that the issue happened; the result is shown in place and disappears on a reload. The
issued coupon cannot be undone, so the form is emptied rather than left filled for a second press.

**Discontinuation, a screen of its own, also stays on it after success.** The counts of what the execution did exist only in
its response — the contract has no endpoint to read them back, and running it again reports zeros — so a
destination screen could not show them. What a reload keeps is the fact of discontinuation (`discontinuedAt`),
which the refetched screen shows; the counts disappear with the reload.

Screens only receive Actions through props. **The `route` layout shell holds the Actions because an `actions.ts`
placed at the same level as `page.tsx` corresponds one-to-one with the route's entry point**; judgment and
assembly are held on the feature side (`products/parse-product-form.ts` and so on).

**A screen never chooses its own submission target.** Every Action here checks the role through
`adapters/server/auth`, which only the app layer may import (the `adapters-auth` area in `architecture.ts`), so the
route hands the Action down.

## Test Perspectives

- [ ] An actor with no role sees no path to the management surface
- [ ] Conditions that could not be mapped are not discarded; that fact is shown in place of the list
- [ ] A version mismatch (409) is told apart from other failures
- [ ] Rows of closed accounts show no operations
- [ ] Discontinuation is not offered while in-progress purchases remain, nor for a product already discontinued
- [ ] Rows of suspended campaigns show no operations
- [ ] A campaign's status puts suspension before the period, and the period excludes its end
- [ ] A campaign code already in use (409) is shown on the code field
- [ ] A 409 on a resend while the outcome is open is shown in the confirmation as either case, not on the code field, and the inputs stay held
- [ ] The order of the period and the limits is shown before sending; the connection target still judges it
- [ ] A resend while the outcome is open carries the same idempotency key and the inputs stay held; the next screen opened carries a new key
- [ ] A bulk issue's 409 on a resend while the outcome is open keeps the key and the inputs held; on a key's first submission it unlocks them
- [ ] A failure whose outcome is open is not headed as a failed operation
- [ ] The coupon issue's recipient is fixed by the URL: the screen offers no way to choose it, and the submission carries the recipient the route named
- [ ] The two `404`s of a coupon issue are told apart: a closed or absent recipient replaces the form, a missing scope target goes to its field, and when the recipient cannot be reread neither is claimed
- [ ] A coupon issue resent while the outcome is open, or after a `409`, carries the same idempotency key; the issue after a success carries a new one

The layer assignment (`feature` / `component` / `unit`) is at the end of Structure.

## Authorization

Every screen here sits under `/admin` and is protected in two stages.

1. **Pre-screening** — `src/proxy.ts` reads only the cookie session and sends back requests whose role falls short
2. **Definitive authorization** — `src/app/admin/layout.tsx` goes through `verifySession()` and checks the role

Which role each path needs is held by [`src/model/authz.ts`](../../model/authz.ts). Both the definitive
authorization and whether the user-facing layout shell shows an entry point to admin call the same `isAdmin()`.
If the judgments were written separately, a state of "an entry point is shown though you cannot get in" could
arise.

**People without the role are shown no path.** Not creating a place to press is the gating itself; refusing on
the far side of the press would tell everyone that a management surface exists.

## Validating Conditions and Failures

Conditions read from the URL are passed on after going through **the validation held by the fetch endpoint**
(`parseProductQuery` in `adapters/server/api/products`). Making a copy such as a numeric conversion on the
screen side leaves only the copying logic on the old range even when the contract is regenerated. Conditions
that could not be mapped are not discarded;
that fact is shown in place of the list.

Fetch failures are taken by `src/app/admin/error.tsx`. Without it they fall through to `global-error`, leaving
a bare screen without the side navigation or the header.

## Points to Watch Against the Contract

**Listing unpublished products is the `includeUnpublished` option.** Only admin can pass `true`;
unauthenticated requests get 401, and an insufficient role 403. **When the population changes, the sort axis
changes too**, so pagination keys are usable only within the same option (`products/list/results.tsx`).

**Filtering by discontinuation (`discontinued`) means something only together with `includeUnpublished`.** A
discontinued product is unpublished, so `discontinued=true` over the published-only population is always empty.

A product's "status" is its stock and sales status (in stock, out of stock, discontinued and so on), and **is a
separate axis from whether it is published**. Publication is held by `publishedAt` and has nothing to do with
whether filtering by the status master applies.

**Discontinuation is a fact held by `discontinuedAt`, not a master label.** The operation that discontinues a
product does not rewrite the master status, so a discontinued product arrives still carrying a label such as
`在庫あり`. The list's status column shows discontinuation before the label (`products/list/row.ts`). The
master's `廃盤` is a display label admin can attach by hand, and is a different thing.

**The low-stock list (`GetProductsLowStock`) is in the contract, but this slice does not use it.** It is a
feature independent of the entry screen's figure cards.

## Related ADRs

**`shipments/` and `inquiries/` hold their own in their own READMEs.** What is listed here is what this slice as
a whole (analytics, products, users and the components they share) depends on.

- [0008](../../../docs/adr/0008-frontend-responsibility.md) — Layer responsibilities and import boundaries. The line for what may be moved up to a kernel
- [0010](../../../docs/adr/0010-stores-kernel.md) — Acceptance criteria for the client state kernel. The line against moving up a single screen's state
- [0014](../../../docs/adr/0014-directory-structure.md) — Physical layout and co-location. Create a directory per screen and divide each by nature
- [0015](../../../docs/adr/0015-naming-convention.md) — Naming conventions. Spellings of form fields and files
- [0016](../../../docs/adr/0016-type-design-discipline.md) — Discriminated unions and parsing at the boundary. No copies of conditions made on the screen
- [0019](../../../docs/adr/0019-routing-rendering-strategy.md) — Rendering strategy. Boundary granularity and how client islands are cut
- [0026](../../../docs/adr/0026-styling-system.md) — Design tokens and switching per band
- [0027](../../../docs/adr/0027-ui-component-policy.md) — UI component policy. Choosing containers and how icons are closed
- [0028](../../../docs/adr/0028-ui-component-interaction-seam.md) — The a11y seam of interaction. The seams for dialogs, sheets and input
- [0032](../../../docs/adr/0032-state-management.md) — Where state lives. Who holds input in progress
- [0034](../../../docs/adr/0034-form-input-validation.md) — Input validation UX. The authoritative judgment lives in the backend
- [0035](../../../docs/adr/0035-mutation-result-notification.md) — How submission results are reported. Notices shown outside the list
- [0036](../../../docs/adr/0036-backend-role-separation.md) — The responsibility line with the backend. The screen does not decide the meaning of aggregates and statuses
- [0039](../../../docs/adr/0039-pagination-fetch-boundary.md) — The pagination / incremental fetch boundary. Conditions live in the URL
- [0045](../../../docs/adr/0045-auth-frontend-seam.md) — The frontend seam of authentication. How gating the paths relates to definitive authorization
- [0046](../../../docs/adr/0046-error-handling.md) — Error handling. Why the management surface has an `error` boundary
- [0049](../../../docs/adr/0049-testing-strategy.md) — Test responsibilities per layer. When to use `feature` / `component` / `unit`
- [0050](../../../docs/adr/0050-test-verification-methods.md) — Verification methods. Automated a11y checks
- [0051](../../../docs/adr/0051-accessibility-target.md) — The accessibility target level. Never distinguish by color alone
- [0052](../../../docs/adr/0052-performance-budget.md) — Performance budget. What goes into the client bundle
- [0058](../../../docs/adr/0058-locale-aware-formatting.md) — Date and number formatting

## The Product Edit Container (Tabs)

The product edit screen uses tabs that switch perspectives as its container. Editing is mainly about fixing one place, so with an ordered wizard as the container, reaching the perspective you want to fix forces you through the other steps. The step contents are the same components as on the create screen; only the container differs.
