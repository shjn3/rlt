# Rotate Rings level editor

Creates and updates `level-N.json` files. Open the game's `assets/resources/levels` folder to edit its levels.

```sh
npm install
npm run dev        # open the printed address
npm run check      # validate and auto-play every level file
npm run package    # make designer/ to hand to someone without the game project
npm run typecheck
```

The game project is expected at `../rotate-rings`. Set `ROTATE_RINGS` to use another path.

## Where levels are saved

With no folder open, levels save in the browser's localStorage, so they
survive a reload but stay on that computer and that site address, and clearing site data removes them.
Use **Export all (.zip)** to back them up or share them. **Open levels folder** saves there instead, and
**Open recent** lists the last five folders (Chrome and Edge only).

## For designers

`npm run package` makes `designer/`: `level-editor.html`, a copy of the levels and `README.txt` (from
`DESIGNER.txt`). The HTML file holds the whole editor, including a minified copy of the game's parsing, shape and
collision code, so run it again after those change. It opens by double-click and works on a folder of level files.

To take their work back, open the game's levels folder, click **Import files**, choose their `level-N.json` files, check, then
**Save all**. A file replaces the level with the same number (one undo step) or is added.

## Using it

- **Level list:** ✓ valid or ✗ invalid (errors, or no solution found by a check), the open level in blue. **+** adds
  a level. 🗑 deletes one after asking: later levels move down a number and `levelCount` drops. It writes at once,
  needs other levels saved first, and Ctrl+Z cannot undo it.
- **+ and Duplicate** make the next number. After saving it into the game, set `levelCount` in
  `config/GameSettings.ts` to match (also after deleting a level). Then open Cocos Creator so it writes the `.meta` file, and commit both.
- **Stats:** a panel next to the level list you can hide or show (click its title), with the number of rings and sticks by shape, locks, single latches and markers in the level.
- **Problems:** errors, including a lock or latch off its element, mark the level invalid but do not block saving; warnings cover unlinked elements, overlaps and
  elements off screen. Elements with a problem get a red outline. **Check level** also searches for a solution.
- **Find solution** (or Check level): lists the moves that clear the level. **Play solution** animates them; click a
  move to watch from there, and Stop returns to editing. "No solution found" is a strong hint, not proof: the
  search tries positions in steps and stops after 5 seconds.
- **Sticks:** they turn to any angle with their latches. In play a stick never turns: it slides along its latches, or,
  with none, along its edge under the ring lock that holds it. A latch stays on its stick and slides along the edge
  it is on; a new U-stick gets one on each leg, a line or L-stick gets one.
- **Magnet (M):** catches centres, stick ends, alignment lines and 45 degree angles, and puts a lock or latch on
  its element. A sliding latch catches the middle and ends of its edge and lines up with other elements. Hold Alt to drag freely. **Grid** applies when nothing catches.
- **Stop pins:** **Add stop pin** on a circle or arc puts a peg on its band. It turns with the ring, holds nothing,
  and blocks other elements. Drag its white dot to move it, or away from and towards the band to lengthen or shorten it; drag inside the
  ring to point it inward.
- **Board:** click to select, drag to move, turn it with the Rotate tool. A stick takes its latches along. Drag a lock to place it on its target;
  its angle follows. Drag the white dots to shape a bezier.
- **Select all (Ctrl+A):** drag a corner of the frame, or use the panel, to scale the level about its middle: radii,
  every stick edge and bend, curves, band thickness, and the positions of everything.
- **Transform tools (under the board):** **Move (W)** shows a red and a green arrow that move the selected element
  along one axis; **Rotate (E)** shows a dashed circle to drag round; **Scale (S)** shows a frame. On an L-stick or U-stick, the
  yellow dots pull one arm or leg on its own, or widen a line or U-stick (hold Shift to move only that side). Drag a corner to
  resize it about its centre, or type a `scale %` in the panel. Its locks stay on what they hold; a lock another
  element has on it is not moved, so it can come off.
