# `/login` Login (Functional Requirements)

> Screen requirements: [`page.screen.md`](page.screen.md).

Where authentication starts. In the configured local stand-alone environment, the user enters credentials on `/login`
and the site's server relays the input to the backend. The backend verifies credentials and determines whether the user
needs to provide an authenticator code. Federation opens the linked provider's authorization screen.

## Actor and Ownership

**Anyone can enter.** An actor bounced from a protected screen and an actor who opened this URL themselves see the same screen. This
is not a screen that decides whether one may enter.

**No account is created.** First-time users also complete authentication here.

<!-- sample:begin -->
After authentication, the registration screen creates the registration information. Authentication and registration are separate
states; the former is resolved only here, the latter only in registration.

The functional requirements on the registration side are [`/onboarding`](../onboarding/page.function.md).
<!-- sample:end -->

## What It Receives

Two values are read from the URL. **Both are validated before being passed to the screen.** Bringing validation onto the screen side
would make the screen a place that behaves on the basis of the URL's contents.

| Value | Use | When it fails |
| --- | --- | --- |
| Return destination | Where to return after authentication | Unless it is a same-origin relative path, fall back to the starting point (`/`) |
| Reason | A notice about why the user was sent back to this screen | For an undeclared value, a repeated value, or none, show no notice |

**Unknown reasons get no notice.** Users can edit the URL directly, so changing the screen on the basis of the string in it would be a
way to make it show arbitrary text.

**Only the validated return destination is carried around.** Placing the received value as is would let the site's own links send
users to an external URL (open redirect). Validation is done once, at the entry point.

**The screen does not serve a static shell (`instant = false`).** What is visible — the notice for why the user was sent back, and
the form state and validated return destination — is resolved for the current request. Splitting it would leave only the card heading in
the shell and increase the number of swaps with the waiting display.

## Starting Authentication

**Owned sign-in uses a same-origin form.** The user enters a login ID and password. If the backend requires TOTP, the same screen
asks for a six-digit code. Authentication inputs are used for that submission only. The browser receives a form identifier;
the backend continuation stays on the server and is consumed once. A repeated challenge may ask for another code.

**A new attempt replaces the previous attempt for that browser.** Expiry, rejection, and an unknown result require a fresh start.
A temporary wait instructed by the backend applies before the next attempt. A delayed result can complete only its own current
attempt. Logout invalidates the current attempt and prevents a delayed result from establishing a session.

**Federation starts from the explicit federation action.** The authorization callback validates the response and returns control
to the site. Logout ends the provider's browser session when the active authentication used federation.

**Configuration determines the available actions.** The owned form is available when the local backend connection is configured.
An existing session can be continued or ended via POST. The login-result redirect to this screen carries only a fixed notice and a
validated return destination. The local federation form submission also carries the identifier of the current form.

## Search Indexing

**Not to be picked up by search engines.** The return destination is received in the URL, so the same screen would be indexed as a
separate URL for every return destination, none of which means anything on its own.

<!-- sample:begin -->
## The Boundary between Authentication and Registration

| State | Where it is resolved |
| --- | --- |
| Not authenticated | This screen (owned sign-in or federation) |
| Authenticated, but no user record yet | The registration screen |

**The email address the registration screen receives is a contact address, not the authentication identity.** The registration side
explains, at the field, that the boundary is cut here.

The other side of the boundary is [`/onboarding`'s functional requirements](../onboarding/page.function.md) and [screen requirements](../onboarding/page.screen.md).
<!-- sample:end -->

## Related

- Implementation: `src/features/auth/`
- Receiving endpoint: `src/app/api/auth/`
