# `/privacy` Privacy Policy (Screen Requirements)

> Functional requirements are in [`page.function.md`](page.function.md).

A screen that explains where the information you enter is kept.

## Do not use the usual format

Explain storage by startup mode so users can identify which case applies to them.

The [site information README](../../../../../src/features/site-info/README.md#privacy-copy-for-the-bundled-sample) holds the bundled sample's copy. <!-- sample:line -->

## Put the warning asking for fake names first

Written after the three explanations, it would come after the user has already entered something. Put it at the top as a `destructive` warning,
asking users to enter values that do not exist for their name, address, phone number and email address.

## Everything Else

Describe tracking and third-party disclosure in the terms that apply to the site being documented.

## Related

- Implementation `src/features/site-info/privacy/` — [README](../../../../../src/features/site-info/README.md)
- [`/terms`](../terms/page.screen.md) holds the consent conditions and the disclaimer
