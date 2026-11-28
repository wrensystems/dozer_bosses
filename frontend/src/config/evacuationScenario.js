// Edit this file to change the alert shown on /evacuation when no admin notice is active.
// Only include details that a cited source supports, and update `source.as_of` whenever you change them.
//
// Sources (retrieved 28 Nov 2026):
//  - Global News, "Jasper National Park under wildfire evacuation order", posted 22 Jul 2024:
//    https://globalnews.ca/news/10637891/jasper-national-park-wildfire-evacuation-2024/
//    (Alberta Emergency Alert wording, what to bring, west on Hwy 16, 511 Alberta closures, Valemount, reception cities)
//  - Fire Fighting in Canada, "Wildfire near Jasper National Park prompts evacuation and highway closures", 23 Jul 2024:
//    https://www.firefightingincanada.com/wildfire-near-jasper-national-park-prompts-evacuation-and-highway-closures/
//  - Parks Canada, "Timeline of the Jasper Wildfire":
//    https://parks.canada.ca/pn-np/ab/jasper/visit/feu-alert-fire/feudeforet-jasper-wildfire/chronologie-timeline
// Not confirmed by the sources above: street addresses of the Grande Prairie / Calgary reception centres, and any
// Hinton or Edmonton reception centre. Do not add them without a source.
export const EVACUATION_SCENARIO = {
  id: 0,
  title: "Wildfire evacuation order: Jasper National Park and the Town of Jasper, Alberta",
  reason: "A fast-growing wildfire south of the Jasper townsite was driven toward the community by strong winds. Alberta Emergency Alert ordered everyone in Jasper and Jasper National Park to evacuate now.",
  message: "Bring identification, important documents, medication, pets and your emergency kit. Follow directions from the Municipality of Jasper and Parks Canada.",
  orders: [
    "Everyone in the Jasper townsite and everywhere in Jasper National Park (visitors, campers and residents) must evacuate now.",
    "Evacuation was ordered from about 10 p.m. on 22 July 2024, with everyone out by 3 a.m. on 23 July. The Municipality of Jasper declared a state of emergency.",
  ],
  road_closures: [
    "Highway 16 east of the Jasper townsite to the park gates near Hinton was closed by Parks Canada.",
    "Highway 93 (Icefields Parkway) was closed between Kerkeslin Campground and Athabasca Falls.",
    "Most traffic was directed west on Highway 16 toward British Columbia; escorted groups went east only when roadside fire conditions allowed.",
    "Check Alberta 511 (511.alberta.ca) for current road conditions.",
  ],
  reception_centres: [
    "Designated reception centres were in Grande Prairie and Calgary (addresses are not confirmed here; see the Municipality of Jasper).",
    "Valemount, BC, 101 Gorse St: a welcome centre (not a reception centre) with limited services.",
  ],
  source: {
    label: "Global News, Fire Fighting in Canada and Parks Canada",
    url: "https://globalnews.ca/news/10637891/jasper-national-park-wildfire-evacuation-2024/",
    as_of: "22 to 23 July 2024 reports; reviewed 28 Nov 2026",
  },
};
