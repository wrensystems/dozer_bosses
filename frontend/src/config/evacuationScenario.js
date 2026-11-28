// Edit this file to change the alert shown on /evacuation when no admin notice is active.
// Only include details that a cited source supports, and update `source.as_of` whenever you change them.
//
// Sources (retrieved 28 Nov 2026):
//  - Global News, "Sturgeon County, Thorhild County orders residents to evacuate as wildfire grows",
//    posted 6 May 2025: https://globalnews.ca/news/11167187/sturgeon-county-wildfire-may-2025/
//  - Working Forest, "Alberta Wildfire Prompts Evacuations and Property Loss in Sturgeon County":
//    https://workingforest.com/alberta-wildfire-prompts-evacuations/ (road access restriction only)
//  - Sturgeon County Emergency Alert: https://www.sturgeoncounty.ca/scea/
// Not confirmed by any source found: specific highway closures (e.g. Hwy 28/28A/38/643). Check Alberta 511.
export const EVACUATION_SCENARIO = {
  id: 0,
  title: "Wildfire evacuation order: Redwater area (Sturgeon County and Thorhild County), Alberta",
  reason: "A wildfire that began in the Redwater Provincial Recreation Area northeast of Edmonton grew in high winds, and Alberta Emergency Alerts ordered residents to leave. Leaving now is the safest option.",
  message: "Bring your important documents and medication, and prepare to be away from home for at least three days. Unlock gates so crews can reach fields and treed areas.",
  orders: [
    "Sturgeon County: everyone on Range Road 203 west to Range Road 213, between Township Road 573 north to Township Road 580.",
    "Thorhild County: everyone on Range Roads 211 to 214 and Township Roads 580 to 584.",
  ],
  road_closures: [
    "Access to the evacuation order area was limited to county residents.",
    "Specific highway closures are not confirmed here. Check Alberta 511 (511.alberta.ca) before you travel.",
  ],
  reception_centres: [
    "Sturgeon County: Morinville Leisure Centre, 25126 Secondary Highway 642 (moved from Redwater).",
    "Thorhild County: Thorhild Community Hall, 15 - 7th Avenue.",
  ],
  source: {
    label: "Global News and Sturgeon County",
    url: "https://globalnews.ca/news/11167187/sturgeon-county-wildfire-may-2025/",
    as_of: "6 May 2025 reports; reviewed 28 Nov 2026",
  },
};
