# DAIRA Soft Azure design system

Light is the default. Dark (deep blue, not black) and "system" are optional alternatives, chosen in the app and remembered.

## Tokens
Defined once in `src/index.css` (CSS variables) and `tailwind.config.js`. Class names from the first theme were kept (`forest`, `sage`, `gold`, `ivory`, `charcoal`) so every page re-themed at once; their **values** are Soft Azure:

| Token | Value | Use |
|---|---|---|
| `--bg` / `ivory` | #F7FAFF | page background |
| `--card` | #FFFFFF | solid cards |
| `--bg-2` | #EAF2FF | secondary sections, hover |
| `--glass-bg` | rgba(255,255,255,0.72) | glass surfaces (nav, cards) |
| `sage` / azure soft | #D8E8FF | badges, soft fills |
| `--gold` / azure | #3478D4 | focus ring, links, primary accent |
| `gold` DEFAULT | #649BE8 | secondary accent (non-text) |
| `forest` DEFAULT | #2058A5 | sapphire: primary buttons, active navigation |
| `--heading` / `charcoal` | #183B63 | headings (never pure black) |
| `--fg` | #475569 | body text |
| `--muted` | #64748B | secondary text |
| `--glass-border` | #E2EAF5 | borders |
| success / warning / error | #16A36A / #D99A25 / #DC5B64 | status fills, borders, icons |

Accessibility adjustments: where a status colour is used as **text** on a light background a darker shade is used (success #0F7A4F, warning #8A5F0A, error #B3303A), because the spec colours are below 4.5:1 as text. The struck-through list price on the membership page uses #516177 for the same reason. Solid secondary-accent badges use #A9CBF7 with navy text.

## Type
Inter (400/500/600/700) for everything. Headings 600 weight, -0.015em tracking, navy. Tables and management panels use the body scale, not display sizes.

## Glass
Translucent white (`.glass`, `.glass-strong`, `.glass-solid`) with a cool-blue border and a soft blue-tinted shadow. Sticky public navigation uses `backdrop-blur` with a more opaque fallback where `backdrop-filter` is unsupported. Not every element is a glass card: page sections use plain backgrounds.

## Motion
Subtle hover lift and Framer Motion transitions; `prefers-reduced-motion` is respected globally.
