---
name: Vanguard
description: The front end of a realistic browser shooter, built as a photojournalist's contact sheet.
colors:
  paper: "#cfcfcd"
  paper-hi: "#ecedea"
  film: "#121211"
  film-2: "#1d1c1a"
  film-3: "#34322d"
  cream: "#ebe4cf"
  cream-2: "#c9c2ae"
  cream-3: "#9c9684"
  ink: "#151515"
  ink-2: "#444442"
  ink-3: "#525250"
  pencil: "#b52f25"
  pencil-hi: "#cf3a2e"
typography:
  wordmark:
    fontFamily: "Archivo, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "clamp(52px, 6.4vw, 104px)"
    fontWeight: 800
    lineHeight: 0.82
    letterSpacing: "-0.01em"
    fontVariation: "'wdth' 62"
  action:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "clamp(36px, 3.3vw, 50px)"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "0.1em"
    fontVariation: "'wdth' 62"
  headline:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "40px"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "0.04em"
    fontVariation: "'wdth' 62"
  title:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "24px"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "0.03em"
    fontVariation: "'wdth' 65"
  frame-title:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "21px"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "0.03em"
    fontVariation: "'wdth' 65"
  stat:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 700
    lineHeight: 1
    fontFeature: "'tnum'"
    fontVariation: "'wdth' 85"
  nav:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "0.06em"
    fontVariation: "'wdth' 75"
  body:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 500
    lineHeight: 1.3
  caption:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 500
    lineHeight: 1.3
  label:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "0.12em"
    fontVariation: "'wdth' 80"
  edge-code:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "0.12em"
    fontFeature: "'tnum'"
    fontVariation: "'wdth' 80"
rounded:
  none: "0px"
spacing:
  frame-gap: "10px"
  strip-pad: "22px 12px"
  frame-pad: "10px 12px 11px"
  column-gap: "clamp(20px, 2.8vw, 48px)"
  sheet-pad: "clamp(18px, 3.2vh, 38px) clamp(22px, 3.4vw, 56px)"
components:
  deploy:
    textColor: "{colors.ink}"
    typography: "{typography.action}"
    rounded: "{rounded.none}"
    padding: "0 26px"
    height: "clamp(58px, 7.6vh, 74px)"
    width: "clamp(200px, 17vw, 280px)"
  deploy-hover:
    textColor: "{colors.pencil}"
  pen-link:
    textColor: "{colors.ink}"
    typography: "{typography.nav}"
    padding: "0"
  film-strip:
    backgroundColor: "{colors.film}"
    rounded: "{rounded.none}"
    padding: "{spacing.strip-pad}"
  frame:
    backgroundColor: "{colors.film-2}"
    textColor: "{colors.cream}"
    typography: "{typography.frame-title}"
    rounded: "{rounded.none}"
    padding: "{spacing.frame-pad}"
  print:
    backgroundColor: "{colors.paper-hi}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
  sleeve-panel:
    backgroundColor: "{colors.paper-hi}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "28px 32px"
  sleeve-button-primary:
    textColor: "{colors.ink}"
    typography: "{typography.nav}"
    rounded: "{rounded.none}"
    height: "44px"
    padding: "0 18px"
  sleeve-option:
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "5px 4px"
  sleeve-field:
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "0 2px"
---

# Design System: Vanguard

Scope: the front end only, meaning the deploy screen (`#deploy`), the Loadouts sleeve (`#loadout`), the Settings sleeve (`#settings`) and the loading sheet. The in-match HUD, results card, killstreak chips and air-strike map keep the older dark-dashboard system (Inter, blue accent, rounded cards; the first `:root` block in `src/vanguard/style.css`) and are out of scope here. Do not mix the two.

## Overview

**Creative North Star: "The Contact Sheet"**

The menu is a photojournalist's contact sheet. Every class, mode and map is a frame on a roll of film, and the player circles the one they will play in red grease pencil. The ground is flat silver-grey fibre paper. On it sit an enlarged print (a live 3D render of the real operator holding the real gun, shown in black and white) and black film strips whose frames carry cream edge-code numerals. One red mark does every job selection needs: it circles the current choice, boxes Deploy, draws the gun's scale bar and underlines a hovered link.

