# One night with the watchman · Weimar

A 3D map of central Weimar. It opens with a one-minute story, **One night with the watchman**. "Explore the data" leads to two tabs:

- **Walking reach** shows how far you can walk from any point in 5, 10 and 15 minutes, and how many people live there.
- **People in the city** shows a modelled day of walking: when people are out, why, and which routes they use most. It is based on assumptions, not on counts of people.

## One night with the watchman

You choose a quiet night, a festival night or the first snow. Then you follow an old night watchman through five scenes between 19:00 and 7:00. In each one the clock stops, the camera flies to the place he chose, and a card shows his words, what he noticed and why he acted. In the morning he writes a letter of at most 60 words and picks one place to guard. That can't be undone until you close the browser tab.

The choice changes his mood and the look of the map, never the crowd. The story only runs on localhost, because Claude does his thinking there; the published page shows the opening, a note and the data.

## Walking reach

Click on the ground (or on a building) and the app walks the footpath network from the nearest street node. It draws three nested areas in three shades of blue, from dark (5 min) to light (15 min). Buildings that touch an area turn the matching shade. A panel lists, for each time, the number of buildings reached and about how many residents live in the area. Every other building is coloured by its main use, with a legend.

## People in the city

Dots walk through the streets, one per person, coloured by reason: work and school, shopping and errands, food and drink, culture and evening out, strolling. Busier streets are thicker and darker, and the five busiest routes are numbered. The timeline shows walks per hour for a weekday or a weekend day and divides the day into eight named parts, each marked Quiet, Moderate, Busy or Peak.

An old, grumpy and caring **night watchman** looks at this modelled crowd. He leaves lamps at empty places, complains at crowded ones, rings his bell at most once a night, or does nothing, and his log says what he noticed, what he did and why. He only thinks on localhost, through the Claude account of whoever runs the app; the published page says so instead.

The map follows the clock: it gets dark from 19:00 to 21:00 and light from 5:00 to 7:00. **Trees, street lamps and lit windows are illustrative.** They don't show real positions.

## Run it

```
npm install     install the packages (once)
npm run dev     start the app at http://localhost:5173
```

`npm run build` makes the finished site in `dist/`, and `npm run preview` shows that build locally.

On the page:

- the two buttons at the top of the panel switch between the tabs
- in Walking reach, **click** the ground or a building to start a walk there; **Clear** in the panel removes it
- **drag** to orbit, **right-drag** or **shift-drag** to pan, **scroll** to zoom
- in People in the city, **Play / Pause** runs the day, **drag** on the timeline or click a part of the day to jump there, and switch between **Weekday** and **Weekend**

## Publish it

GitHub Pages publishes every push to `main` at `https://<user>.github.io/<repo>/`, through the workflow in `.github/workflows/deploy.yml`. On GitHub, open the repo, then Settings, Pages, and set Source to "GitHub Actions". Every data file is loaded through `import.meta.env.BASE_URL`, so the same code works on localhost and under `/<repo>/`.

## Method: walking reach

- **Start.** The walk starts at the walkable node of `streets.graph.json` nearest to your click. If no walkable street is within 100 m, the panel says so, and a 100 m circle on the map shows the empty search area. The few metres from your click to the start node are not counted.
- **Walking.** Shortest paths along the walkable edges, using each edge's `length` in metres, at 4.8 km/h, which is 80 m per minute: 400 m in 5 minutes, 800 m in 10, 1,200 m in 15. Edges can be walked both ways.
- **Areas.** Each area is every street segment reached in that time, including the reachable part of the last segment (from either end), with a band of 25 m on each side and round ends, joined into one shape. It is not a circle and not a convex hull; blocks the band doesn't reach stay as holes.
- **Buildings.** A building is reached if its footprint touches the area, that is, if it comes within 25 m of a reached street. It is coloured in the shade of the first area it touches.
- **Residents.** From the Zensus 2022 grid of 100 m cells: for every cell that overlaps the area, its population times the share of the cell's area that lies inside. These are added up and rounded to the nearest 10.
- **Cells without a figure.** Some cells have `population: null`: the census published no resident count for them. They are not zero. They are left out of the sum, and the panel shows how many of them overlap each area.
- Each row counts everything within that time, so the 10-minute figures include the 5-minute ones.

## Method: people in the city

**The number of people and their habits are assumptions.** The city kit has no pedestrian counts and no times of day. Only opening hours are real data, where OpenStreetMap has them. The assumptions are all in `src/lib/rhythm.js`: walks per resident per day, the hours of each reason, what attracts people, and the parts of the day. Change them there and the page follows.

