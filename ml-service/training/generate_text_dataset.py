"""Generate 5,000 unique, realistic Indian civic complaints in English, Hindi, and Hinglish.

Uses compositional multi-slot phrasing (issue subject + defect condition + impact/hazard
+ Indian location + duration + conversational/formal framing) to prevent repetitive
template clones while maintaining transparent, deterministic severity/urgency -> priority
labeling rules and zero PII.
"""

from __future__ import annotations

import collections
import csv
import json
import random
import re
from pathlib import Path
from typing import Any

from services.text_preprocessing import normalize_multilingual_text

ML_SERVICE_DIR = Path(__file__).resolve().parents[1]
DATASET_PATH = ML_SERVICE_DIR / "datasets" / "civic_complaints_5000.csv"
DATASET_SUMMARY_PATH = ML_SERVICE_DIR / "datasets" / "civic_complaints_5000_summary.json"

TARGET_TOTAL = 5000
RANDOM_SEED = 42

CATEGORY_TO_DEPARTMENT = {
    "Pothole": "Roads and Public Works Department",
    "Garbage": "Sanitation and Solid Waste Department",
    "Water Leakage": "Water Supply Department",
    "Streetlight Damage": "Electrical and Street Lighting Department",
}

SEVERITY_SCORE = {"Minor": 1, "Moderate": 2, "Severe": 3}
URGENCY_SCORE = {"Low": 1, "Medium": 2, "High": 3}


def derive_priority(severity: str, urgency: str) -> str:
    """Transparent, deterministic priority derivation rule from severity and urgency."""
    score = SEVERITY_SCORE[severity] + URGENCY_SCORE[urgency]
    if score >= 5:
        return "High"
    if score >= 3:
        return "Medium"
    return "Low"


LOCATIONS_EN = [
    "Ward 12 main road, Pune", "Sector 7 market chowk, Noida", "Civil Lines crossing, Prayagraj",
    "Station Road near railway crossing, Patna", "Kothrud bus stand lane, Pune", "Gomti Nagar service lane, Lucknow",
    "Bapu Nagar road, Jaipur", "Vijay Nagar square, Indore", "Gandhi Chowk, Bhopal",
    "Sadar Bazaar lane, Nagpur", "Mavoor Road junction, Kozhikode", "Anna Nagar West, Chennai",
    "Rajajinagar 3rd block, Bengaluru", "Salt Lake Sector 2, Kolkata", "Paltan Bazaar, Guwahati",
    "Lalpur Chowk, Ranchi", "Clock Tower approach road, Dehradun", "Bistupur main street, Jamshedpur",
    "Naya Bazar road, Cuttack", "Unit 4 market road, Bhubaneswar", "Model Town link road, Ludhiana",
    "Hall Gate road, Amritsar", "Udhna Darwaza lane, Surat", "Race Course ring road, Rajkot",
    "Alkapuri garden road, Vadodara", "Panchvati chowk, Nashik", "Adalat Road, Sambhajinagar",
    "Town Hall road, Mysuru", "RS Puram cross road, Coimbatore", "Tallakulam main road, Madurai",
    "Gram Panchayat Bhawan road, Barabanki", "Tehsil office approach, Sikar", "Kisan Mandi road, Karnal",
    "Block office road, Durg", "Bus Stand Chowk, Bilaspur", "College Mor road, Gaya",
    "Subzi Mandi lane, Muzaffarpur", "Nehru Nagar Ward 5, Bhilai", "Shastri Nagar circle, Jodhpur",
    "Hiran Magri Sector 4, Udaipur", "Lashkar main road, Gwalior", "Vidyanagar cross, Hubballi",
    "Thillai Nagar road, Tiruchirappalli", "Swaraj Round, Thrissur", "Bypass service road, Meerut",
    "Govindpuri lane, Kanpur", "Bhagwan Talkies crossing, Agra", "Kankarbagh main road, Patna",
    "Jayanagar 4th block, Bengaluru", "Kukatpally main road, Hyderabad", "Ameerpet lane, Hyderabad",
    "Panvel station approach, Navi Mumbai", "Tilak Nagar road, Thane", "Kalyani Nagar lane, Pune",
]

LOCATIONS_HINGLISH = [
    "Ward 14 ke main road pe", "Sabzi Mandi gate ke paas", "Bus Stand chowk ke saamne",
    "Railway fatak ke paas wali gali me", "Tehsil chowk ke mod pe", "Ring road ki service lane me",
    "Gandhi Park ke side wale raste pe", "Mandir wali gali ke corner pe", "Sector 9 market ke piche",
    "Flyover ke neeche wale crossing pe", "Auto stand ke paas", "Nagar Nigam office wali road pe",
    "Police chowki ke aage", "College road ke turning pe", "Kisan mandi ke main gate pe",
    "Sub-station ke paas wali sadak pe", "Overbridge ke utarte hi", "Ward 8 ki colony road pe",
    "Bazaar chowk ke beech me", "Milk dairy ke samne wali lane me", "Petrol pump ke paas",
    "Post office road ke kinare", "Community hall ke gate ke paas", "Town hall crossing ke paas",
    "Bypass road ke junction pe", "Naya mohalla ki main road pe", "Purana bus adda ke paas",
    "Panchayat bhawan wali sadak pe", "Block office ke bahar", "Chauk bazar ke corner pe",
]

LOCATIONS_HI = [
    "वार्ड 12 की मुख्य सड़क पर", "सब्जी मंडी गेट के पास", "बस स्टैंड चौराहे के सामने",
    "रेलवे फाटक के पास वाली गली में", "ग्राम पंचायत भवन के सामने", "तहसील चौक के मोड़ पर",
    "रिंग रोड की सर्विस लेन में", "गांधी पार्क के पास वाली सड़क पर", "मंदिर वाली गली के कोने पर",
    "सेक्टर 5 बाजार के पीछे", "फ्लाईओवर के नीचे चौराहे पर", "ऑटो स्टैंड के पास",
    "नगर निगम कार्यालय मार्ग पर", "कॉलेज रोड के मोड़ पर", "किसान मंडी के मुख्य द्वार पर",
    "कॉलोनी की मुख्य गली में", "पुराने बस अड्डे के पास", "डाकघर वाली सड़क के किनारे",
    "सामुदायिक केंद्र के सामने", "बाजार चौक के बीच में", "थाना रोड के पास",
    "बाईपास जंक्शन के पास", "वार्ड 7 के मुख्य चौराहे पर", "मंडी समिति रोड पर",
]

DURATIONS = {
    "en": [
        "since yesterday", "for the last 3 days", "for over a week", "for the past 10 days",
        "since last rain shower", "for nearly two weeks", "since early morning", "for 5 days now",
        "since last Friday", "for more than 48 hours",
    ],
    "hinglish": [
        "kal raat se", "pichle 3 din se", "ek hafte se", "10 din se zyada ho gaye",
        "barish ke baad se", "do hafte se", "aaj subah se", "pichle 4-5 din se",
        "parson se", "lagbhag ek mahine se",
    ],
    "hi": [
        "कल रात से", "पिछले 3 दिनों से", "एक सप्ताह से", "10 दिनों से अधिक समय से",
        "बारिश के बाद से", "दो हफ्तों से", "आज सुबह से", "पिछले 5 दिनों से",
        "परसों से", "कई दिनों से",
    ],
}

