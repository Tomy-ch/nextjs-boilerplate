# Scrollbar

## Purpose

Defines in one place the scrollbar look shared by every scrolling surface. In a local scroll area, the scrollbar is the cue that "this is an area that scrolls separately".

## Role and Public Components

There is no public React component. It is a CSS foundation that `scrollbar.css` declares on `:root`. It is imported from `globals.css`, and consumers need to specify nothing.

| Declaration | Role |
| --- | --- |
| `scrollbar-width: thin` | Unifies the scrollbar thickness. |
| `scrollbar-color` | Makes the thumb `muted-foreground` and the track transparent. |

## Use Cases

- Scrolling of the page body
- Local scroll areas through `ScrollArea`
- Any element with `textarea` / `pre` / `overflow`

None of them needs an individual specification.

## Responsibility Boundaries

`scrollbar-color` and `scrollbar-width` are **inherited properties**. Declaring them once on `:root` reaches every scrolling surface beneath, so they are not given per component. Specifying them on the component side would split the scrollbar look from place to place within the same app.

The CSS requests a thin scrollbar with a muted thumb. The browser and OS decide whether the scrollbar
overlays content and when it appears. When visible, its thumb conveys the position and scroll range.

In browsers that do not support it, the browser's default scrollbar is used as is. The display neither disappears nor shows a wrong state, and nothing regresses from the current situation.

It owns no preservation of scroll position, end detection or loading more. The size and direction of the area are the job of `ScrollArea`.

`html` uses [`scrollbar-gutter: stable`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/scrollbar-gutter)
to reserve the gutter in browsers using classic scrollbars. This keeps line breaks stable when an overlay locks page scrolling.
Apply the property directly to a local scroll area that needs the same reservation.

## Storybook and Tests

Storybook checks that the same look reaches local scrolling through `ScrollArea`, the native elements `textarea` and `pre`, and horizontal scrolling, without any specification.

It is CSS only with no JavaScript, so there is no unit test. Rendering of the scrollbar is done by the browser and the OS and cannot be reproduced in jsdom.
