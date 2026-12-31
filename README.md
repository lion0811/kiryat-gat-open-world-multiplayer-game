# קריית גת אונליין / Kiryat Gat Online

Open-world multiplayer game on the real map of Kiryat Gat. three.js client with no build step, Node.js + WebSocket server.

## Run
    npm install
    npm start            # http://localhost:8080   (PORT, DATA_DIR, MAX_PLAYERS are optional env vars)

Friends on the same network open `http://<your-ip>:8080`. For the internet, host it on any Node server behind HTTPS (HTTPS is also what lets browsers use the microphone for voice chat; players behind strict NATs may also need a TURN server, set in `client/js/net.js`). Saves and race scores are stored in `server/data/`.

## Layout
- `client/js/world/` map data, ground, buildings, props, sky and weather
- `client/js/` cars, vehicle (physics), traffic, peds, people, player, law, missions, content (all story text), net, remote, ui, map, audio
- `server/server.js` static host, rooms, sync, saves, scores
- `tools/` map compiler (Overture Maps -> `client/data`), texture and character conversion, `tools/dev` browser tests

Positions are client-authoritative: fine among friends, not cheat-proof.

## Data accuracy
Streets, building outlines, stops, places and names come from open map data. Only about 39 buildings have a recorded floor count; other heights, and all facades, colours, trees and street furniture along roads, are estimated.

## Licences
The game code is MIT licensed, see `LICENSE`. That does not cover the third-party data and assets below, which keep their own licences.

Map: (c) OpenStreetMap contributors (ODbL) via Overture Maps Foundation; some building outlines Microsoft ML Buildings (ODbL). Imagery: contains modified Copernicus Sentinel data 2026. Elevation: Terrain Tiles (AWS Open Data). Characters: Microsoft Rocketbox (MIT). three.js (MIT). Fonts: Karantina, Assistant (OFL).

Full licence texts for the bundled characters, fonts and three.js are in `client/licenses/`.
