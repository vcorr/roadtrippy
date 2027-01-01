# RoadTrippy

When should we leave, and which way should we go? Pick a start (or leave it empty for where you are), a destination and a day; leaving now is the default. One search brings every day the forecast reaches, so changing the day or hour afterwards is instant.

The answer is a map. Each road is coloured by how it would drive, from green (good) through yellow and orange to red (avoid), on a map that is dark where you would drive in the dark, with small signs for rain, snow and fog, and FMI's warning areas in yellow.

RoadTrippy ranks the departures and roads by the weather you would meet *at the hour you reach each place*. A slider then lets you move the departure and watch the storm slide off the route, or onto it. The bars above it have one height for each verdict, and the day cards show the whole day in a line, fainter the further off it is. When another departure would be clearly better, one line says so. The slider follows the best road for each hour until you tap another road to hold it; tapping the best one lets go again. Darkness is shown too: a black outline on the road, and night shading behind the bars. Roads over a tenth slower than the quickest are left out. Finland only, because that is where the data is good.

The app speaks Finnish, with a switch to English beside the warnings and sources. All its words are in `public/text.js`. When one road is clearly better, it says why: the largest difference between it and its closest rival.

## Run it

You need Node 20 or newer and a [GraphHopper](https://www.graphhopper.com/) API key. There is nothing to install.

```sh
echo "GRAPHHOPPER_API_KEY=your-key" > .env
npm start        # http://127.0.0.1:8000
npm test
```

`PORT` and `HOST` can be set too. The key stays on the server. There is no login, so anyone who can reach the server can spend your GraphHopper quota.

To host it on Vercel, import the repository, add `GRAPHHOPPER_API_KEY` as an environment variable, and set Deployment Protection to All Deployments so that only you can open it. `vercel.json` and `api/plan.js` do the rest.

## Where the facts come from

| What | Source | Reach |
|---|---|---|
| Rain, snow, temperature, gusts, fog | FMI edited forecast | about 10 days |
| Visibility, second opinion on rain and snow | FMI MEPS model | about 60 hours |
| Official warnings, by area | FMI CAP feed | 5 days |
| Road-surface forecast, numbered roads | Fintraffic / Digitraffic (version 2, detailed sections) | about 12 hours |
| Road works, closures and incidents | Fintraffic / Digitraffic | as announced |
| Roads and driving times | GraphHopper | |
| Coastline and lakes | [Natural Earth](https://www.naturalearthdata.com/), public domain, simplified into `public/base.json` | |

The map is drawn with [Leaflet](https://leafletjs.com/), kept in `public/vendor`. No tile service is needed.

## How a drive is judged

Every road is sampled about every 20 km, and each point gets a grade. The rules are in `grade()` in `public/core.js`:

- **Take care:** light snow or sleet, rain of 0.3 mm/h or more, likely fog (visibility under 2 km in MEPS, or FMI's densest fog class where MEPS does not reach), gusts of 15 m/s, a yellow warning, or a road that was wet within six hours and is now at +0.5 °C or colder.
- **Poor:** snow of 0.5 mm/h (as water), sleet of 0.3 mm/h, rain at 0 to +1 °C, rain of 4 mm/h, gusts of 20 m/s, an orange warning, or a poor road surface (forecast, or at last report).
- **Avoid:** snow of 1.5 mm/h, freezing rain, gusts of 25 m/s, a red warning, or a very poor road surface.

An hour costs 0, 1, 4 or 20 points by grade. Each hour of driving adds 0.3, each dark hour 0.15 and each hour between 23:00 and 05:00 another 1.5. Time lost at road works costs 2 points an hour, and a closed road 20. Between near-equal hours, daylight decides. The lowest total wins. Roads within a twelfth of a point per driving hour of each other are called much the same, and the quicker is shown. The verdict is for the whole drive: poor needs twenty bad minutes or a tenth of the drive, and any stretch to avoid, or a closed road, makes it one to avoid. The bars show the verdict for each hour of the day. Stops are part of the drive: the traveller picks a town and a length, or half an hour is assumed after every two and a half, and everything after a stop is judged at the later hour. A stop in a town that only some roads pass rules out the others. These thresholds are judgement, not science: change them there, and the tests will tell you what moved.

## Limits

- The panel gives two halves of the verdict: the weather (FMI, warnings included) and the road (Fintraffic's surface forecast, with a link to its own map). The overall verdict counts both.
- The road-surface forecast ends after about 12 hours. If its last word is poor, that is assumed to hold for every drive leaving the same day, and the page says so; later days are judged on weather alone.
- Each stretch of about 20 km counts as bad as at least a third of it is. A stretch Fintraffic says nothing about is shown as having no data, and near freezing it counts as "take care", never as fine.
- The best hour of a day is one with the best verdict; only then do shorter trouble and daylight decide.
- Fog is hard to forecast, so it never counts for more than "take care". On 27 December 2026, between 05:00 and 09:00, 98 stations gave 173 hours in FMI's densest fog class, and visibility was measured under 1 km in 6 of them. That is one morning: worth repeating.
- Flood warnings are not included: FMI's app shows them, but they are not in the CAP feed used here.
- Inflected Finnish names ("Tampereelta") are understood for the towns in `public/places.js`; any other place or address in Finland works in its basic form.
- Driving times ignore the weather, and the app knows nothing of chargers or of how far a car gets.
- Up close the bundled coastline and lakes are coarse.
- The day-ahead ranking does not know about ploughing, salting or traffic.
