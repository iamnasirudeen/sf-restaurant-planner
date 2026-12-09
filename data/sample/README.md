# Knowledge base sample

48 of the KB's 782 restaurants, exported by `npm run kb:sample` (apps/api/scripts/export-sample.ts):

- `restaurants.jsonl`: one restaurant per line, every column plus every **Fact** behind it, each with its quote, source URL, source type, extraction method, retrieval date, TTL and whether it was fresh at export.
- `restaurants.csv`: the same restaurants, one row each, without the facts.
- `stats.json`: coverage numbers for the **whole** KB, not just the sample.

The sample is chosen in code, not by hand: in each deep neighborhood (Mission, Tenderloin, Hayes Valley), the 10 readable sites with the most facts; then 6 deep-tier restaurants whose site blocked us or was dead; the 4 restaurants the eval write-ups mention; and 10 basic-tier restaurants from the thin test areas (Sunset/Parkside, Bayview Hunters Point, North Beach).

## How the KB was built

1. **OpenStreetMap** (Overpass, SF bounding box, snapshot 2026-12-09): `amenity=restaurant` plus independent `fast_food`, kept only with **both a phone and a website** (the brief requires both). 782 of 3,231 places pass. Each one is placed in a DataSF Analysis Neighborhood by point-in-polygon. OSM tags become facts with `sourceType: OSM`.
2. **Restaurant websites**, deep tier only (189 restaurants): a polite crawler (robots.txt, honest User-Agent, 1 s between requests per site, no bot-protection evasion) fetches the home page and up to 3 menu/hours/contact pages. 123 sites were readable; 27 blocked us, 23 were dead, 15 had almost no text, 1 disallowed us.
3. **Extraction** (`anthropic/claude-haiku-5.5`, 128 calls, about $0.19 for the whole deep tier): the model is told which branch the entry is and reports facts with verbatim quotes. Code keeps a fact only if every quote is on the page **and** the quote shows the value (the times, the prices, the allergen named). 676 facts kept, 39 rejected (docs/DECISIONS.md D17, D20, D24).

Restaurants found on the live web at query time are not added to the KB; they appear in that run's evidence only.

## Fields: why each is kept, and what it costs to keep accurate

| Field | Why we keep it | Cost to keep accurate | TTL |
|---|---|---|---|
| name, address, lat/lng, neighborhood | Identity; the location filter | Low: rarely changes | 365 d |
| phone, website | Required by the brief; lets the user call ahead and a reviewer check us | Low: re-crawl shows a dead site (`websiteStatus`) | 180 d |
| cuisines | Main retrieval filter | Low | 365 d |
| price (cheapest and dearest main, or a stated `$$`) | Budget is a hard requirement | Medium: menus change about quarterly; only 55 of 189 deep sites show prices as text | 90 d |
| weekly hours (OSM `opening_hours` syntax) | Date and time are hard requirements | **High**: they change often. Never trusted on a holiday | 21 d |
| holiday hours (`hours.special`) | The brief's example is Christmas Day; a site saying "Closed Christmas Day" settles it | High: sites keep last year's notice up, so the web is still checked on holidays | 21 d |
| dietary options (vegan, vegetarian, pescatarian, gluten-free, dairy-free, halal, kosher), each `yes / limited / no` with a quote | The core of the product: one table that works for every diner | Medium-high: halal and kosher count only when those words appear | 90 d |
| allergen statements, and the site's general allergy policy | Safety context for the user | High risk, so never used to verify anything: every allergy stays "confirm with the restaurant" (D19) | 90 d |
| reservations (policy, max party size, booking platform link) | A group of 8+ needs to know whether it can book | Low for the platform link (detected, no model); medium for policies | 90 d |
| style tags (casual, upscale, lively, quiet, outdoor seating, family-friendly) | Soft preference from the form | Low-medium, extracted by the model with a quote | 180 d |
| menu highlights (up to 6 dish names found verbatim on the site) | Full-text search on soft preferences ("dumplings"), and concrete reasons in the answer | Medium | 90 d |
| permanently closed | A closed restaurant must never be recommended | Low: set only when the site says so; a dead site is flagged separately | 180 d |
| websiteStatus (`ok / blocked / unreachable / little_text / robots`) | Tells the agent which KB entries are thin, and a dead site hints the place may have closed | Low: set by each crawl | per crawl |

Not kept: ratings and reviews (licensed data that changes constantly and says little about dietary or group fit), full menus, and anything from Google Places or Yelp (their terms restrict storage; they can appear only as cited search results during a run).

## Attribution

Restaurant names, locations, phone numbers, websites, cuisines and some hours and diet tags come from OpenStreetMap: © OpenStreetMap contributors, available under the Open Database License (ODbL). Neighborhood boundaries: DataSF, Analysis Neighborhoods. Quotes from restaurant websites are short excerpts kept as evidence for a single fact each.
