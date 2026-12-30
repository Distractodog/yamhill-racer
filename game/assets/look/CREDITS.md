# Surfaces of the detailed look

All pictures are from Poly Haven and are CC0 (public domain): https://polyhaven.com/license
`tools/build_look.py` made them smaller, gave them one mean colour and packed colour, height and relief.

| File | Surface | Source |
|---|---|---|
| `0c`, `0n` | grass | https://polyhaven.com/a/leafy_grass |
| `1c`, `1n` | dry grass | https://polyhaven.com/a/withered_grass |
| `2c`, `2n` | field soil | https://polyhaven.com/a/farm_soil |
| `3c`, `3n` | forest floor | https://polyhaven.com/a/forest_leaves_03 |
| `4c`, `4n` | gravel | https://polyhaven.com/a/gravel_floor_02 |
| `5c`, `5n` | rock | https://polyhaven.com/a/rock_face_03 |
| `6c`, `6n` | asphalt | https://polyhaven.com/a/asphalt_04 |
| `7c`, `7n` | dirt road | https://polyhaven.com/a/stony_dirt_path |
| `8c`, `8n` | concrete | https://polyhaven.com/a/concrete_floor_worn_001 |
| `9c`, `9n` | brick | https://polyhaven.com/a/red_brick_03 |
| `10c`, `10n` | render | https://polyhaven.com/a/white_stucco_02 |
| `11c`, `11n` | shingles | https://polyhaven.com/a/grey_roof_01 |
| `marks` | cracks and noise | made by `tools/build_look.py` |
# Pictures of the detailed look (?look=real): trees and plants

Everything here is made from CC0 scans (public domain, https://creativecommons.org/publicdomain/zero/1.0/): no
attribution needed, kept for the record. Nothing is used as downloaded: `tools/look/bake_cards.mjs` arranges the scanned
twigs, leaves and grasses into branch cards and `tools/look/pack_look.py` packs them.

| Files | Made from | Source | Licence |
| --- | --- | --- | --- |
| leaves*.webp: fir boughs | Fir Sapling | https://polyhaven.com/a/fir_sapling | CC0 |
| leaves*.webp: cedar and grand fir sprays | LeafSet019 | https://ambientcg.com/view?id=LeafSet019 | CC0 |
| leaves*.webp: oak | LeafSet016 | https://ambientcg.com/view?id=LeafSet016 | CC0 |
| leaves*.webp: maple | LeafSet010 | https://ambientcg.com/view?id=LeafSet010 | CC0 |
| leaves*.webp: alder, bushes | LeafSet024 | https://ambientcg.com/view?id=LeafSet024 | CC0 |
| leaves*.webp: poplar | LeafSet023 | https://ambientcg.com/view?id=LeafSet023 | CC0 |
| leaves*.webp: green and tall grass | Grass Medium 01 | https://polyhaven.com/a/grass_medium_01 | CC0 |
| leaves*.webp: dry grass | Grass Medium 02 | https://polyhaven.com/a/grass_medium_02 | CC0 |
| leaves*.webp: fern | Fern 02 | https://polyhaven.com/a/fern_02 | CC0 |
| leaves*.webp: bare twigs | drawn by bake_cards.html | – | own |
| bark*.webp: fir | Bark Brown 02 | https://polyhaven.com/a/bark_brown_02 | CC0 |
| bark*.webp: oak | Tree Bark 03 | https://polyhaven.com/a/tree_bark_03 | CC0 |
| bark*.webp: alder | Sakura Bark | https://polyhaven.com/a/sakura_bark | CC0 |
| bark*.webp: maple, poplar | Bark Willow | https://polyhaven.com/a/bark_willow | CC0 |
| bark*.webp: dead trees | Chinese Cedar Bark | https://polyhaven.com/a/chinese_cedar_bark | CC0 |

## Vehicles

| File | Title | Maker | Link | Licence | Changes |
|---|---|---|---|---|---|
| vehicles/stealth.bin (Stealth fighter) | F22 Raptor FREE | NLM | https://sketchfab.com/3d-models/f22-raptor-free-2a64abf0866a405c865466c7642ca689 | CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ | changed: simplified, new colours, longer gear legs, no pictures, missiles or ladder |
| vehicles/fighter.bin (Fighter jet) | Boeing F/A-18E/F "Super Hornet" | andertan | https://sketchfab.com/3d-models/boeing-fa-18ef-super-hornet-f71e9fea01e24fea9b1b380161d21d38 | CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ | simplified, rescaled, repainted and animated without source textures |
| vehicles/blackbird.bin (SR-71 Blackbird) | Lockheed SR-71 "Blackbird" | KOG_THORNS (ioai25312) | https://sketchfab.com/3d-models/lockheed-sr-71-blackbird-e2400e6119f5414c89e075654a82d30a | CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ | simplified, rescaled, repainted and animated without source textures |
| vehicles/airliner.bin (Jumbo jet) | Air France Boeing 747-400 | zairiqzairiq | https://sketchfab.com/3d-models/air-france-boeing-747-400-58113c1d27984d90bd1f49cb1ff90db4 | CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ | simplified, rescaled, repainted and animated without source textures |
| vehicles/prop.bin (Prop plane) | Cessna172 | KOG_THORNS (ioai25312) | https://sketchfab.com/3d-models/cessna172-d1b15841c29c43d0862667300bad55a4 | CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ | simplified, rescaled, repainted and animated without source textures |
| vehicles/stunt.bin (Stunt plane) | Extra 330sc - Aerobatic Aircraft | PODSHOOT | https://sketchfab.com/3d-models/extra-330sc-aerobatic-aircraft-bf7133064c934c3fa38834f22dbdbf96 | CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ | simplified, rescaled, repainted and animated without source textures |
| vehicles/heli.bin (Helicopter) | EC 135 | GRIP420 | https://sketchfab.com/3d-models/ec-135-ec30f802c6ac43a8843948fbadb674d2 | CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ | simplified, rescaled, repainted and animated without source textures |

Made with `node tools/look/import/vehicle.mjs tools/look/import/stealth.mjs <the maker's GLB>`. Other aircraft use `node tools/look/import/airframe.mjs <type> <the maker’s GLB>`. No source textures are used.
