# Lamps + KWGT

This setup creates a square Android widget without Kotlin and without a custom build.

## What the watch side already provides

The `Lamps` app sends to `ntfy` not individual events like `heart:on`, but a full 4-bit snapshot:

- `heart`
- `moon`
- `bolt`
- `cross`

Examples:

- `0000` — all off
- `1010` — `heart` and `bolt` are on
- `1111` — all four on

Current topic:

- `https://ntfy.sh/your-ntfy-topic`

To read the latest state from the Android widget use the raw endpoint:

- `https://ntfy.sh/your-ntfy-topic/raw?poll=1&since=latest`

It should return exactly one line, e.g. `1010`.

## Why KWGT

`KWGT` allows:

- creating a square custom widget
- using custom PNGs
- reading data over HTTP
- importing a ready-made preset instead of building an Android app

Honest limitation:

- this is not a real push widget
- Android decides when to allow updates
- so there can be a delay

For our purpose this is the cheapest path in terms of time and effort.

## What to install

- `KWGT Kustom Widget Maker`
- preferably `KWGT Pro` if you want to import a ready-made preset

## Widget model

One square root container:

- black background
- `2x2` grid
- 4 lamps same as on watch

Inside each slot: two images:

- `*_off`
- `*_on`

Show only one via visibility or opacity.

## Which assets to use

From this project, reuse the same PNGs:

- `assets/gt.r/lamp_heart_on.png`
- `assets/gt.r/lamp_heart_off.png`
- `assets/gt.r/lamp_moon_on.png`
- `assets/gt.r/lamp_moon_off.png`
- `assets/gt.r/lamp_bolt_on.png`
- `assets/gt.r/lamp_bolt_off.png`
- `assets/gt.r/lamp_cross_on.png`
- `assets/gt.r/lamp_cross_off.png`

If KWGT blurs them on scale, export a larger Android-specific set. Not needed yet.

## Global variable `bits`

In `KWGT` create a text global variable:

- name: `bits`
- type: `text`
- source: formula

Formula:

```text
$tc(reg, wg("https://ntfy.sh/your-ntfy-topic/raw?poll=1&since=latest", raw), "\\s", "")$
```

Meaning:

- `wg(...)` reads the latest raw message
- `tc(reg, ..., "\\s", "")` strips newlines and other whitespace

Expected result:

- `0000`
- `1010`
- `1111`

If `ntfy` temporarily returns garbage or empty, check the preview field of the variable itself.

## Per-lamp formulas

Bit order is fixed:

1. `heart`
2. `moon`
3. `bolt`
4. `cross`

Formulas for individual bits:

### heart

```text
$tc(cut, gv(bits), 0, 1)$
```

### moon

```text
$tc(cut, gv(bits), 1, 1)$
```

### bolt

```text
$tc(cut, gv(bits), 2, 1)$
```

### cross

```text
$tc(cut, gv(bits), 3, 1)$
```

## How to toggle images

For each slot, keep two overlapping images.

Example for `heart_on`:

```text
$if(tc(cut, gv(bits), 0, 1) = 1, 100, 0)$
```

Example for `heart_off`:

```text
$if(tc(cut, gv(bits), 0, 1) = 1, 0, 100)$
```

Same logic for other indices:

- `moon` -> `1`
- `bolt` -> `2`
- `cross` -> `3`

If the KWGT field expects a different opacity format, substitute accordingly — the logic stays the same.

## Layout

To match the watch visually:

- square widget
- small outer padding
- 4 lamps in equal grid
- black background, no labels

Basic scheme:

- row 1: `heart`, `moon`
- row 2: `bolt`, `cross`

Using stack groups:

- vertical stack
- two horizontal stacks inside
- two lamps in each

Less chance of getting burned by manual positioning.

## How to verify

Manual verification is straightforward:

1. toggle any combination on the watch
2. confirm that the last message in `ntfy` has the expected mask
3. check that `gv(bits)` in KWGT shows the same string
4. confirm that the widget lights up the same lamps

To check `ntfy` manually:

```bash
curl -s "https://ntfy.sh/your-ntfy-topic/raw?poll=1&since=latest"
```

## Expected problems

### 1. Widget does not update immediately

Normal Android behavior. `KWGT` does not fully control the system scheduler.

What to do:

- disable battery optimization for KWGT
- do not expect real-time semantics like a native app

### 2. `gv(bits)` is empty

Possible causes:

- topic is still empty
- `ntfy` did not return cache
- phone network is flaky
- URL has a typo

For first run, it is easiest to send something manually:

```bash
curl -s -d "0000" https://ntfy.sh/your-ntfy-topic
```

### 3. Showing stale state

Means either the watch has not sent a new snapshot yet, or KWGT has not refreshed `wg()`.

### 4. Blurry images

Then export a larger Android-specific lamp set from the same sources.

## Next step

If this setup works, next makes sense:

- package the `.kwgt` preset
- include a PNG archive
- record exact sizes and margins for the square widget
