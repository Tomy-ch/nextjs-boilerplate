# `/login` Login (Screen Requirements)

> Functional requirements: [`page.function.md`](page.function.md).

The login screen sits in the authentication layout shell ([`layout.screen.md`](../layout.screen.md)).

## What It Shows

Place one narrow card in the center of the screen with the heading, one description, the current action, and any notice.

| State | Controls |
| --- | --- |
| Owned sign-in available | Login ID, password, a primary sign-in button, and a federation action |
| Additional input required | Authenticator code, confirmation, and an action to start over |
| An attempt is in flight | An action to start over |
| A session exists | Continue and log out |
| Owned sign-in unavailable in this configuration | The federation or development authorization entry |

Use the browser autocomplete hints for username, current password and one-time code. Accept a pasted code and retain its leading
zero. Describe provider-neutral actions and keep fixture credentials out of the screen.

## Notice

The notice shown when authentication could not start is placed **before the action that starts authentication**. The user was sent
back as the result of pressing, so unless it is where it is read before pressing, the reason is not seen until the same action is
pressed again.

It looks like a warning panel of the negative tier, and assistive technology announces it immediately. **When there is no notice, the
area itself is not placed.** An empty frame that is always present makes the fact that nothing happened look like a warning.

## Interaction

The current form shows its primary submit action at full width. Show the additional input form in place of the initial
credentials and clear the prior input from the displayed page.

## Related

- The next screen in the same layout shell: [`/onboarding`](../onboarding/page.screen.md) <!-- sample:line -->