- **Where walks start.** Each census cell's residents are shared among its residential buildings by size (footprint × height), and each building uses its nearest street node. Cells that cross the kit edge count only by the share inside. Cells without a figure are left out. A cell with residents but no known residential building puts them at the street node nearest its middle.
- **Where they go.** Floor area by use sets how strongly a place attracts people; for strolling it is the area of parks and squares, with squares counting three times per m². The pull fades with walking distance. Floor area of unknown use, accommodation and transport attract nobody.
- **Opening hours.** `opening_hours.json` holds the shops, cafés, restaurants, bars and culture venues mapped in OpenStreetMap, saved on 24 December 2026; the page never calls OpenStreetMap. A place is matched to the building it stands in and attracts people only while it is open, or for the walk home up to an hour after closing. Several places in one building share its floor area equally. Places without hours, and floor area with no matching place, are treated as open at any hour, as before. Opening hours change where people go, not how many go out.
- **Universities.** `students.json` holds the official student totals for winter semester 2024/25: [Bauhaus-Universität Weimar](https://www.uni-weimar.de/fileadmin/user/uni/zentrale_einrichtungen/zue_universitaetsentwicklung/Flyer/Flyer_BUW_deutsch_2025_VIII.pdf) 4,003 (including 181 on leave) and [Hochschule für Musik Franz Liszt Weimar](https://statistik.thueringen.de/presse/2025/pr_068_25.pdf) 755 (preliminary, state statistics office). They set how strongly the two attract people compared with each other; within each, floor area decides. They don't add walkers: students who live here are already in the census, and where the others live is not in the data. The totals include sites outside the kit area, such as the music school's campus Am Horn.
- **Routes.** Everyone takes the shortest path at 80 m per minute, and goes back home the same way. Adding up all walks gives the walks per hour on each street, averaged over the part of the day.
- **Busiest routes.** Each starts at a very busy street and follows the busiest way on at both ends, until use falls below 60% of that street, the way turns sharply, or it reaches 700 m. Routes shorter than 100 m are skipped. They are ranked by average use. The data has no street names.
- **How busy.** The average walks per hour of a part of the day, compared with the busiest hour of that day: Peak is 80% or more, Busy 50%, Moderate 20%, Quiet less.
- **Night watchman.** He knows the squares and parks of the kit that touch a street. A place is as busy as the busiest street touching it. He thinks when the hour changes, at most once every 10 seconds, after 2 minutes if nothing happens, and never while the tab is hidden. `dev/watchman.js` runs `claude -p` with no tools and gives it the hour, the 3 busiest and 3 emptiest places and his last 5 actions. Claude can only choose from those places. Lamps and the bell are for the night, 19:00 to 7:00; he carries 4 lamps a night and can ring once. He is also told what changed since his last look: if that is nothing much, he does nothing. After 22:00 crowds annoy him more than empty places worry him. What he noticed comes from the model; what he did and why comes from Claude, as fiction. He needs the `claude` command installed and logged in, and uses your Claude account.
- **Kind of night.** The page sends only its name. `dev/watchman.js` turns it into a mood: on a festival night he complains early and reaches for his bell sooner, in the first snow he puts up with crowds and leaves lamps sooner. All three use the same modelled weekday.
- **The story.** The scenes are at 20:00, 22:00, 0:00, 3:00 and 5:00. While you read one, he already thinks about the next, never faster than once every 10 seconds. The clock and the numbers on the cards come from the page. If he says a number that he wasn't given, that sentence is left out.
- **Trees and lamps.** Trees stand in parks, cemeteries and unused green plots, clear of streets and buildings. Lamps stand along the streets that are busiest in the model, and at each square and park he knows. After 23:00 lamps on nearly empty streets dim. When he leaves a lamp, the lamps at that place glow warmer and brighter until 7:00.
- **Dots.** Drawn at random from the same walks, so dots and lines agree. Their number is the number of people the model has walking at that moment. They move about 20 times faster than real walking, separately from the clock, so you can follow them.

## Limits

People in the city:

- It shows a plausible pattern, not observed behaviour. Don't quote its numbers as counts.
- Only residents of the kit area walk. Commuters, students and visitors from elsewhere, and people arriving from the station, are missing, so the real centre and the routes into it are probably busier.
- Everyone takes the shortest path. Slopes, traffic, weather, season, events and pleasant detours are ignored, and so are walks that combine several stops.
- The weekend is an average of Saturday and Sunday, although most shops are closed on Sundays.

Walking reach:

- The walking speed is the same for everyone and everywhere. Slopes, stairs, crossings, traffic lights and opening hours are not taken into account. The network is a drawn pedestrian network, not a survey of every path.
- The 25 m band is a convention. It catches the buildings along a street, and also any building behind them that is closer than 25 m. A building counted as reached doesn't mean its entrance is.
- Residents are assumed to be spread evenly across each 100 m cell. The census also changes small counts slightly at random to protect privacy (the cell-key method), so single cells are approximate. That is why the figures are rounded to 10 and shown as "about".
- Where a cell without a figure overlaps an area, the true number of residents is likely higher than the one shown.
- The kit ends at its bounding box (about 1.3 × 2 km). Streets beyond the edge are not in the data, so near the edge the walk stops at the kit border and the counts are lower than in reality. From a central point, 15 minutes covers most of the kit.
- A building's use is the use with the largest floor area, and floor areas are estimates. One building has no use recorded; it is shown in white.
- Heights run from the ground to the highest point of the roof, and roofs are drawn flat at that height, so pitched roofs look like full boxes.

## Data sources

All data is in `public/data/` and nothing is fetched from the internet. See `public/data/SOURCES.md` for every file and field.

| File | Source | Licence |
| --- | --- | --- |
| `buildings.geojson` | footprints and heights: 3D building models LoD2 of Thuringia; uses: Egor Gaydukov | dl-de/by-2-0 |
| `streets.graph.json` | pedestrian network: Egor Gaydukov | |
| `plots.geojson` | land use per plot (parks and squares): Egor Gaydukov | |
| `zensus.geojson` | Zensus 2022, 100 m grid | dl-de/by-2-0 |
| `opening_hours.json` | opening hours: © OpenStreetMap contributors | ODbL 1.0 |
| `students.json` | student totals: Bauhaus-Universität Weimar, Thüringer Landesamt für Statistik; university buildings: © OpenStreetMap contributors | buildings: ODbL 1.0 |
| `kit.json` | the kit area | |

The map carries this line:

> Buildings: 3D building models LoD2 © GDI-Th (dl-de/by-2-0). Land use and pedestrian network: Egor Gaydukov, InfAU, Bauhaus-Universität Weimar. Census grid: Zensus 2022, © Statistische Ämter des Bundes und der Länder (dl-de/by-2-0).

## What's in here

| Path | What it is |
| --- | --- |
| `src/App.jsx` | the start page: loads the kit, holds the current walk, tab and time, puts the map, panel, legend, timeline and attribution together |
| `src/components/CityScene.jsx` | the 3D view (React Three Fiber): ground, streets, buildings, areas, start pin, mouse controls |
| `src/components/Panel.jsx` | the panel: the tabs, and the walking reach results and method in plain words |
| `src/components/PeoplePanel.jsx` | the panel for people in the city |
| `src/components/PeopleLayer.jsx` | the street use, route numbers and walking dots in the 3D view |
| `src/components/Timeline.jsx` | the chart of the day, play button and weekday / weekend switch |
| `src/components/Legend.jsx` | the legends of both tabs |
| `src/components/WatchmanLog.jsx`, `WatchmanLayer.jsx` | the night watchman's log, and where he stands and his bell on the map |
| `src/components/WatchmanFigure.jsx` | the drawing of the watchman in four poses |
| `src/components/Story.jsx`, `src/lib/story.js`, `useStory.js` | the story: its screens, its timing, and the letter kept for the session |
| `src/components/Scenery.jsx`, `src/lib/greenery.js` | green areas, trees and street lamps, and where they stand |
| `src/components/NightLayers.jsx` | festival lights, falling snow and the mark on the guarded place |
| `src/lib/daylight.js` | sky, light and windows for each time of day |
| `src/lib/watchman.js`, `useWatchman.js` | what he notices, when he thinks and what he remembers |
| `dev/watchman.js` | the local endpoint that asks Claude; only in `npm run dev` |
| `src/lib/kit.js` | loads the data files and turns them into shapes in metres |
| `src/lib/reach.js` | the walk, the 25 m band, the buildings reached and the residents |
| `src/lib/rhythm.js` | all assumptions about when, why and how often people walk |
| `src/lib/people.js` | who walks where, use of each street, the busiest routes |
| `src/lib/buildingMesh.js` | merges all buildings into one 3D mesh, so orbiting stays smooth |
| `src/lib/geometry.js` | small geometry helpers: distances, areas, clipping |
| `src/lib/palette.js` | all colours and the names of the uses |
| `public/data/` | the city kit |
| `.github/workflows/` | builds the app and publishes it to GitHub Pages on every push to `main` |

## How this was made

1. Tools: Claude Code, with the model Claude Opus 5.5 (`claude-opus-5-5`) for walking reach and Claude Opus 5.6 (`claude-opus-5-6`) for people in the city.
2. I decided:
3. The agent did: It read the city kit, wrote the walking, band, building and census calculations and the 3D view, checked the counts against slower brute-force calculations and in a test browser (also under a GitHub Pages sub-path), and wrote this README. It then set the assumed daily rhythm, built the people simulation and its timeline, and checked its street counts against a slower path-by-path sum.
4. I checked:
**I decided:** I decided to add a simulation to the map that shows how the density of people in Weimar changes throughout the day, depending on peak hours.

**I checked:** I checked the opening and closing hours of places in Weimar and the university student numbers to make the simulation more accurate.