The world is monochrome by construction. The print is greyscale, the map thumbnails are greyscale until picked, and the only hue on the sheet is the pencil. Density is a working proof sheet: hard-edged grids, tight gaps, condensed capitals for everything that names a thing, tabular numerals for everything that counts. Nothing is rounded, nothing glows and nothing floats except the paper itself.

It rejects the genre's dark dashboard of rounded cards around a centred column with a blue accent, which is exactly the system the in-match HUD still uses.

**Key Characteristics:**
- Grey paper ground, black film strips, cream edge codes, one red grease pencil.
- Real 3D operator and gun as the hero, always in black and white.
- Condensed Archivo capitals for names; tabular numerals for counts.
- Square corners everywhere; depth only from paper lifting off paper.
- Selection is a drawn mark, not a fill or a border colour.

## Colors

A neutral photographic palette (paper greys, film blacks, warm cream emulsion) with a single red that belongs to the hand, not the material.

### Primary
- **Grease-Pencil Red** (pencil): the only accent. Strokes the selection mark, the Deploy box, the scale bar and its label, link and nav hover underlines, the level bar fill, focus outlines, text selection, and the loss value in stat diffs.
- **Pencil Highlight** (pencil-hi): the lighter red used only to strike through a locked weapon's name on film, where the darker red would vanish against black.

### Neutral
- **Silver Fibre Paper** (paper): the page ground. It is the WebGL canvas cleared to the same grey (`PAPER` in `render/hero.js`), so the sheet is the scene; it is also the colour punched through the film as sprocket holes.
- **Print White** (paper-hi): the enlarged print's border and caption band, and the sleeve panels.
- **Film Black** (film): the film strip base.
- **Frame Black** (film-2): the inside of each frame (the "shot").
- **Rebate Line** (film-3): the hairline that separates the difficulty marks from the mode frames.
- **Emulsion Cream** (cream): frame titles and the chosen difficulty.
- **Faded Cream** (cream-2): edge codes and frame descriptions.
- **Dim Cream** (cream-3): tertiary frame text (attachments, mode rules, rebate key).
- **Carbon Ink** (ink): wordmark, headings, nav, stats and body on paper.
- **Graphite** (ink-2): taglines, captions, labels and secondary text on paper.
- **Soft Graphite** (ink-3): credits and the disabled Deploy.

### Named Rules
**The One Pencil Rule.** Red appears only as something drawn by hand: a stroke, an underline, an outline, a struck line. It is never a fill, a background, or a button colour.

**The Black-and-White Print Rule.** Imagery on the sheet is greyscale (the hero canvas via `filter: grayscale(1)`, map stills via `grayscale(1) contrast(1.08) brightness(.92)`). Colour returns only to the picked map frame, so being chosen is the one thing that brings a picture to life.

## Typography

**Display Font:** Archivo variable (with system-ui, -apple-system, Segoe UI fallback), self-hosted from `/assets/fonts/Archivo-Variable.ttf`, width axis 62% to 125%.
**Body Font:** the same Archivo at normal width.

**Character:** one family doing two voices through its width axis. Compressed heavy capitals (62 to 75% width, weight 800) read like grease-pencil lettering and press-caption slugs; normal-width Archivo at 500 carries plain sentences.

### Hierarchy
- **Wordmark** (800, clamp(52px, 6.4vw, 104px), line-height 0.82, width 62%): VANGUARD only. Drops to clamp(48px, 5vw, 72px) on short desktop viewports.
- **Action** (800, clamp(36px, 3.3vw, 50px), letter-spacing 0.1em, width 62%): DEPLOY only.
- **Headline** (800, 40px, 0.04em, uppercase, width 62%): sleeve titles (LOADOUTS, SETTINGS). The loading sheet's map name uses the same voice at clamp(64px, 9vw, 128px).
- **Title** (800, 24px, uppercase, width 65%): the class name in the print's caption.
- **Frame title** (800, 21px, uppercase, width 65%): class and weapon names on film; 18px for mode names.
- **Stat** (700, 22px, tabular, width 85%): the player's record numbers; 18px in sleeve stat rows.
- **Nav** (700, 17px, 0.06em, uppercase, width 75%): LOADOUTS, SETTINGS on the sheet; sleeve buttons use the same voice at 20px.
- **Body** (500, 15px, line-height 1.3): tagline and plain sentences.
- **Caption** (500 to 550, 13 to 14px): print caption lines, frame descriptions.
- **Label** (700, 12px, 0.12em, uppercase, width 80%): sleeve section labels and the roll headings (MODE, MAP at 13px).
- **Edge code** (600, 11px, 0.12em, tabular, width 80%): frame numbers (1, 2, 1A, 2A) printed on the film.

