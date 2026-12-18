# Fur density and distance measurements

GTX 1660 Ti, isolated Windows debug player, 1920 by 1057, 4x MSAA. Run `./native/profile.ps1 -Label density -Bin ../Whatever/target/character-editor/debug` and give the resulting capture.json to `bun native/profile-report.ts`. The first table reports milliseconds from one run with continuous distance transitions. World GPU uses fresh complete submissions. Repeated presentations of a cached frame are excluded. Main graphics covers the custom scene drawings. CPU is the fresh frame median and can overlap GPU work.

| View | World GPU median | World GPU p95 | Main graphics median | CPU median |
| --- | ---: | ---: | ---: | ---: |
| Studio orbit | 2.371 | 3.031 | 1.898 | 2.196 |
| Fine orbit | 4.543 | 5.313 | 4.074 | 2.084 |
| Fine forced 16x pan | 13.165 | 13.981 | 12.716 | 2.768 |
| Relight | 1.093 | 1.139 | 0.499 | 1.853 |
| Groom | 1.042 | 1.375 | 0.495 | 2.879 |
| Distant single mesh | 0.132 | 0.134 | 0.003 | 1.670 |
| 100 moving mesh instances | 0.268 | 0.269 | 0.129 | 1.535 |
| 400 moving mesh instances | 0.390 | 0.391 | 0.250 | 1.604 |
| Zoom out and back | 0.309 | 0.502 | 0.055 | 1.852 |

The top-down zoom sweep covers ticks 622 through 747, with 527 fresh world submissions. The profile shows strand draws alone, then overlapping strand and mesh draws, then the mesh alone and the reverse sequence. The 400-instance workload previously took 0.307 ms with a single nearest mip selection. The current shader filters between adjacent mip levels.

A separate controlled check used the offscreen orthographic projection and fixed studio lights to compare 17 widths in each direction at 90 and 12 degrees. The 34 pairs matched byte for byte. This checks deterministic rendering when retracing the same views. It cannot establish perceptual invisibility for every groom, lighting setup or animated character.

## Earlier density experiment

The 16x stress case continually pans a 6x zoom shot without notifying the interaction controller. The earlier run ended at 709,136 submitted instances after culling. Ordinary pointer motion limits amplification to 2x. The same forced path initially measured 15.916 ms. Refining visible guide bounds followed by grouping children together reduced the median by about 19%. The seven reference PNGs were byte-identical after tightening culling. Regrouping draws then changed three pixels each in the dense close-up and silver coat, with the other five images unchanged.

The standalone smoke test also exercised 200 moving transforms in one draw, then a full unculled 2,097,152-instance submission with 131,072 guide records. This separate 800 by 600 run verifies the draw paths only. Timings above cover steady rendering after the surface is baked. A batch shares one asset. Unique grooms, skeletal animation, arbitrary surfaces, changing the baked data, and overlapping crowds can cost more.
