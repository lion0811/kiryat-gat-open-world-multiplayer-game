# קריית גת אונליין / Kiryat Gat Online

Open-world multiplayer game on the real map of Kiryat Gat. three.js client with no build step, Node.js + WebSocket server.

## Run
    npm install
    npm start            # http://localhost:8080   (PORT, DATA_DIR, MAX_PLAYERS are optional env vars)

Friends on the same network open `http://<your-ip>:8080`. For the internet, host it on any Node server behind HTTPS (HTTPS is also what lets browsers use the microphone for voice chat; players behind strict NATs may also need a TURN server, set in `client/js/net.js`). Saves and race scores are stored in `server/data/`.

## Layout
- `client/js/world/` map data, ground, buildings, props, sky and weather; `venues.js` is the engine for places you can enter (floors, stairs, lifts, shops) and `places.js` builds them: Lev HaIr mall, BIG Carmei Gat with its car park, Reisdor, the old BIG, Beit Gavriel, I-Solomon, petrol stations, the Sportek, padel courts and playgrounds; `roads.js` adds humps, traffic signs and give-way marks, `fill.js` the fields and plots; `landmarks.js` holds civic buildings modelled after photos
- Image: `ik.js` (feet on kerbs and slopes, hands on handlebars and long guns), `post.js` (planar reflection on wet ground and polished floors, sun shafts, street lamp light in the haze, motion blur of the camera and of each vehicle, ACES colour grade), `fx.js` (particle simulation with a swirling wind), `world/kit.js` (roughness and metalness per part, sunlight through cloth), `world/fill.js` (GPU instancing, only for the empty fields around the city).
- `client/js/` cars, vehicle (physics), traffic, peds, people, player, ragdoll (falling bodies), pose and combat (blows, weapons), law (five stars, lines of sight), missions, content (all story text), net, remote, ui, map, audio
- `server/server.js` static host, rooms, sync, saves, scores
- `tools/` map compiler (`build_world.py`, then `build_campus.py` and `build_parks.py`: Overture Maps -> `client/data`), `fill.py` (fields and city plots), `parking.py` (fewer parked cars, none in a lane), `anims.mjs` (motion clips from the Rocketbox FBX files), texture and character conversion, `tools/dev` browser tests

Positions are client-authoritative: fine among friends, not cheat-proof.

The city is shared: each player simulates the traffic, police, pedestrians and left-behind cars near them, and `client/js/share.js` shows those to everyone else, so friends see and can hit or take the same cars.

## Tests
`npm test` runs the two-player test. Run any other with `node tools/dev/play.mjs $PWD/tools/dev/test-<name>.mjs` (needs Playwright with Chromium): shared-city, coop-chase, events, reverse, fx (image effects), graphics (inverse kinematics, motion blur boxes, lamp haze, fields), city (schools, shops, memory), venues (walking through the malls, lifts, stairs, underground parking), crowd, rigs (suspension, crashes, puddles, traffic paths, slow motion), jobs, missions, races, police, combat (blows, weapons, stars), roundabouts, roads (humps, signs), chapter1 to chapter5 (the long story), save, chat, voice, input-ui, room (the claude.ai build).

## Data accuracy
Speed humps and the position of most traffic signs follow the road rules, not a survey. Which crop grows in a field is guessed from the colour of a satellite picture, and the gardens, fenced plots and recycling corners on free city ground are invented. School entrances follow two building types seen in openly licensed photos from the 1960s and 70s plus an invented modern one; which school got which is a guess by age. Shop signs carry the real names, but their artwork, pictograms and second lines are made up, and the chains' colours come from memory; none of it was traced from Street View.

The weapon shop and every gang are made up; there is no such shop in the city.

Streets, building outlines, stops, places and names come from open map data. Only about 39 buildings have a recorded floor count; other heights, and all facades, colours, shop interiors, school fences and gates, trees and street furniture along roads, are estimated. The layouts inside the malls, which shop is on which floor, the positions of the Sportek equipment and padel courts, and many playgrounds are estimated too. Shops whose real name is not known carry a general name such as "shoes".

The picture is built up over several frames (temporal anti-aliasing with upscaling): the game draws 50-100% of the pixels, depending on the computer, and always shows a smooth image at the full resolution of the screen.

The city library, Yad Labanim, the Tnufa centre, the culture hall, Beit Pollak, founders' square, the entrance ring, the lady with the hat, the harp memorial, the park pond with its olive tree, the Ethiopian Jewry memorial, the battalion 33 memorial, the south gate sculpture, the falafel stands, the green street signs, the Intel halls, the welcome sculpture and the look of the Carmei Gat towers were modelled by hand after photos on Wikimedia Commons (many from the PikiWiki Israel project, CC BY 2.5, for example those by Shlomo Roded); no photo is included in the game. The exact spot of the welcome sculpture is estimated.

## Licences
The game code is MIT licensed, see `LICENSE`. That does not cover the third-party data and assets below, which keep their own licences.

Map: (c) OpenStreetMap contributors (ODbL) via Overture Maps Foundation; some building outlines Microsoft ML Buildings (ODbL). Imagery: contains modified Copernicus Sentinel data 2026. Elevation: Terrain Tiles (AWS Open Data). Characters: Microsoft Rocketbox (MIT). three.js (MIT). Scanned walls, roof tiles, bark and leaves: Poly Haven (CC0), prepared by `tools/scans.py`. Fonts: Karantina, Assistant (OFL).

Full licence texts for the bundled characters, fonts and three.js are in `client/licenses/`.
