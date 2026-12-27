# Forecast Methodology

[![English](https://img.shields.io/badge/-English-blue)](https://github.com/sergeiown/Alert_Server/blob/main/docs/forecast-methodology-en.md)
[![Українська](https://img.shields.io/badge/-%D0%A3%D0%BA%D1%80%D0%B0%D1%97%D0%BD%D1%81%D1%8C%D0%BA%D0%B0-lightgrey)](https://github.com/sergeiown/Alert_Server/blob/main/docs/forecast-methodology-uk.md)

How the forecast works: where the data comes from, how the odds of the next alert are estimated, how well that turns out and where it stops working. The short version: this is statistics, not a crystal ball, and the page tries to be honest about the difference.

## 1. Where the data comes from

The alert history lives in one archive on the project's server, not on each computer. It is fed by:

- **Live alerts.** Every alert the server sees while it polls [alerts.in.ua](https://alerts.in.ua/) is stored with its start and end time.
- **Regional backfill.** On start, and then every few hours, the server asks the same API for the last month of every region, so a restart leaves no holes.
- **Imported history.** Older records, region level, back to February 2022, were imported once. They feed the all-time counters and the average durations. The forecast itself looks only at the last month: things change too fast for 2023 to have an opinion about tonight.

The app keeps no history of its own. It asks the server for a finished forecast for each of your regions.

**Which alerts count for a place?** All that cover it. A region counts everything inside it. A district also counts alerts declared for the whole region and for the communities inside the district. A community counts the alerts of its district and its region. The exception is a big city that gets alerts of its own, such as Kharkiv or Mykolaiv: it counts only those and the alerts of the whole region. Which cities live like that is not a fixed list, the server works it out from the last two weeks of the archive.

**One raid, one wave.** Several districts often declare the same raid within seconds of each other. Alerts of one type that start within three minutes are counted as one, otherwise a single raid would look like ten.

## 2. How the odds are estimated

The model answers one question: if it is quiet right now, what are the odds that an alert starts within the next 1, 2, 3, 6, 12 or 24 hours?

**Step one, the usual level.** Take every quiet hour of the last 30 days in this place and look how often an alert started within the next so many hours. That share is already a decent forecast, and a modest one: a region with two alerts a month will not suddenly get a scary number.

**Step two, what is different right now.** The usual level is nudged up or down by:

- the last week compared with the month;
- the last 24 and the last 6 hours compared with the usual pace;
- how long the quiet has lasted;
- the hour of the day (this pattern is taken from the whole country, because a single region has too few alerts to tell a habit from a coincidence);
- the neighbouring regions: which of them are under an alert, and where one started within the last hour;
- how restless the whole country is compared with its usual self;
- for Kyiv, districts and communities: whether the region around them is under an alert.

How hard each nudge pushes is nobody's guess. The weights are fitted by a plain logistic regression on the archive since 31 August 2026, when it became detailed down to districts, separately for regions and for smaller places. The [script that does it](../alert-proxy-node/scripts/fit-forecast.js) prints the check from the next section, so every refit has to pass the same exam.

**Other alert types**, such as shelling, stop at step one. The nudges were tried on them and made things worse.

**While an alert is active**, the forecast counts as if it ended this very minute. An alert that has been on for more than two days is treated as background: it says nothing about the next one.

## 3. How good is it

It was checked the only fair way: every week was predicted with weights fitted strictly on the weeks before it, and then compared with what really happened. Seven weeks, about 47,000 checks of the 3-hour window:

| The forecast said | It happened in regions | It happened in districts |
| ---: | ---: | ---: |
| 5% | 7% | 5% |
| 15% | 14% | 15% |
| 25% | 22% | 25% |
| 35% | 34% | 35% |
| 45% | 45% | 44% |
| 55% | 55% | 54% |
| 65% | 66% | 65% |
| 75% | 73% | 71% |
| 85% | 82% | 84% |
| 95% | 93% | 94% |

What else came out of it:

- **Against the plain usual level** from step one, the error is 6 to 8 percent smaller. Against the previous version of this model it is 13 percent smaller, and that one was also far too sure of itself: when it said 65%, the alert came 50 times out of 100.
- **The named time** ("in about 2 hours") is a median: half of the alerts should come earlier and half later. In reality 46 to 53 percent came earlier.
- **The "typically" range** is meant to hold the middle half of the cases. In reality it holds 39 to 47 percent.
- **A forecast notification** with the default two-hour window comes true within those two hours in 45 cases out of 100 in Kyiv, where a random moment gives 28. In Kyiv region it is 80 out of 100, but a random moment there already gives 79: alerts are simply that frequent.

In other words, the forecast knows rather well how restless a place is, and a little about the next few hours. It knows nothing about a raid being prepared for tonight. Those who do know are not in the habit of publishing it.

## 4. What you see in the app

1. **The Alert forecast window**, one card per region:
   - *Probability* is the chance of at least one alert within the next 3 hours. Not for the whole day, because for a busy region "today" is always 100%, which is true and useless.
   - *In about* is the median from the previous section, and *typically* is the range around it: in a quarter of the cases the alert comes before it, in a quarter after it. The range is wide because reality is. When the median is more than a day away, the text says just that instead of pretending to be precise.
   - *Estimated number of alerts today* is what has already been recorded, plus the rest of the day at a pace halfway between the last week and the last 24 hours.
   - The most common time and weekday, the intervals and the counters describe the past and do not affect the forecast.
   - Cards go from the soonest expected alert to the furthest, active alerts always on top. If you track both a region and one of its districts, the list shows only the region. While an alert is active, the card shows when it started, how long it has lasted and how long such alerts usually last.
2. **Forecast notifications** appear when the median falls inside the window you set, two hours by default. In plain words: an alert within that time is more likely than not. If many regions qualify at once, only the nearest few are named.
3. **The tray popup** shows the same number in a short list. It moves with every update, so treat it as a hint and not as a countdown.

Current alerts are a separate, instant channel and have nothing to do with any of this.

## 5. Known limits

- **No outside signals.** Only the history of alerts. The live targets from the map were tried as well: they improved the error by less than one percent, so they stayed on the map.
- **The day of the week does not count.** It did in the previous version. On the archive it adds nothing.
- **Rare situations are rare.** A busy region that stays silent for more than a day happens only a handful of times a season, so in such a lull the estimate is rougher than usual.
- **A region is the sum of its districts.** "An alert in the region" may well be at its far end. If that matters, track your own district.
- **Statistics always look back.** The weights are refitted from time to time and the last month always speaks the loudest, but a sudden change in the aggressor's shameful habits becomes visible only after it has happened.