# Compositional slots: (subject, condition, impact) per (category, severity, urgency, language)
# Keeping impact/hazard tied strictly to severity + urgency for transparent, consistent labels.
SLOTS: dict[tuple[str, str, str], dict[str, dict[str, list[str]]]] = {
    # ===================== POTHOLE =====================
    ("Pothole", "Severe", "High"): {
        "en": {
            "subjects": [
                "a deep crater-like pothole", "a collapsed road culvert section",
                "a massive sunken road cavity", "two adjoining two-foot-deep potholes",
                "a washed-out asphalt trench", "a huge jagged-edged pot hole",
            ],
            "conditions": [
                "has caved in across the main carriageway", "remains submerged under muddy stormwater",
                "has exposed sharp concrete and rebar edges", "has broken down near the busy turning",
                "keeps widening after heavy truck movement", "sits right in the center of the lane",
            ],
            "impacts": [
                "causing two-wheelers to skid and injure riders today",
                "blocking ambulances and slowing emergency vehicles",
                "forcing buses to swerve into oncoming traffic",
                "bursting tyres and risking fatal night-time accidents",
                "putting school children and commuters in immediate danger",
                "making the stretch completely unsafe for scooters and autos",
            ],
        },
        "hinglish": {
            "subjects": [
                "ek bahut bada aur gehra gaddha", "sadak ka dhansa hua bada hissa",
                "do foot gehra khatarnak khadda", "tooti hui pulia ke paas ka crater",
                "beech road pe bana bada pot hole", "barish se kata hua road ka kinara",
            ],
            "conditions": [
                "gande paani me chhupa hua hai", "poore traffic lane ko gher chuka hai",
                "nukile patthar aur saria bahar nikal aaye hain", "roz aur zyada chauda hota ja raha hai",
                "bilkul turning point ke beech me aa gaya hai",
            ],
            "impacts": [
                "jisme aaj subah do bike wale gir ke buri tarah chotil hue",
                "jiski wajah se ambulance aur school bus atak rahi hain",
                "aur raat ko andhere me riders seedhe isme gir rahe hain",
                "jisse roz e-rickshaw palatne ka khatra bana hua hai",
                "aur kabhi bhi koi bada aur jaanlewa hadsa ho sakta hai",
            ],
        },
        "hi": {
            "subjects": [
                "एक अत्यंत गहरा और बड़ा गड्ढा", "सड़क का धंसा हुआ बड़ा हिस्सा",
                "दो फुट गहरा खतरनाक खड्डा", "टूटी पुलिया के पास बनी गहरी खाई",
                "मुख्य मार्ग के बीच बना विशाल गड्ढा",
            ],
            "conditions": [
                "गंदे पानी से भरकर छिप गया है", "पूरी सड़क के आधे हिस्से में फैल गया है",
                "नुकीली गिट्टी और सरिया बाहर निकल आया है", "तेजी से टूटकर चौड़ा होता जा रहा है",
            ],
            "impacts": [
                "जिसमें आज दोपहिया वाहन चालक गिरकर घायल हो गए",
                "जिससे एंबुलेंस और स्कूली बसों का निकलना जोखिम भरा हो गया है",
                "और रात के समय गंभीर सड़क दुर्घटना होने की पूरी आशंका है",
                "जिसके कारण वाहनों के टायर फट रहे हैं और भारी जाम लग रहा है",
            ],
        },
    },
    ("Pothole", "Severe", "Medium"): {
        "en": {
            "subjects": [
                "a long stretch of deep potholes", "the heavily damaged tarmac around the drain",
                "several deep road depressions", "broken concrete road slabs with deep gaps",
            ],
            "conditions": [
                "stretches nearly 80 meters along the road", "has deteriorated badly after heavy monsoon traffic",
                "forces vehicles to crawl in a single narrow file", "has left large jagged ruts along the junction",
            ],
            "impacts": [
                "causing heavy traffic congestion during office hours",
                "damaging vehicle axles and suspensions every day",
                "making pedestrian crossing difficult for senior citizens",
                "requiring full resurfacing before the next rain spell",
            ],
        },
        "hinglish": {
            "subjects": [
                "lagatar kai gehre gaddho ki line", "naale ke paas dhansi hui sadak",
                "toote hue concrete slabs aur bade gaddhe", "kharab aur ukhad chuki tarmac road",
            ],
            "conditions": [
                "kareeb 80 meter tak phaili hui hai", "heavy trucks ki wajah se kaafi kharab ho gayi hai",
                "poore junction pe gaadiyon ki speed rok deti hai",
            ],
            "impacts": [
                "jisse peak hours me lamba traffic jam lagta hai",
                "aur autos wa cars ka suspension roz kharab ho raha hai",
                "jiski jaldi resurfacing karwana zaroori hai",
            ],
        },
        "hi": {
            "subjects": [
                "कई गहरे गड्ढों की लंबी कतार", "नाले के किनारे धंसी हुई सड़क",
                "टूटे कंक्रीट स्लैब और गहरे गड्ढे", "बुरी तरह उखड़ी हुई डामर सड़क",
            ],
            "conditions": [
                "लगभग 80 मीटर हिस्से में फैली हुई है", "भारी वाहनों की आवाजाही से और खराब हो गई है",
                "यातायात को एक संकरी लेन में सिमटने पर मजबूर कर रही है",
            ],
            "impacts": [
                "जिससे कार्यालय समय में लंबा जाम लग रहा है",
                "और वाहनों को रोज भारी नुकसान हो रहा है, जल्द मरम्मत आवश्यक है",
                "जिससे बुजुर्गों और पैदल यात्रियों को भारी कठिनाई हो रही है",
            ],
        },
    },
    ("Pothole", "Moderate", "Medium"): {
        "en": {
            "subjects": [
                "three mid-sized potholes", "uneven peeling asphalt",
                "a sunken patch around the manhole", "an unpatched cable-digging trench",
                "scattered road craters",
            ],
            "conditions": [
                "formed after recent utility work", "have developed loose gravel along the surface",
                "collect rainwater along the side lane", "create sudden bumps near the speed breaker",
            ],
            "impacts": [
                "slowing down morning commuters and autos",
                "making braking bumpy for scooters and cycles",
                "and needs proper bituminous patchwork soon",
                "causing minor splashes and traffic bottlenecks",
            ],
        },
        "hinglish": {
            "subjects": [
                "teen-char medium size ke gaddhe", "manhole ke charon taraf ka dhansa patch",
                "cable khudai ke baad chhoda gaya kharab rasta", "damar ukhadne se bane hue khadde",
            ],
            "conditions": [
                "jahan gitty aur mitti bikhri hui hai", "jo baarish ke baad thode aur badh gaye hain",
                "bilkul beech turning pe aa rahe hain",
            ],
            "impacts": [
                "jisse subah ke traffic ki raftar dheemi pad jati hai",
                "aur two-wheelers ko break lagane me dikkat hoti hai",
                "isliye iska theek se patch work karwana chahiye",
            ],
        },
        "hi": {
            "subjects": [
                "तीन-चार मध्यम आकार के गड्ढे", "मैनहोल के चारों ओर धंसा हुआ हिस्सा",
                "केबल खुदाई के बाद छूटा कच्चा गड्ढा", "डामर उखड़ने से बने उबड़-खाबड़ गड्ढे",
            ],
            "conditions": [
                "जिनके आसपास गिट्टी बिखरी पड़ी है", "जिनमें हल्का पानी जमा हो जाता है",
                "जो मोड़ पर वाहनों के रास्ते में आते हैं",
            ],
            "impacts": [
                "जिससे सुबह के समय यातायात धीमा हो जाता है",
                "और स्कूटर व साइकिल चालकों को झटके लगते हैं, कृपया पैचवर्क कराएं",
                "जिसे समय पर भरवाना आवश्यक है ताकि सड़क और न टूटे",
            ],
        },
    },
    ("Pothole", "Minor", "Low"): {
        "en": {
            "subjects": [
                "a shallow surface depression", "minor asphalt edge cracks",
                "slightly settled paver blocks", "a small superficial pothole",
            ],
            "conditions": [
                "along this low-traffic residential lane", "near the corner curb",
                "by the side of the neighborhood park", "at the edge of the service lane",
            ],
            "impacts": [
                "that can be filled during routine PWD maintenance",
                "holding small puddles without blocking traffic",
                "creating a mild bump that needs scheduled repair",
            ],
        },
        "hinglish": {
            "subjects": [
                "ek chhota sa shallow gaddha", "thodi si ukhadi hui road edge",
                "halke se baithe hue paver blocks", "chhoti surface crack",
            ],
            "conditions": [
                "colony ki shaant gali ke kinare pe hai", "park gate ke side me dikh rahi hai",
                "jahan traffic bahut kam rehta hai",
            ],
            "impacts": [
                "jise normal maintenance round me bhar diya jaye",
                "abhi koi bada jam nahi hai par schedule me rakh lein",
                "bas halka sa uneven patch hai jo theek ho sakta hai",
            ],
        },
        "hi": {
            "subjects": [
                "एक छोटा और उथला गड्ढा", "सड़क किनारे की हल्की दरार",
                "थोड़े धंसे हुए इंटरलॉकिंग पेवर ब्लॉक", "सतह का छोटा क्षतिग्रस्त हिस्सा",
            ],
            "conditions": [
                "कॉलोनी की शांत आंतरिक गली में है", "पार्क के कोने वाली लेन के किनारे है",
                "जहां यातायात बहुत कम रहता है",
            ],
            "impacts": [
                "जिसे नियमित रखरखाव कार्य में भरा जा सकता है",
                "जिससे हल्की असुविधा होती है, कृपया समय मिलने पर ठीक कराएं",
                "अभी यातायात बाधित नहीं है लेकिन मरम्मत सूची में जोड़ लें",
            ],
        },
    },
    ("Pothole", "Minor", "High"): {
        "en": {
            "subjects": [
                "a small sharp-edged pothole", "a narrow sunken gap in the ramp",
            ],
            "conditions": [
                "right outside the hospital ambulance bay", "directly in front of the primary school gate",
            ],
            "impacts": [
                "jolting patient stretchers and requiring immediate filling",
                "causing little school children to trip and fall daily",
            ],
        },
        "hinglish": {
            "subjects": [
                "ek chhota par nukila gaddha", "ramp ke paas bana chhota sa khadda",
            ],
            "conditions": [
                "seedhe sarkari hospital emergency gate ke saamne hai", "primary school gate ke bilkul bahar hai",
            ],
            "impacts": [
                "jisse ambulance aur stretchers ko tez jhatka lagta hai, turant bhar dein",
                "jisme chhote bachche roz phisal ke gir rahe hain, jaldi repair karein",
            ],
        },
        "hi": {
            "subjects": [
                "एक छोटा किंतु नुकीला गड्ढा", "प्रवेश मार्ग पर बना छोटा खड्डा",
            ],
            "conditions": [
                "सीधे अस्पताल के आपातकालीन द्वार के सामने है", "प्राथमिक विद्यालय के मुख्य गेट के ठीक बाहर है",
            ],
            "impacts": [
                "जिससे एंबुलेंस और मरीजों को तेज झटका लगता है, शीघ्र भरा जाए",
                "जिसमें छोटे बच्चे रोज गिर रहे हैं, तुरंत मरम्मत कराई जाए",
            ],
        },
    },

    # ===================== GARBAGE =====================
    ("Garbage", "Severe", "High"): {
        "en": {
            "subjects": [
                "a massive heap of rotting wet garbage", "decomposing market and animal waste",
                "overflowing piles of uncollected toxic waste", "burning roadside municipal trash",
                "putrid biomedical and household refuse",
            ],
            "conditions": [
                "has spilled across half the road outside the clinic",
                "is choking the open stormwater drain completely",
                "is sending thick choking smoke into nearby homes",
                "has attracted aggressive stray dogs and dense fly swarms",
                "is rotting directly outside the school boundary",
            ],
            "impacts": [
                "creating an acute public health and dengue risk",
                "making it impossible for patients and children to breathe",
                "blocking pedestrian movement and spreading unbearable stench",
                "causing foul leachate to flood nearby shopfronts",
            ],
        },
        "hinglish": {
            "subjects": [
                "sadte hue kachre ka bahut bada pahad", "hospital gate ke paas jama ganda kooda",
                "jalte hue plastic aur kachre ka dher", "beech sadak pe faili hui mandi ki sadan",
                "overfill hoke bikhra hua toxic waste",
            ],
            "conditions": [
                "poore naale ko jaam kar chuka hai", "zehrila dhua gharon ke andar bhar raha hai",
                "jahan awara kutte aur makkhiyan bhanak rahi hain", "half road ko block karke rakha hai",
            ],
            "impacts": [
                "jisse beemari aur infection failne ka gambhir khatra hai",
                "aur logon ka saans lena bhi mushkil ho gaya hai, turant uthwayein",
                "bachchon aur buzurgon ke liye bahut bada health hazard ban gaya hai",
            ],
        },
        "hi": {
            "subjects": [
                "सड़ते हुए गीले कचरे का विशाल ढेर", "अस्पताल और बाजार के बाहर जमा भारी गंदगी",
                "सड़क किनारे जलते हुए कचरे का ढेर", "मंडी से निकला सड़ता हुआ अपशिष्ट",
            ],
            "conditions": [
                "पूरे बरसाती नाले को पूरी तरह जाम कर चुका है", "जहरीला धुआं और दुर्गंध आसपास के घरों में भर रही है",
                "आधी सड़क पर फैल गया है और आवारा पशु जमा हो गए हैं",
            ],
            "impacts": [
                "जिससे डेंगू और संक्रामक बीमारी फैलने का गंभीर खतरा उत्पन्न हो गया है",
                "और नागरिकों का सांस लेना भी दूभर हो गया है, कृपया तुरंत सफाई कराएं",
                "बच्चों व मरीजों के स्वास्थ्य पर सीधा संकट बना हुआ है",
            ],
        },
    },
    ("Garbage", "Severe", "Medium"): {
        "en": {
            "subjects": [
                "two large community waste containers", "a heavy mound of construction rubble and household trash",
                "an uncleared open garbage dumping point",
            ],
            "conditions": [
                "have overflowed completely onto the footpath", "have not been lifted by the tipper truck",
                "are leaking dirty leachate onto the lane edge",
            ],
            "impacts": [
                "forcing pedestrians onto the busy carriageway",
                "spreading strong foul odor across the residential block",
                "needing a JCB and dumper dispatch at the earliest",
            ],
        },
        "hinglish": {
            "subjects": [
                "dono bade municipal dustbins", "malba aur ghar ke kachre ka bada dher",
                "colony ke nukkad ka open dumping point",
            ],
            "conditions": [
                "poori tarah bhar kar footpath pe fail gaye hain", "kai din se kachra gaadi ne nahi uthaye hain",
                "jisse ganda paani lane me beh raha hai",
            ],
            "impacts": [
                "jisse paidal chalne ki jagah nahi bachi aur badbu aa rahi hai",
                "iske liye bada dumper aur safai team bhejna zaroori hai",
            ],
        },
        "hi": {
            "subjects": [
                "नगर निगम के दोनों बड़े कूड़ेदान", "निर्माण मलबा और घरेलू कचरे का भारी ढेर",
                "खुला कचरा संग्रहण बिंदु",
            ],
            "conditions": [
                "पूरी तरह भरकर फुटपाथ पर फैल गए हैं", "कई दिनों से डंपर वाहन द्वारा उठाए नहीं गए हैं",
                "जिससे गंदा पानी गली के किनारे रिस रहा है",
            ],
            "impacts": [
                "जिससे पैदल यात्रियों को मुख्य सड़क पर चलना पड़ रहा है",
                "पूरे मोहल्ले में दुर्गंध फैल रही है, कृपया शीघ्र जेसीबी और गाड़ी भेजें",
            ],
        },
    },
    ("Garbage", "Moderate", "Medium"): {
        "en": {
            "subjects": [
                "tied household waste bags", "an overflowing roadside dustbin",
                "scattered market vegetable peels and plastic", "piles of swept dry leaves and street litter",
            ],
            "conditions": [
                "were left uncollected when the waste van skipped the lane",
                "are being torn open by stray cattle", "have accumulated behind the shopping row",
            ],
            "impacts": [
                "starting to smell in the afternoon heat",
                "making the street messy and needing pickup today",
                "requiring regular sanitation crew clearing",
            ],
        },
        "hinglish": {
            "subjects": [
                "ghar ke kachre ke bandhe hue packet", "roadside ka bhara hua dustbin",
                "dukano ke piche jama kooda aur thailiyan", "sukhe patte aur bazar ka kachra",
            ],
            "conditions": [
                "kyunki kachra van hamari gali me nahi aayi", "jise gaay aur kutte sadak pe bikher rahe hain",
                "pole ke paas jama ho ke pada hai",
            ],
            "impacts": [
                "jisse dhoop me badbu aane lagi hai",
                "kripya aaj safai gaadi bhej ke isko uthwa dein",
                "taki gali saaf aur vyavasthit rahe",
            ],
        },
        "hi": {
            "subjects": [
                "घरेलू कचरे के बंधे हुए थैले", "सड़क किनारे भरा हुआ कूड़ेदान",
                "दुकानों के पीछे जमा कचरा और प्लास्टिक", "सूखे पत्ते और बाजार का कूड़ा",
            ],
            "conditions": [
                "क्योंकि कचरा संग्रहण वाहन हमारी गली में नहीं आया", "जिसे आवारा पशु सड़क पर बिखेर रहे हैं",
                "खंभे के पास इकट्ठा होकर पड़ा है",
            ],
            "impacts": [
                "जिससे दोपहर की गर्मी में दुर्गंध आने लगी है",
                "कृपया आज सफाई कर्मचारी व वाहन भेजकर इसे उठवाया जाए",
            ],
        },
    },
    ("Garbage", "Minor", "Low"): {
        "en": {
            "subjects": [
                "light paper and cup litter", "fallen dry garden leaves",
                "a small roadside bin with a loose lid", "neatly bagged garden trimmings",
            ],
            "conditions": [
                "along the park walking track", "near the quiet lane corner",
                "beside the bus shelter bench",
            ],
            "impacts": [
                "needing routine morning sweeping",
                "that can be cleared during the next scheduled round",
                "for general neighborhood cleanliness",
            ],
        },
        "hinglish": {
            "subjects": [
                "thoda sa kagaz aur paper cup litter", "park ke footpath ke sukhe patte",
                "ek chhota dustbin jiska dhakkan dheela hai", "bagiche ki sukhi tehniyan",
            ],
            "conditions": [
                "park ke side wale track pe padi hain", "gali ke kone me side pe rakhi hain",
                "bus shelter ke paas dikh rahi hain",
            ],
            "impacts": [
                "jise subah ki regular jhadu me saaf karwa dein",
                "agle routine round me uthwa liya jaye",
            ],
        },
        "hi": {
            "subjects": [
                "थोड़ा कागज और प्लास्टिक कचरा", "पार्क के किनारे गिरे सूखे पत्ते",
                "टूटे ढक्कन वाला छोटा कूड़ेदान", "बगीचे की कटी हुई सूखी टहनियां",
            ],
            "conditions": [
                "पैदल मार्ग के किनारे पड़ी हैं", "शांत गली के कोने में रखी हैं",
                "बस शेल्टर के पास बिखरी हैं",
            ],
            "impacts": [
                "जिसे नियमित सुबह की झाड़ू में साफ कराया जाए",
                "कृपया अगले सामान्य सफाई चक्र में इसे उठवा लें",
            ],
        },
    },
    ("Garbage", "Minor", "High"): {
        "en": {
            "subjects": [
                "a small spill of shattered glass bottles and waste",
                "discarded sharp medical wrappers and broken vials",
            ],
            "conditions": [
                "right across the maternity clinic entrance", "on the pedestrian step outside the health centre",
            ],
            "impacts": [
                "posing an immediate cut hazard to barefoot visitors and patients",
                "needing immediate sweeping before someone gets injured",
            ],
        },
        "hinglish": {
            "subjects": [
                "tooti hui kanch ki botlon aur kachre ka chhota dher",
                "medical wrappers aur toote glass ka kachra",
            ],
            "conditions": [
                "seedhe dispensary ke main gate ke saamne pada hai", "health centre ki seedhiyon pe bikhra hai",
            ],
            "impacts": [
                "jisse patients ke pair katne ka turant khatra hai, jaldi saaf karwayein",
                "chhota spill hai par turant hatwana zaroori hai",
            ],
        },
        "hi": {
            "subjects": [
                "टूटी कांच की बोतलों और कचरे का छोटा ढेर",
                "बिखरे हुए नुकीले मेडिकल रैपर और टूटी शीशियां",
            ],
            "conditions": [
                "सीधे स्वास्थ्य केंद्र के प्रवेश द्वार पर पड़े हैं", "डिस्पेंसरी की सीढ़ियों पर बिखरे हुए हैं",
            ],
            "impacts": [
                "जिससे मरीजों और बच्चों के घायल होने का तुरंत खतरा है, शीघ्र साफ कराएं",
                "कृपया बिना देरी के तुरंत झाड़ू लगवाकर हटवाएं",
            ],
        },
    },

    # ===================== WATER LEAKAGE =====================
    ("Water Leakage", "Severe", "High"): {
        "en": {
            "subjects": [
                "a burst main drinking water pipeline", "a ruptured high-pressure water main",
                "sewage-contaminated leaking supply water", "a broken main sluice valve",
            ],
            "conditions": [
                "is gushing thousands of liters onto the road",
                "is flooding ground-floor houses and shops",
                "is mixing drain sewage into household taps",
                "has submerged the base of live electricity poles",
            ],
            "impacts": [
                "cutting off potable water to the entire ward and risking electrocution",
                "causing acute waterborne disease risk and severe road erosion",
                "turning the main crossing into an impassable flooded stretch",
                "wasting treated drinking water at emergency pressure",
            ],
        },
        "hinglish": {
            "subjects": [
                "peene ke paani ki main pipeline", "high pressure water supply line",
                "tooti pipe me mila hua naali ka ganda paani", "main gate valve chamber",
            ],
            "conditions": [
                "zor se phat gayi hai aur tez dhaar se paani nikal raha hai",
                "neeche wale gharon aur dukanon me ghus raha hai",
                "nalkon me badbudar aur ganda paani bhej raha hai",
                "bijli ke khambe ke chaaron taraf bhar gaya hai",
            ],
            "impacts": [
                "jisse poore ward ki supply band hai aur current lagne ka khatra hai",
                "aur log bimaar pad sakte hain, turant valve band karke repair karein",
                "hazaron liter saaf paani beh kar barbaad ho raha hai",
            ],
        },
        "hi": {
            "subjects": [
                "पेयजल की मुख्य पाइपलाइन", "उच्च दबाव वाली मुख्य जल आपूर्ति लाइन",
                "क्षतिग्रस्त पाइप में मिला नाली का गंदा पानी", "मुख्य स्लुइस वॉल्व चैंबर",
            ],
            "conditions": [
                "तेजी से फट गई है और हजारों लीटर पानी सड़क पर बह रहा है",
                "निचले घरों और दुकानों में भर रहा है",
                "घरों के नलों में दूषित और बदबूदार पानी पहुंचा रहा है",
                "बिजली के खंभों के चारों ओर जलभराव कर रहा है",
            ],
            "impacts": [
                "जिससे पूरे वार्ड की जलापूर्ति ठप है और करंट फैलने का खतरा बना हुआ है",
                "जलजनित रोगों का गंभीर संकट है, कृपया तुरंत आपूर्ति रोककर मरम्मत करें",
                "मुख्य चौराहे पर भारी जलभराव हो गया है, तत्काल कार्रवाई करें",
            ],
        },
    },
    ("Water Leakage", "Severe", "Medium"): {
        "en": {
            "subjects": [
                "a major underground distribution leak", "a damaged overhead-tank outlet chamber",
                "continuous gushing from the main distribution joint",
            ],
            "conditions": [
                "keeps the entire lane waterlogged during supply cycles",
                "is eroding the road sub-base beneath the asphalt",
                "has sharply reduced household water pressure across two blocks",
            ],
            "impacts": [
                "wasting large volumes of treated water every day",
                "making the road muddy and slippery for bikes",
                "and needs excavation and heavy pipe clamp repair soon",
            ],
        },
        "hinglish": {
            "subjects": [
                "zameen ke neeche ki badi distribution pipe", "overhead tank ke paas ka valve chamber",
                "main supply line ka bada joint",
            ],
            "conditions": [
                "har supply ke time bahut tez leak ho raha hai",
                "poori gali me hamesha paani aur kichad bhara rakhta hai",
                "aage ke do blocks me paani ka pressure bilkul kam kar raha hai",
            ],
            "impacts": [
                "jisse roz bahut saara saaf paani barbaad ho raha hai aur road kharab ho rahi hai",
                "iske liye khudai aur badi marammat jaldi karwana zaroori hai",
            ],
        },
        "hi": {
            "subjects": [
                "भूमिगत मुख्य वितरण पाइपलाइन", "पानी की टंकी के पास स्थित वॉल्व चैंबर",
                "मुख्य आपूर्ति लाइन का बड़ा जोड़",
            ],
            "conditions": [
                "प्रत्येक आपूर्ति चक्र में भारी मात्रा में पानी बहा रहा है",
                "पूरी गली में लगातार पानी और कीचड़ जमा कर रहा है",
                "आगे के घरों में पानी का दबाव काफी कम कर रहा है",
            ],
            "impacts": [
                "जिससे सड़क की नींव कमजोर हो रही है और स्वच्छ जल बर्बाद हो रहा है",
                "कृपया शीघ्र खुदाई कर पाइप बदलवाने या क्लैंप लगाने का कार्य कराएं",
            ],
        },
    },
    ("Water Leakage", "Moderate", "Medium"): {
        "en": {
            "subjects": [
                "a steady leak from the street-side supply joint", "a broken public standpost tap valve",
                "a cracked house-service ferrule connection", "oozing water around the roadside meter pit",
            ],
            "conditions": [
                "flows continuously during morning supply hours",
                "has caused green moss and slippery patches on the footpath",
                "is lowering tap pressure in five nearby homes",
            ],
            "impacts": [
                "requiring a plumber team to replace the seal",
                "wasting clean municipal water every morning",
                "making walking slippery for pedestrians",
            ],
        },
        "hinglish": {
            "subjects": [
                "gali ke pipe joint se medium leakage", "toota hua sarkari nal ka valve",
                "meter box ke paas crack ferrule connection", "roadside water pipe ka loose joint",
            ],
            "conditions": [
                "subah paani aate hi lagaatar behne lagta hai",
                "jisse footpath pe kaai aur phislan ho gayi hai",
                "aaspas ke gharon me paani ka pressure kam ho raha hai",
            ],
            "impacts": [
                "plumber bhej ke clamp ya washer badalwa dein",
                "taki roz hone wali paani ki barbadi ruk sake",
            ],
        },
        "hi": {
            "subjects": [
                "गली के पाइप जोड़ से मध्यम रिसाव", "सार्वजनिक नल का खराब वॉल्व",
                "मीटर बॉक्स के पास टूटा फेरूल कनेक्शन", "सड़क किनारे पाइप के जोड़ से पानी बहना",
            ],
            "conditions": [
                "सुबह जलापूर्ति के समय लगातार बहता रहता है",
                "जिससे फुटपाथ पर काई और फिसलन हो गई है",
                "आसपास के घरों में पानी का दबाव कम कर रहा है",
            ],
            "impacts": [
                "कृपया प्लंबर भेजकर जोड़ और वॉशर ठीक कराया जाए",
                "ताकि स्वच्छ पेयजल की दैनिक बर्बादी रोकी जा सके",
            ],
        },
    },
    ("Water Leakage", "Minor", "Low"): {
        "en": {
            "subjects": [
                "a slow drip from the air-release valve", "a worn-out washer on the community tap",
                "a tiny pinhole weep on the end-cap", "minor damp seepage near the valve cover",
            ],
            "conditions": [
                "leaving only a small damp patch during supply hours",
                "without obstructing traffic or flooding the lane",
            ],
            "impacts": [
                "that can be tightened during routine maintenance",
                "needing a simple washer replacement on the next visit",
            ],
        },
        "hinglish": {
            "subjects": [
                "air valve se boond-boond tapakta paani", "public tap ka ghisa hua washer",
                "side cap pe chhota sa pinhole drip", "valve pit ke paas halki nami",
            ],
            "conditions": [
                "bas halka sa geela patch banata hai", "koi jalbharav nahi hai par paani tapakta rehta hai",
            ],
            "impacts": [
                "routine check me isko tight karwa dein",
                "chhota kaam hai, agle round me washer badal dein",
            ],
        },
        "hi": {
            "subjects": [
                "एयर वॉल्व से बूंद-बूंद टपकता पानी", "सार्वजनिक नल का घिसा हुआ वॉशर",
                "किनारे के पाइप पर छोटा रिसाव", "वॉल्व चैंबर के पास हल्की नमी",
            ],
            "conditions": [
                "केवल हल्का गीला धब्बा बनाता है", "रास्ते में कोई जलभराव नहीं है",
            ],
            "impacts": [
                "कृपया नियमित निरीक्षण में इसे कसवा दिया जाए",
                "एक सामान्य वॉशर बदलने से यह समस्या ठीक हो जाएगी",
            ],
        },
    },
    ("Water Leakage", "Minor", "High"): {
        "en": {
            "subjects": [
                "a small pipe drip", "a light continuous water leak",
            ],
            "conditions": [
                "dripping directly onto an open electrical feeder pillar box",
                "wetting the tiled hospital OPD ramp continuously",
            ],
            "impacts": [
                "creating an immediate short-circuit and shock hazard",
                "making patients and wheelchairs slip on the ramp",
            ],
        },
        "hinglish": {
            "subjects": [
                "chhoti si pipe leakage", "halka sa paani ka risaav",
            ],
            "conditions": [
                "seedhe khule bijli feeder box ke upar tapak raha hai",
                "hospital OPD ramp ki tiles pe lagaatar beh raha hai",
            ],
            "impacts": [
                "jisse kabhi bhi short circuit aur current ka khatra hai, turant band karein",
                "jisse patients aur wheelchairs phisal rahe hain, jaldi repair karein",
            ],
        },
        "hi": {
            "subjects": [
                "पाइप से हल्का पानी का रिसाव", "छोटा सा टपकता हुआ रिसाव",
            ],
            "conditions": [
                "सीधे खुले बिजली फीडर बॉक्स पर गिर रहा है",
                "अस्पताल के ओपीडी रैंप की टाइलों को लगातार गीला कर रहा है",
            ],
            "impacts": [
                "जिससे शॉर्ट सर्किट और करंट लगने का तत्काल खतरा है, तुरंत बंद करें",
                "जिससे मरीज और व्हीलचेयर फिसल रहे हैं, शीघ्र मरम्मत करें",
            ],
        },
    },

    # ===================== STREETLIGHT DAMAGE =====================
    ("Streetlight Damage", "Severe", "High"): {
        "en": {
            "subjects": [
                "a rusted streetlight pole leaning over the road",
                "an entire row of 12 dead highway streetlights",
                "a snapped overhead streetlight wire",
                "a truck-damaged bent lamp post with an open feeder box",
            ],
            "conditions": [
                "has naked live wires sparking in the dark",
                "has plunged the isolated stretch into total pitch darkness",
                "is hanging dangerously low above the pedestrian crossing",
                "leaves the women's hostel and bus stop completely unlit",
            ],
            "impacts": [
                "creating an immediate electrocution and collision emergency",
                "causing severe night safety fears and frequent accidents",
                "requiring urgent power isolation and emergency crew dispatch",
            ],
        },
        "hinglish": {
            "subjects": [
                "sadak ki taraf jhuka hua street light khamba",
                "poore stretch ki 10-12 band padi street lights",
                "toot kar latki hui street light ki taar",
                "takkar se tedha hua light pole aur khula feeder box",
            ],
            "conditions": [
                "jisme nangi taaron se chingari nikal rahi hai",
                "jiski wajah se raat ko ghup andhera aur chori-hadsa ka dar hai",
                "jo paidal crossing ke upar bilkul neeche jhool rahi hai",
                "girls hostel aur bus stop ke bahar poora blackout kar chuka hai",
            ],
            "impacts": [
                "turant bijli kaat kar khamba aur taar theek karna zaroori hai",
                "raat ko mahilaon aur commuters ke liye bahut bada safety khatra hai",
            ],
        },
        "hi": {
            "subjects": [
                "सड़क की ओर झुक गया स्ट्रीट लाइट का खंभा",
                "पूरे मुख्य मार्ग की बंद पड़ी सभी 12 स्ट्रीट लाइटें",
                "टूटकर नीचे लटक रही स्ट्रीट लाइट की तार",
                "वाहन की टक्कर से टेढ़ा हुआ खंभा और खुला फीडर बॉक्स",
            ],
            "conditions": [
                "जिसके खुले तारों से चिंगारी निकल रही है",
                "जिससे पूरे इलाके में घना अंधेरा छाया रहता है",
                "जो पैदल यात्रियों के ठीक ऊपर लटक रही है",
            ],
            "impacts": [
                "करंट लगने और गंभीर दुर्घटना का तत्काल खतरा है, तुरंत कार्रवाई करें",
                "रात में महिलाओं व राहगीरों की सुरक्षा के लिए तत्काल मरम्मत आवश्यक है",
            ],
        },
    },
    ("Streetlight Damage", "Severe", "Medium"): {
        "en": {
            "subjects": [
                "six consecutive LED streetlights", "the market-square high-mast tower light",
                "a burnt streetlight feeder timer panel",
            ],
            "conditions": [
                "have been completely off after sunset",
                "failed following recent voltage fluctuations",
                "left the entire residential block unlit every evening",
            ],
            "impacts": [
                "making evening pedestrian crossings hazardous",
                "encouraging stray cattle collisions in the dark",
                "and needs electrical crew inspection and panel replacement",
            ],
        },
        "hinglish": {
            "subjects": [
                "lagatar chhah LED street lights", "bazaar chowk ka high-mast tower light",
                "street light ka jala hua feeder panel",
            ],
            "conditions": [
                "shaam hote hi bilkul band rehti hain", "voltage fluctuation ke baad se kharab pada hai",
                "jisse poori colony me shaam ko andhera rehta hai",
            ],
            "impacts": [
                "jisse shaam ko road cross karna mushkil hota hai",
                "electrician bhej ke panel aur lights badalwayein",
            ],
        },
        "hi": {
            "subjects": [
                "लगातार छह एलईडी स्ट्रीट लाइटें", "बाजार चौराहे की हाई-मास्ट टावर लाइट",
                "स्ट्रीट लाइट का जला हुआ फीडर पैनल",
            ],
            "conditions": [
                "सूर्यास्त के बाद से बिल्कुल नहीं जल रही हैं", "वोल्टेज गड़बड़ी के बाद से बंद पड़ी हैं",
                "जिससे पूरी कॉलोनी में शाम को अंधेरा रहता है",
            ],
            "impacts": [
                "जिससे शाम को सड़क पार करना जोखिम भरा हो गया है",
                "कृपया विद्युत टीम भेजकर पैनल और लाइटें ठीक कराएं",
            ],
        },
    },
    ("Streetlight Damage", "Moderate", "Medium"): {
        "en": {
            "subjects": [
                "two adjacent street lamps", "a rapidly flickering LED luminaire",
                "a broken glass fixture on pole 14", "a faulty automatic dusk-to-dawn sensor",
            ],
            "conditions": [
                "stay off or blink throughout the night",
                "leave the alley corner poorly lit after 8 pm",
                "fail to switch on automatically in the evening",
            ],
            "impacts": [
                "causing inconvenience to evening walkers and shopkeepers",
                "needing LED driver or bulb replacement soon",
            ],
        },
        "hinglish": {
            "subjects": [
                "gali ke mod ki do street lights", "raat bhar blink karne wali LED light",
                "khamba number 14 ka toota hua fixture", "kharab dusk-to-dawn timer sensor",
            ],
            "conditions": [
                "shaam ko on nahi hoti aur andhera rehta hai",
                "kuch der jal kar band ho jati hai",
                "jisse nukkad pe roshni nahi rehti",
            ],
            "impacts": [
                "jisse raat ko aane-jaane walon ko dikkat hoti hai",
                "electrician bhej ke bulb ya driver check karwayein",
            ],
        },
        "hi": {
            "subjects": [
                "गली के मोड़ की दो स्ट्रीट लाइटें", "रात भर टिमटिमाने वाली एलईडी लाइट",
                "खंभा संख्या 14 का खराब फिक्सचर", "खराब ऑटोमैटिक टाइमर सेंसर",
            ],
            "conditions": [
                "शाम के समय समय पर चालू नहीं होती हैं",
                "कुछ देर जलने के बाद बंद हो जाती है",
                "जिससे मोड़ पर पर्याप्त रोशनी नहीं रहती",
            ],
            "impacts": [
                "जिससे रात में आवागमन करने वाले नागरिकों को परेशानी होती है",
                "कृपया एलईडी ड्राइवर या बल्ब बदलवाया जाए",
            ],
        },
    },
    ("Streetlight Damage", "Minor", "Low"): {
        "en": {
            "subjects": [
                "a single dim street lamp", "a loose plastic diffuser cover",
                "a streetlight staying on during daytime", "an unlatched pole base junction cover",
            ],
            "conditions": [
                "at the end of a quiet cul-de-sac", "near the minor park pathway",
                "while neighboring lights work normally",
            ],
            "impacts": [
                "that can be fixed during scheduled electrical maintenance",
                "needing a simple timer adjustment or cover tightening",
            ],
        },
        "hinglish": {
            "subjects": [
                "aakhri kone ki ek dim street light", "lamp ka dheela plastic cover",
                "din me bhi jalti rehne wali ek light", "pole ke neeche junction box ka khula latch",
            ],
            "conditions": [
                "shaant residential gali me hai", "jabki baaki saari lights theek chal rahi hain",
            ],
            "impacts": [
                "routine round me bulb ya timer check kar lein",
                "chhota sa kaam hai, agle maintenance me tight karwa dein",
            ],
        },
        "hi": {
            "subjects": [
                "गली के छोर की एक मद्धम स्ट्रीट लाइट", "लैंप का ढीला प्लास्टिक कवर",
                "दिन के समय भी जलती रहने वाली एक लाइट", "खंभे के नीचे जंक्शन बॉक्स का ढीला ढक्कन",
            ],
            "conditions": [
                "शांत आवासीय गली में स्थित है", "जबकि आसपास की अन्य लाइटें ठीक जल रही हैं",
            ],
            "impacts": [
                "कृपया नियमित विद्युत रखरखाव में इसे ठीक कर दें",
                "सामान्य जांच के दौरान टाइमर या ढक्कन कसवा दिया जाए",
            ],
        },
    },
    ("Streetlight Damage", "Minor", "High"): {
        "en": {
            "subjects": [
                "a single fused streetlight", "the lone overhead lamp",
            ],
            "conditions": [
                "directly illuminating the hospital emergency drop-off",
                "above the steep railway foot-overbridge stairs",
            ],
            "impacts": [
                "leaving ambulance bays dark and needing urgent bulb replacement",
                "causing commuters to trip on dark steps at night",
            ],
        },
        "hinglish": {
            "subjects": [
                "ek akeli fuse street light", "seedhiyon ke upar ki single lamp",
            ],
            "conditions": [
                "seedhe hospital emergency gate ke upar lagi hai",
                "railway foot-overbridge ki seedhiyon ke bilkul upar hai",
            ],
            "impacts": [
                "jisse raat ko ambulance aur patients ko dikhai nahi deta, jaldi badal dein",
                "jisse andhere me log seedhiyon pe gir sakte hain, turant theek karein",
            ],
        },
        "hi": {
            "subjects": [
                "एक अकेली फ्यूज स्ट्रीट लाइट", "सीढ़ियों के ऊपर लगी एकमात्र लाइट",
            ],
            "conditions": [
                "सीधे अस्पताल के आपातकालीन द्वार के ऊपर लगी है",
                "रेलवे फुटओवर ब्रिज की सीढ़ियों के ठीक ऊपर है",
            ],
            "impacts": [
                "जिससे रात में एंबुलेंस व मरीजों को भारी परेशानी होती है, शीघ्र बदलें",
                "अंधेरे में यात्रियों के गिरने का तुरंत खतरा है, कृपया जल्दी ठीक कराएं",
            ],
        },
    },
}

