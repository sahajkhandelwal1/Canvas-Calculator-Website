# Canvas Plus V2 design archive

Open [index.html](index.html) in a browser from a local checkout. GitHub displays the HTML source. For a local server, run `python3 -m http.server 8080 --bind 127.0.0.1` from the repository root and open [the archive](http://127.0.0.1:8080/Canvas-Grade-Calculator/prototypes/). Some icons and scripts may require internet access. All examples use sample data. Never enter a real Canvas token in a preview.

## Selected direction

- **Identity** — Keep Almanac’s sunrise and open-book mark, landscape photography and warm neutral palette. Use restrained serif headings and sans-serif controls. Avoid bright blue accents and rounded tiles. The Almanac login is the visual reference in [the original comparison](canvas-plus-concepts.html).
- **[Homepage](course-overview.html)** — Combine Ledger’s collapsible sidebar with Almanac’s visual style. Prioritize large, clickable horizontal course rows. Show the subject illustration, course name, percentage and letter grade. Keep assignments in Due today, Assignments and Calendar. Leave trend graphs out. Support general and assignment notes, including pinned notes.
- **[Course page](inline-calculator.html)** — Keep actual and hypothetical scores side by side. Show pending changes until Calculate or Enter, preserve the previous result during calculation, then show the projected grade and percentage-point change. Reset scores clears the scenario. Try 98/100 on the sample calculus final to move from 91.93% to 93.53%.

The calculator preview also contains the selected home screen. Choose **My courses** to walk through both screens together. The separate homepage snapshot preserves its earlier course drill-down. The screens are design references, independent of the deployed application.

## Iterations

1. [Research](canvas-plus-research.html) documents the original UI review and references. Later decisions above supersede earlier recommendations.
2. [Brand and login concepts](canvas-plus-concepts.html) compare Ledger, Almanac and Relay. Relay is archived only.
3. [Combined workspace](canvas-plus-almanac-workspace.html) explores a grid, sidebar calendar and notes.
4. [Horizontal layouts](horizontal-home.html) compare Course directory, Split agenda and Focus.
5. [Expandable directory](course-directory.html) tries inline assignment details before their removal.
6. [Gradebook alternatives](course-studios.html) compare inline editing, a slider and a target calculator. Only the inline layout with manual calculation was selected.

## Implementation notes

The preview uses sample weights and a simulated 650 ms delay to illustrate feedback. In the app, use the existing grade engine and real loading state. Keep score changes local once course data is loaded. Preserve drop rules, semester filtering, grouping and regrade behavior. Reuse cached course data and measure Canvas fetch time separately from local calculations. The preview does not benchmark Render or change the live app.
