# the-ink-press

Daily generated art for e-ink displays (CLI).

Each run picks a **concept** (what to show), turns it into one artwork, and
optionally sends it to a **target** (which display). Any concept works with any
target. A scheduler outside this repo runs it, e.g. every morning and evening.

## Concepts

| Concept          | What you get                                                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------------- |
| `news` (default) | Today's headlines (web search + RSS) summarised into one painting                                       |
| `movie`          | A scene from a celebrated film, re-imagined by a classic painter (Hiroshige, Hopper, Mucha, ...)        |
| `weather`        | Today's (morning) or tomorrow's (evening) forecast as a landscape; needs `ART_LATITUDE`/`ART_LONGITUDE` |
| `microseason`    | The current one of Japan's 72 micro-seasons as a woodblock print                                        |
| `onthisday`      | An event from today's date in history, painted by an artist of its era                                  |
| `masterpiece`    | A real public-domain painting from the Met's highlights (no AI), skipping dark ones                     |

Movie films are Best Picture winners and nominees, Palme d'Or winners and Best
Animated Feature winners and nominees (Wikidata) plus AFI's 100 Years...100
Movies (from its Wikipedia table), kept to films with at least 50 Wikipedia
language editions so the obscure ones drop out; the scene is chosen from the
film's Wikipedia plot.

`--concept` takes a comma-separated list and picks one at random per run,
never the same as the previous run. `art` is shorthand for every concept except
`news`. What was shown is remembered in `.art-history.json`
(`ART_HISTORY_FILE`) so films and paintings don't repeat.

Generated art is tuned for 6-colour e-ink (flat colour, bold outlines, strong
contrast), full-bleed (flat white/black bands the model draws around the
picture are trimmed off), composed for the target's shape, and has a small
caption painted into the scene unless you pass `--no-caption`. `--edition morning|evening` sets the mood (default: by local
time; set `TZ` in containers).

## Targets

| Target                | Display                                                                            |
| --------------------- | ---------------------------------------------------------------------------------- |
| `inkposter` (default) | Inkposter frame, through Home Assistant's `ha_inkposter` integration               |
| `bloomin8`            | BLOOMIN8 E-Ink Canvas, through Home Assistant's `bloomin8_eink_canvas` integration |

Credentials are only needed with `--upload`, and are checked before anything is
generated. Several displays of the same type: run once per display with
different env.

## Setup

```bash
bun install
cp .env.example .env
```

Then set `AI_GATEWAY_API_KEY` (used for ChatGPT web search
(`openai/gpt-6-luna`), Gemini Google Search (`google/gemini-3.5-flash-lite`),
briefs (`openai/gpt-6-luna`), and `google/gemini-3.1-flash-image`). The
`masterpiece` concept doesn't need it.

### Home Assistant

Both targets upload through Home Assistant, so when using `--upload` set:

- `HA_URL`: e.g. `http://homeassistant.local:8123`
- `HA_TOKEN`: a long-lived access token (Profile → Security)

### Inkposter (`ha-inkposter`)

Install the [`ha-inkposter`](https://github.com/mcuelenaere/ha-inkposter) integration in Home Assistant, then set:

- `INKPOSTER_ENTITY`: the frame's `media_player.…` entity (e.g. `media_player.your_inkposter_display`)
- `INKPOSTER_FRAME_MODEL` (optional): `Frame_13_3`, `Frame_28_5`, `Frame_31_5` (or `13.3`, `28.5`, `31.5`); auto-detected from Home Assistant on `--upload`, or set explicitly for dry runs so images are composed for your frame's shape
- `INKPOSTER_ROTATE` (optional): `0`, `90`, `180`, `270`; rotates locally and overrides the frame's rotation option in Home Assistant (when unset, Home Assistant's frame option applies)

### BLOOMIN8 (`bloomin8_eink_canvas`)

Install the BLOOMIN8 E-Ink Canvas integration in Home Assistant, then set:

- `BLOOMIN8_ENTITY`: the canvas's `media_player.…` entity
- `BLOOMIN8_WAKE_ENTITY` (optional): its `button.…_wake_bluetooth` entity, pressed before each upload so a sleeping canvas responds; `BLOOMIN8_WAKE_SECONDS` (default `15`) is how long to wait after it
- `BLOOMIN8_RESOLUTION` (optional): native panel resolution, default `2160x3060` (28.5")
- `BLOOMIN8_ROTATE` (optional): `90` or `270` for a portrait panel hung landscape

The image is resized locally and uploaded as `the-ink-press.jpg`, replacing the
previous one, and shown immediately.

## Run

```bash
bun run dev                                                     # news, no upload
bun run dev -- --upload                                         # news → Inkposter
bun run dev -- --concept art --target bloomin8 --upload         # random art → BLOOMIN8
bun run dev -- --concept movie,masterpiece --target bloomin8    # dry run, no upload
bun run dev -- --no-image                                       # text only (debug)
```

Example schedule:

```
0 7   * * *  the-ink-press --upload
30 6  * * *  the-ink-press --concept art --target bloomin8 --edition morning --upload
0 19  * * *  the-ink-press --concept art --target bloomin8 --edition evening --upload
```

### News options

```bash
bun run dev -- --query "top tech news today; emphasize AI + policy" --headlines 8
bun run dev -- --rss https://a.com/rss,https://b.com/rss
```

`--query` guides web search and shapes the summary. Headlines come from ChatGPT
web search and Gemini Google Search in parallel, plus any RSS feeds.

## Output

Each run writes to `./out/<timestamp>/`:

- `manifest.json`: concept, target, title, caption, sources, prompts, delivery status
- `caption.txt`, `image-prompt.txt` (generated pieces), `summary.txt` and `concepts.txt` (news), `brief-prompt.txt` (art)
- `image.<ext>`: the generated or downloaded image, before resizing for the display

## Development

```bash
bun run typecheck && bun run lint && bun run test
```