OPENINGS = {
    "en": [
        "Urgent attention needed:", "Citizen grievance:", "Reporting a civic problem:",
        "Sir/Madam,", "Requesting municipal inspection:", "Local residents report that",
        "Ward commuters are facing trouble because", "Kindly look into this:", "",
    ],
    "hinglish": [
        "Sir kripya dhyan dein,", "Nagar Nigam se request hai:", "Mohalle ki shikayat:",
        "Bhaiya jaldi action lein,", "Ward residents pareshan hain kyunki",
        "Please team bhej ke check karein —", "Local logon ka kehna hai ki", "",
    ],
    "hi": [
        "महोदय, निवेदन है कि", "नगर निगम से अनुरोध है:", "स्थानीय नागरिकों की शिकायत:",
        "कृपया ध्यान दें,", "वार्ड निवासियों को परेशानी हो रही है क्योंकि",
        "संबंधित विभाग से आग्रह है:", "",
    ],
}

CLOSINGS = {
    "en": [
        "Please send a crew to resolve this.", "Kindly update status once inspected.",
        "Prompt action will help residents.", "Waiting for department action.",
        "Please inspect at the earliest.", "",
    ],
    "hinglish": [
        "Kripya jaldi team bhej ke theek karwayein.", "Iska solution jaldi kar dein.",
        "Check karke update zaroor dein.", "Please action lein.", "",
    ],
    "hi": [
        "कृपया शीघ्र टीम भेजकर समाधान कराएं।", "कृपया निरीक्षण कर उचित कार्रवाई करें।",
        "जल्द निराकरण करने का कष्ट करें।", "",
    ],
}