- **Settings:** UI size, 90% to 175%, for larger text, buttons and panels. It is remembered in the browser.
- **Random level:** choose how many elements (up to 15), which shapes and their percents (or random percents), and which colours. Only a
  level that passes the check and that the solver clears is used, as a new level or in place of the open one (Ctrl+Z
  brings that back). The layout is a grid: rings hold their neighbours, sticks get their latches, and linked rings never share a colour
  (`src/edit/random.ts`).
- **Levels list:** search by number, or show only valid, invalid or unsaved levels, or those with sticks, locks or
  latches. A page holds 15 levels; opening a level turns to its page.
- **Select some:** drag a box from empty board over elements (Shift adds to the selection), Shift+click them, or press Shift+A and click them (Esc ends). Scale, drag, arrow keys and
  Delete then act on those, with their locks and latches. A lock between a selected and an unselected element can
  come off its target; Problems shows it.
- **Quick lock (L):** select the element that carries the lock, press L, then click the element it should hold.
  Esc, L again or a click on empty board cancels.
- **Mirror copy:** select one or more elements and click a Mirror copy button in the panel. The vertical line
  flips left to right, the horizontal one top to bottom, across the board's centre line, or beside the selection
  when that line runs through it.
- **Align:** with several selected, the panel has buttons to line up their edges or centres, and, from three, to space
  them evenly.
- **Equal lock hands:** select circles and arcs that lock each other (or Ctrl+A). The button moves them so every
  hand between them has the average length, or type a `lock hand length`. Locks are set square on their targets.
- **Tool keys:** 1 arc, 2 line, 3 circle, 4 L-stick.
- **Skin keys:** Shift+1 to 8 colour the selected elements orange, cyan, green, blue, purple, red, dark green or dark blue; [ and ] step to the previous or next.
- **Eyedropper (I):** select elements, press I, then click the one whose colour they should take.
- **Tools:** a Create button holds its element, shown faded under the pointer; each click places one. V or Esc returns
  to the select tool. [ and ] make what you are about to place smaller or bigger, by 10%. With the arc
  or a stick tool, R turns it 45° anticlockwise and T turns it clockwise.
- **Arrow keys:** move the selection by 1, or by 10 with Shift. A latch slides along its stick.
- **Auto play:** solves and plays the open level, then each level after it. It stops at one with errors or no
  solution found, or when you press A or Stop, or open another level.
- **Auto fix:** when a level overlaps, leaves the screen or has no solution, Auto play first changes its spacing and element size (Ctrl+Z undoes it). It can take up to a minute.
- **Shuffle colours:** swaps the level's colours as groups. Each level has one band width, `thickness`, set in the properties panel on the right; without it the game's `GameSettings.ring.thickness` is used.
- **IDs (Shift+I):** shows or hides each element's id on the board.
- **Create and Elements panels:** under Stats. Click a title to hide or show. Elements lists everything with its locks
  and latches; click a line to select it.
- **Zoom:** mouse wheel, the − / + buttons or the - and + keys; 0 or the percentage fits the screen. Drag with
  Space held, or with the middle button, to move the view.
- **Playtest:** drag rings as a player would. R restarts.
- **Shortcuts (?):** lists every key and mouse action.
- **Keys:** Ctrl+J duplicate the element, Ctrl+C / Ctrl+V copy and paste it (also into another level; a single ring
  comes without its locks, while several keep the locks between them), Ctrl+S save, Ctrl+Z / Ctrl+Y undo and redo, Delete removes the selection.
- **Level JSON:** for anything without a form, such as composite segments or a custom color.

## What matches the game

Parsing, ring building, shapes, collisions, locks, latches and pin stops run the game's own scripts.
`src/shim/` stands in for the engine; `src/shim/RingObject.ts` and `src/play/Playtest.ts` repeat the movement
and release rules of `RingObject` and `LevelController`, so change them together. Art, effects and the shake of
a held ring are not reproduced, and ball-mode levels cannot be played.