### Named Rules
**The Width Axis Rule.** Hierarchy comes from width and weight, not from a second family. Names of things are condensed capitals; sentences are normal width, sentence case.

**The Edge Code Rule.** Every frame on a strip carries a small tabular numeral above it, numbered like a real roll (classes and weapons 1, 2, 3; maps 1A, 2A). They are part of the film, never a decorative kicker on paper.

## Layout

The deploy sheet is a vertical grid of three bands: the masthead (wordmark and tagline left, record and nav right, bottom-aligned), the body, and a foot of controls and credits. The body is two columns, `minmax(0, 1.9fr)` for the print and its class strip and `minmax(300px, 1fr)` for the roll (Mode strip with difficulty marks on its rebate, then Map strip). Sheet padding is clamp(18px, 3.2vh, 38px) vertical and clamp(22px, 3.4vw, 56px) horizontal; band gaps clamp(12px, 2.2vh, 26px); column gap clamp(20px, 2.8vw, 48px).

Frames sit in hard grids: classes three across, modes two across (an odd last frame spans both), maps three across at 16:9, weapons in the Loadouts sleeve two across. Frame gaps are 10 to 12px. The print window's height is clamp(220px, 100vh - 520px, 640px) so the whole sheet fits one desktop viewport.

Responsive rules:
- **≤1100px:** the body becomes one column (print, classes, then the roll); the record moves under the wordmark; the print window is 46vh.
- **Short desktop (≤780px tall, >1100px wide):** tagline, class attachments and mode rules hide; frames shorten.
- **≤640px:** masthead stacks; classes one per row; maps two across; print window min(70vw, 420px); Deploy goes full width; the caption wraps.
- **Coarse pointer without hover:** a plain note says the game needs a keyboard and mouse.

## Elevation & Depth

Flat, except where paper lies on paper. The enlarged print and the sleeves cast a soft contact shadow, the way a print casts one on the sheet beneath it. Film strips and frames have no shadow; they are printed on the sheet. Sleeves dim the sheet behind them with a translucent ink wash (rgba(21,21,21,.42)), a gradient from the right edge for Loadouts and a full wash for Settings.

### Shadow Vocabulary
- **Print on sheet** (`box-shadow: 0 1px 2px rgba(21,21,21,.28), 0 26px 44px -28px rgba(21,21,21,.7)`): the enlarged print.
- **Sleeve on sheet** (`box-shadow: 0 2px 4px rgba(21,21,21,.2), 0 40px 70px -30px rgba(21,21,21,.65)`): the Loadouts and Settings panels.

### Named Rules
**The Paper-Only Shadow Rule.** Only a sheet of paper lying on the contact sheet casts a shadow. Film, frames, buttons and marks never do.

## Shapes

Every corner is square (0px). Film strips are rectangles with sprocket holes punched along both long edges: 9px holes on a 19px pitch, 7px tall, inset 8px, cut through to the paper colour with repeating gradients. The print is a rectangle with a thick paper border (clamp(8px, 0.9vw, 14px)) on three sides and the caption band closing the fourth. The only curved form is the hand-drawn mark: an irregular closed loop with an overshooting tail, stretched to fit whatever it circles.

## Components

### The Grease-Pencil Mark (signature)
A hand-drawn red loop round the current choice, the single selection device across the sheet and both sleeves.
- **Construction:** one SVG (`MARK` in `ui/screens.js`), viewBox 0 0 100 100, `preserveAspectRatio="none"`, a single path with `pathLength="1"`, stroke `pencil`, 3.2px, `vector-effect: non-scaling-stroke`, round caps and joins, no fill, `aria-hidden`. It sits absolutely 6 to 8px outside its host.
- **Placement:** `markPressed()` injects it into every `[aria-pressed="true"]` that lacks one. Offsets are tuned per host: frames clear their edge code (and the map name below), difficulty marks get a tight 5px halo, sleeve options 4 to 6px.
- **Motion:** it draws itself on in 520ms with `cubic-bezier(.22,1,.36,1)` (dash offset 1 to 0). Reduced motion leaves it fully drawn.