SPELLING_VARIANTS = [
    (r"\bpothole\b", ["pothole", "pot hole", "pot-hole"]),
    (r"\bstreetlight\b", ["streetlight", "street light", "street-light"]),
    (r"\bstreetlights\b", ["streetlights", "street lights"]),
    (r"\bleakage\b", ["leakage", "leaking", "water leak"]),
    (r"\bgarbage\b", ["garbage", "trash", "waste"]),
    (r"\bkachra\b", ["kachra", "kachara", "kooda"]),
    (r"\bgaddha\b", ["gaddha", "gadha", "khadda"]),
    (r"\bpaani\b", ["paani", "pani"]),
]

PII_PATTERNS = [
    re.compile(r"\b\d{10,12}\b"),
    re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}"),
]


def tokenize_shingles(text: str) -> set[str]:
    words = normalize_multilingual_text(text).split()
    shingles: set[str] = set(words)
    for i in range(len(words) - 1):
        shingles.add(f"{words[i]}_{words[i+1]}")
    return shingles


def jaccard_similarity(a: set[str], b: set[str]) -> float:
    if not a or not b:
        return 0.0
    return len(a & b) / len(a | b)


def apply_spelling_variations(text: str, rng: random.Random) -> str:
    out = text
    for pattern, choices in SPELLING_VARIANTS:
        if rng.random() < 0.35:
            out = re.sub(pattern, rng.choice(choices), out, count=1, flags=re.IGNORECASE)
    return out


