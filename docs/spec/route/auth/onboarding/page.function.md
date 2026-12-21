# `/onboarding` Registration (Functional Requirements)

> Screen requirements: [`page.screen.md`](page.screen.md).

A user using this system for the first time creates their own registration information. Authentication itself has been completed by
[`/login`](../login/page.function.md); what is resolved here is only the registration side.

## Actor and Ownership

**The registration form requires verified credentials and a current `eligible` answer from the backend.** The backend checks
the authenticated subject through `GET /v1/users/me/registration-status`. A registered subject with a completed session goes
to the return destination. A registered subject with a session awaiting role resolution is offered the login continuation.
An unauthenticated subject goes to login. An unavailable subject is denied, and a failure to determine registration surfaces as an error.

**The entry points of protected screens go through the same check.** The check on authentication and registration is held closest to
the data source, and the screen side only turns its result into a destination ([0045](../../../../adr/0045-auth-frontend-seam.md)).
Where a bounced actor was is carried around as the return destination and released when registration succeeds.

**The backend owns business validity.** This screen checks only shape (empty or not, matching the format, length within the limit);
it judges neither whether the address exists nor whether the contact details belong to the person
([0036](../../../../adr/0036-backend-role-separation.md)).

## What Is Sent

| Field | Required | Notes |
| --- | --- | --- |
| Family name / given name | ○ | The contract holds the limit |
| Email address | ○ | Checked up to the format |
| Phone number | ○ | Digits only, without separators |
| Postal code | ○ | Address autocomplete is also looked up with this value |
| Prefecture | ○ | What is sent is the name. The options come from the master |
| City / district and street number | ○ | |
| Building name and room number | — | Empty means "not entered", not the value of an empty string |

## One place owns input validation

**The same validation runs both before sending and after receiving.** It is checked before sending because learning it on the spot is
easier to fix than being told "missing" only after a round trip. It is checked after receiving because the sender can replace the
pre-send check ([0034](../../../../adr/0034-form-input-validation.md)).

**One place owns both the validation and the messages.** Registration and changing registration information go through the same
rules. Copying them to both sides creates two ways of saying the same error, and a state where only one of them can be fixed.

## Address Autocomplete

**Look up the address from the postal code and fill only the fields that are determined.** One postal code may point to several town
areas, and taking the first candidate unconditionally silently fills in an address the user did not choose. Street numbers and beyond
are not part of autocomplete, so the town area is filled only when the district and street number field is empty.

**Registration can continue even if the lookup fails.** The contract specifies that failures of the external lookup are returned not
as a failure but as empty candidates, and the screen lets the user continue entering by hand
([0046](../../../../adr/0046-error-handling.md)).

**Separate "no match" from "the autocomplete mechanism is not working".** The former fills in if the postal code is corrected; the
latter never fills in however many times it is looked up. The contract returns these two separately, so **what the screen tells the
user is separate too**.

## Step Progression

**The user cannot proceed from a step that is not filled in.** The receiving side runs the same rules, but learning it on the spot is
easier to fix. The last step accepts no input and exists only for reading back the values about to be sent.

## Submission

**One submission at the end.** Input in steps not currently shown rides on the same request.

**A submission is scoped to the login attempt that opened the form.** The server checks the attempt and current registration state
before sending a write. The form makes one idempotency key per submission. An uncertain result keeps the key and locks the steps so
a retry sends the same values. A rejected field settles the submission and allows a new key.

**Resolve an ambiguous write by rechecking the subject.** A conflict or an ambiguous failure can coincide with a successful
registration. If the backend confirms the subject is registered, continue without submitting again. If there is still a conflict
and the subject remains eligible, the user can retry the same submission or explicitly revise the input and start a new one.

**Finish login by continuing after the registration check.** Once the subject is registered, continuing resolves roles and allows the
normal session. This step can be retried after a temporary role lookup failure. The destination is the carried return destination,
or My Page if there is none. Protected screens stay locked until the session is established.