### Deploy
The one action, lettered on the print's caption band and boxed in pencil.
- **Shape:** no fill, no border; the mark at 4.5px is the box.
- **Type:** Action voice in Carbon Ink.
- **Hover:** letters turn pencil red; the box redraws at 5.5px.
- **Active:** nudges down 1px. **Disabled (loading):** Soft Graphite, the box removed, progress cursor.

### Film Strip and Frames
- **Strip:** Film Black, 22px top and bottom padding to carry the sprocket rows, 12px sides.
- **Frame:** a borderless button: edge code above, a Frame Black "shot" holding a condensed cream title and a faded cream line (or a 16:9 map still), map name below in 12px caps.
- **States:** unchosen frames sit at 58% opacity; hover 85%; chosen 100% plus the pencil mark. Map stills go from greyscale to part colour on hover to full colour when chosen. Opacity and filter ease over 200 to 260ms.
- **Locked (weapons):** stays readable at 82% opacity, name in Faded Cream struck through with a 1.5px pencil line, `not-allowed` cursor.

### Difficulty Rebate
Bot difficulty printed along the bottom edge of the Mode strip, below a Rebate Line hairline: a dim cream key (BOTS) and 13px condensed caps options at 70% opacity; the chosen one turns cream at full opacity and is circled. On the firing range the row reads "none on the range".

### Enlarged Print
A `figure` with a Print White border and a caption band. The window (`#printWin`) is transparent; `render/hero.js` draws the operator and the class's gun into that box against a radial grey studio backdrop and the canvas is greyscaled while the deploy screen is up. The caption gives the class (Title), gun and its length (tabular), and the mode, map and bots summary. A pencil **scale bar** (open bracket, 2.5px) sits under the gun with its real length on a Print White tag in condensed red numerals.

### Record and Nav
- **Record:** four tabular stats over 11px uppercase labels, with a 3px level bar (ink at 16% for the track, pencil fill growing over 600ms).
- **Pen links:** LOADOUTS and SETTINGS as bare condensed capitals; hover draws a 2px pencil underline 7px below the baseline.

### Sleeves (Loadouts, Settings)
A sheet of Print White laid over the contact sheet, square, with the sleeve shadow. Loadouts slides in from the right edge; Settings centres.
- **Headline** in the 40px condensed voice; section **labels** in 12px spaced caps.
- **Primary button (Done):** no fill, a 3px pencil inset outline; hover turns the letters red. **Ghost button:** Graphite text; hover is ink with a pencil underline.
- **Options (tabs, attachments, perks, killstreaks):** bare condensed text at 72% opacity; hover full opacity with a translucent pencil underline; chosen full opacity and circled.
- **Weapons:** the same film strip and frames as the deploy sheet, two across.
- **Fields:** text input and select are transparent with a 2px ink baseline and a pencil caret; range sliders take ink, checkboxes take pencil.
- **Stat rows:** label, value, diff; gains in a dark green, losses in pencil.

### Focus
Every interactive element on the sheet and sleeves shows a 3px pencil outline 4px clear of it on `:focus-visible`.

## Do's and Don'ts

### Do:
- **Do** mark every current choice with the grease-pencil loop via `markPressed()`, and nothing else.
- **Do** keep the hero and every photograph on the sheet black and white; let colour return only to a chosen map.
- **Do** set names of things in condensed Archivo capitals (62 to 75% width, 700 to 800) and counts in tabular numerals.
- **Do** put new choices on film as numbered frames with edge codes, or as bare pencil-circled options on a sleeve.
- **Do** keep the WebGL clear colour and `--paper` identical (#cfcfcd) so the sheet and the scene are one surface.
- **Do** let the mark draw itself on (520ms, `cubic-bezier(.22,1,.36,1)`) and leave it fully drawn under reduced motion.

### Don't:
- **Don't** fill buttons or chosen items with red, blue or any colour; selection is a drawn mark.
- **Don't** round corners or add borders to frames, prints or sleeves.
- **Don't** add glow, neon or coloured shadows; only paper casts a soft shadow.
- **Don't** bring the HUD's Inter, blue accent or rounded cards into the front end.
- **Don't** add a second accent hue to the sheet.