def compose_complaint(
    category: str,
    severity: str,
    urgency: str,
    language: str,
    rng: random.Random,
) -> str:
    slot = SLOTS[(category, severity, urgency)][language]
    subj = rng.choice(slot["subjects"])
    cond = rng.choice(slot["conditions"])
    imp = rng.choice(slot["impacts"])
    opening = rng.choice(OPENINGS[language])
    closing = rng.choice(CLOSINGS[language])
    duration = rng.choice(DURATIONS[language])

    if language == "en":
        loc = rng.choice(LOCATIONS_EN)
        templates = [
            f"{opening} near {loc}, {subj} {cond} {duration}, {imp}. {closing}",
            f"{opening} {subj} {cond} at {loc} ({duration}), {imp}. {closing}",
            f"At {loc} {duration}, {subj} {cond}, {imp}. {closing}",
            f"{opening} {duration} around {loc}, {subj} {cond} — {imp}. {closing}",
        ]
    elif language == "hinglish":
        loc = rng.choice(LOCATIONS_HINGLISH)
        templates = [
            f"{opening} {loc} {duration} {subj} {cond}, {imp}. {closing}",
            f"{loc} {subj} {cond} ({duration}), {imp}. {closing}",
            f"{opening} {duration} {loc} {subj} {cond} aur {imp}. {closing}",
        ]
    else:
        loc = rng.choice(LOCATIONS_HI)
        templates = [
            f"{opening} {loc} {duration} {subj} {cond}, {imp}। {closing}",
            f"{loc} {subj} {cond} ({duration}), {imp}। {closing}",
            f"{opening} {duration} {loc} {subj} {cond} तथा {imp}। {closing}",
        ]

    text = rng.choice(templates)
    text = apply_spelling_variations(text, rng)
    text = re.sub(r"\s+", " ", text).strip()
    text = re.sub(r"^[,:\-—\s]+", "", text)
    if text and text[0].isascii() and text[0].isalpha():
        text = text[0].upper() + text[1:]
    return text


def generate_dataset(
    output_csv: Path = DATASET_PATH,
    summary_json: Path = DATASET_SUMMARY_PATH,
    total_records: int = TARGET_TOTAL,
    seed: int = RANDOM_SEED,
) -> dict[str, Any]:
    rng = random.Random(seed)
    categories = list(CATEGORY_TO_DEPARTMENT.keys())
    per_category = total_records // len(categories)

    tier_quotas: list[tuple[str, str, int]] = [
        ("Severe", "High", 300),
        ("Severe", "Medium", 90),
        ("Minor", "High", 30),
        ("Moderate", "Medium", 430),
        ("Minor", "Low", 400),
    ]
    assert sum(q for _, _, q in tier_quotas) == per_category

    language_choices = ["en", "hinglish", "hi"]
    language_weights = [0.45, 0.30, 0.25]

    records: list[dict[str, str]] = []
    seen_normalized: set[str] = set()
    bucket_shingles: dict[tuple[str, str], list[set[str]]] = collections.defaultdict(list)
    rejected_exact = 0
    rejected_near_dup = 0
    near_dup_threshold = 0.72

    for category in categories:
        department = CATEGORY_TO_DEPARTMENT[category]
        for severity, urgency, quota in tier_quotas:
            priority = derive_priority(severity, urgency)
            generated = 0
            attempts = 0
            while generated < quota:
                attempts += 1
                if attempts > quota * 80:
                    raise RuntimeError(
                        f"Exceeded attempts for {(category, severity, urgency)}: {generated}/{quota}"
                    )
                lang = rng.choices(language_choices, weights=language_weights, k=1)[0]
                text = compose_complaint(category, severity, urgency, lang, rng)

                if any(pat.search(text) for pat in PII_PATTERNS):
                    continue

                norm = normalize_multilingual_text(text)
                if len(norm) < 20 or norm in seen_normalized:
                    rejected_exact += 1
                    continue

                shingles = tokenize_shingles(text)
                bucket_key = (category, lang)
                existing_list = bucket_shingles[bucket_key]
                sample_pool = existing_list if len(existing_list) <= 300 else rng.sample(existing_list, 300)
                if any(jaccard_similarity(shingles, prev) >= near_dup_threshold for prev in sample_pool):
                    rejected_near_dup += 1
                    continue

                seen_normalized.add(norm)
                existing_list.append(shingles)
                records.append(
                    {
                        "complaint_id": "",
                        "complaint_text": text,
                        "issue_category": category,
                        "priority": priority,
                        "severity": severity,
                        "urgency": urgency,
                        "department": department,
                        "_language": lang,
                    }
                )
                generated += 1

    rng.shuffle(records)
    for idx, rec in enumerate(records, start=1):
        rec["complaint_id"] = f"CIV-2026-{idx:05d}"

    output_csv.parent.mkdir(parents=True, exist_ok=True)
    fieldnames = [
        "complaint_id",
        "complaint_text",
        "issue_category",
        "priority",
        "severity",
        "urgency",
        "department",
    ]
    with output_csv.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        for rec in records:
            writer.writerow({k: rec[k] for k in fieldnames})

    summary = {
        "total_records": len(records),
        "unique_complaint_ids": len({r["complaint_id"] for r in records}),
        "unique_normalized_texts": len(seen_normalized),
        "rejected_exact_duplicates_during_generation": rejected_exact,
        "rejected_near_duplicates_during_generation": rejected_near_dup,
        "near_duplicate_jaccard_threshold": near_dup_threshold,
        "category_distribution": dict(collections.Counter(r["issue_category"] for r in records)),
        "priority_distribution": dict(collections.Counter(r["priority"] for r in records)),
        "severity_distribution": dict(collections.Counter(r["severity"] for r in records)),
        "urgency_distribution": dict(collections.Counter(r["urgency"] for r in records)),
        "department_distribution": dict(collections.Counter(r["department"] for r in records)),
        "language_distribution": dict(collections.Counter(r["_language"] for r in records)),
        "labeling_rules": {
            "priority_derivation": "score = severity(Minor=1, Moderate=2, Severe=3) + urgency(Low=1, Medium=2, High=3); score>=5 -> High, 3..4 -> Medium, 2 -> Low",
            "department_mapping": CATEGORY_TO_DEPARTMENT,
        },
    }
    summary_json.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    return summary


def main() -> None:
    summary = generate_dataset()
    print(f"Saved dataset to: {DATASET_PATH}")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
