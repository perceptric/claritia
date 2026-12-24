// Wave 6 (docs/specific-forms.md). Health, wellness, beauty and fitness: one form for each very specific job.
// Forms about someone's health are marked phi: no news opt-in, and they stay drafts until the workspace confirms.
import type { FormTemplate } from "../types.ts";
import { agree, call, callOnly, date, email, files, fullName, jobs, long, many, matrix, me, medications, num, office, one, order, phone, phone2, photo, pick, rows, scale, sign, slider, smileys, stars, table, text, time, times, WEEK, when, yesno } from "./jobKit.ts";

const care = jobs("healthcare");
const well = jobs("wellness");
const beauty = jobs("beauty");
const fit = jobs("fitness");
const phi = true as const;

export const WAVE6_HEALTHCARE: FormTemplate[] = [
  care("Annual physical pre-visit", "Learn what changed this year, medicines and questions before a yearly physical.", "Please complete this before your appointment. It takes about three minutes.", "patient-intake questionnaire", "care", [
    ["The past year", one("How has your health changed this year?*", ["No changes", "A few changes", "Significant changes"]), long("Please describe the changes", { show: when("How has your health changed this year?", "not", "No changes") }), many("Hospital or specialist visits this year", ["Emergency room", "Hospital stay", "Surgery", "Specialist", "None"]), one("Hours of sleep on most nights*", ["Under 6", "6 to 8", "Over 8"])],
    ["Medicines and screenings", ...medications("Are you taking any medicines, vitamins or supplements now?", "Medicines you take now"), many("Screenings completed in the past two years", ["Blood pressure", "Cholesterol", "Diabetes", "Colon", "Breast or cervical", "Not sure"])],
    ["Questions and contact", long("Questions for your doctor"), date("Date of birth*~"), fullName("Patient's name"), phone("Phone*")],
  ], "Send to my care team", ["Your answers have been received", "Your care team will review them before your visit. If you feel unwell today, please call the office."], { phi, subs: "clinics" }),
  care("Travel vaccine consultation", "Plan travel vaccines from countries, dates, past vaccines and pregnancy.", "Some vaccines need four to six weeks to work, so please send this early.", "patient-intake appointment", "care", [
    ["Your trip", rows("Countries on your trip", ["Country", "Arriving:date", "Leaving:date"], "Add a country", { required: true, max: 8 }), many("Plans during the trip*", ["City stay", "Rural areas", "Safari or wildlife", "Medical or aid work", "Visiting family", "Cruise"])],
    ["Your health", many("Vaccines you have already had", ["Hepatitis A", "Hepatitis B", "Typhoid", "Yellow fever", "Rabies", "Not sure"]), one("Are you pregnant or planning a pregnancy?*", ["No", "Yes", "Prefer to discuss in person"]), text("Past reactions to vaccines, eggs or medicines"), files("Vaccine record")],
    ["Contact details", date("Date of birth*~"), fullName("Traveler's name"), phone("Phone*")],
  ], "Request travel consultation", ["Your request has been received", "A travel nurse will call within one business day to schedule your visit."], { phi, subs: "clinics", kind: "classic" }),
  care("New patient pediatric visit", "Collect birth history, feeding, sleep and vaccines before a child's first visit.", "Please complete this for each child. A parent or legal guardian should answer.", "patient-intake", "care", [
    ["The child", text("Child's full name*"), date("Child's date of birth*~"), one("Birth*~", ["On time", "Early", "Late"]), text("Complications at birth, if any"), files("Vaccine record")],
    ["Daily life", one("Feeding*", ["Breast milk", "Formula", "Both", "Solid food"]), num("Hours of sleep in a day*~"), many("Concerns you would like to discuss", ["Growth", "Speech", "Behavior", "Skin", "Stomach", "None"]), text("Allergies or ongoing conditions")],
    ["Parent or guardian", text("Your relationship to the child*"), fullName("Parent or guardian's name"), phone("Phone*~"), email("Email~"), text("Previous doctor or clinic")],
  ], "Send child's details", ["Your child's details have been received", "We will call to schedule the first visit. Please bring the vaccine record if you have one."], { phi, subs: "clinics" }),
  care("Pregnancy first visit intake", "Prepare a first pregnancy visit with dates, past pregnancies and concerns.", "Congratulations. Please share what you feel comfortable writing, and we will discuss the rest in person.", "patient-intake", "care", [
    ["This pregnancy", date("First day of your last period*~"), one("How was the pregnancy confirmed?*", ["Home test", "Blood test", "Ultrasound"]), many("Symptoms so far", ["Nausea", "Tiredness", "Bleeding", "Pain", "None"]), num("Past pregnancies*~"), text("Complications in a past pregnancy")],
    ["Your health", many("Conditions you have had", ["High blood pressure", "Diabetes", "Thyroid condition", "Asthma", "Depression or anxiety", "None of these"]), long("Medicines, vitamins and supplements"), one("Do you feel safe at home?", ["Yes", "No", "Prefer to talk in person"])],
    ["Contact details", date("Date of birth*~"), fullName(), phone("Phone*")],
  ], "Send visit details", ["Your details have been received", "We will call within one business day to schedule your visit. For heavy bleeding or severe pain, seek urgent care now."], { phi, subs: "clinics" }),
  care("Knee pain intake", "Measure knee pain on stairs, at rest and in sport before physical therapy.", "Move each slider to describe a usual day during the past week.", "patient-intake questionnaire", "care", [
    ["Your knee", one("Which knee hurts?*", ["Left", "Right", "Both"]), slider("Pain at rest*", 0, 10), slider("Pain on stairs*", 0, 10), slider("Pain after exercise*", 0, 10), one("When did it begin?*", ["This week", "Within 3 months", "Longer ago"])],
    ["History and goal", many("Signs you have noticed", ["Swelling", "Clicking", "Locking", "Giving way", "None of these"]), one("Past knee injury or surgery*", ["None", "Injury", "Surgery"]), text("Activity you want to return to*", { placeholder: "Running, gardening, work" })],
    ["Contact details", date("Date of birth*~"), fullName(), phone("Phone*")],
  ], "Send to my therapist", ["Your answers have been received", "Your therapist will review them before the first session."], { phi, subs: "physical-therapy" }),
  care("Migraine diary", "Track migraine attacks with triggers, strength, medicine and relief.", "Add a row for each attack this month. Patterns help us choose the right treatment.", "tracking report", "care", [
    ["Attacks this month", rows("Migraine attacks", ["Date:date", "Hours it lasted:number", "Strength from 1 to 10:number", "Medicine taken", "Relief:choice:Full;Partial;None"], "Add an attack", { required: true, max: 20 })],
    ["Patterns", many("Possible triggers", ["Stress", "Poor sleep", "Skipped meals", "Weather", "Hormones", "Bright screens"]), many("Signs before an attack", ["Flashing lights", "Neck pain", "Tiredness", "Food cravings", "None of these"]), num("Days of work or school missed~")],
    ["Patient details", date("Date of birth*~"), fullName("Patient's name")],
  ], "Send my diary", ["Your diary has been received", "Your doctor will review it before the next appointment."], { phi, subs: "clinics" }),
  care("Blood pressure home log", "Send a week of morning and evening blood pressure readings to a clinic.", "Sit quietly for five minutes before each reading, with your arm at heart level.", "tracking report", "care", [
    ["Readings this week", table("Morning and evening readings", ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"], ["Morning", "Evening"], { required: true, help: "Write both numbers, for example 128/82." }), one("Did you take your medicine every day?*", ["Yes", "Missed one or two", "Missed more", "I do not take any"])],
    ["Symptoms", many("Symptoms this week", ["Headache", "Dizziness", "Chest pain", "Swollen ankles", "None of these"]), text("Cuff or monitor used")],
    ["Patient details", date("Date of birth*~"), fullName("Patient's name")],
  ], "Send my readings", ["Your readings have been received", "Your care team will review them. If a reading is above 180/120, or you have chest pain, call emergency services now."], { phi, subs: "clinics" }),
  care("Allergy testing preparation", "Confirm which medicines were stopped and which signs appear before a skin test.", "Some medicines change the result. Ask your doctor before stopping any of them.", "checklist patient-intake", "care", [
    ["Preparation", matrix("Medicines stopped before the test*", ["Antihistamines, 5 days", "Cold and sleep medicines, 3 days", "Stomach acid tablets, 1 day", "Skin creams on the arms, 1 day"], ["Done", "Not yet", "I do not take this"]), one("Season when symptoms are worst*", ["Spring", "Summer", "Fall", "Winter", "All year"])],
    ["Symptoms and reactions", many("Symptoms you have*", ["Sneezing", "Itchy eyes", "Wheezing", "Hives", "Swelling", "Stomach upset"]), text("Suspected causes", { placeholder: "Cats, pollen, peanuts" }), one("Have you ever had a severe reaction?*", ["No", "Yes", "Not sure"]), one("Do you have asthma?*", ["No", "Yes, well controlled", "Yes, not controlled"])],
    ["Patient details", date("Date of birth*~"), fullName("Patient's name"), phone("Phone*")],
  ], "Confirm preparation", ["Your preparation has been received", "A nurse will call if your test should be moved to another day."], { phi, subs: "clinics" }),
  care("Medication transfer to a new pharmacy", "Move prescriptions to a new pharmacy with one list and one signature.", "We will contact your current pharmacy for you. Most transfers take one business day.", "request", "care", [
    ["Your prescriptions", rows("Prescriptions to transfer", ["Medicine", "Strength", "Days left:number"], "Add a prescription", { required: true, max: 20 }), text("Current pharmacy and city*"), phone2("Current pharmacy phone")],
    ["Pickup and insurance", one("Pickup or delivery*", ["Pick up in store", "Drive-through", "Home delivery"]), text("Prescription insurance plan"), photo("Photo of your insurance card"), text("Allergies to medicines*", { placeholder: "Write none if you have none" })],
    ["Patient details", date("Date of birth*~"), fullName("Patient's name"), phone("Phone*"), sign("Signature")],
  ], "Transfer my prescriptions", ["Your transfer has been requested", "We will text you when your medicines are ready."], { phi, subs: "pharmacy" }),
  care("Caregiver weekly visit note", "Record meals, walking, mood and skin during a home care visit.", "Complete one note for each visit before leaving the home.", "report checklist", "care", [
    ["Care given", matrix("Tasks during the visit*", ["Meals prepared", "Medicines reminded", "Bathing or washing", "Walking or exercise", "Light housekeeping", "Fluids encouraged"], ["Done", "Declined", "Not needed"]), one("Mood today*", ["Cheerful", "Calm", "Low", "Confused"]), one("Appetite today*", ["Good", "Fair", "Poor"])],
    ["Observations", many("Changes to report", ["New bruise or sore", "Fall or near fall", "More pain", "Trouble breathing", "None of these"]), long("Notes for the family and nurse"), text("Client's full name*~"), date("Date of the visit*~"), text("Caregiver's name*")],
  ], "Submit visit note", ["The visit note has been recorded", "The nurse has been notified of any changes you marked."], { phi, internal: true, subs: "home-care" }),
  care("Hearing test booking", "Offer times for a hearing test and learn where hearing is most difficult.", "The test is painless and takes about 45 minutes.", "appointment", "care", [
    ["Times for the test", times("Times that suit you for a hearing test*", ["Mon", "Tue", "Wed", "Thu", "Fri"], ["9 am", "11 am", "2 pm", "4 pm"])],
    ["Your hearing", many("Where is hearing most difficult?*", ["Restaurants", "Phone calls", "Television", "Meetings", "At home"]), one("Do you hear ringing or buzzing?*", ["No", "Sometimes", "All the time"]), one("Do you wear hearing aids now?*", ["No", "Yes", "I stopped wearing them"]), text("Work or hobbies with loud noise")],
    ["Contact details", date("Date of birth*~"), fullName(), phone("Phone*")],
  ], "Request a hearing test", ["Your request has been received", "We will call to confirm your appointment."], { phi, subs: "clinics" }),
  care("Same-day urgent care check-in", "Check patients in before arrival with the problem, pain level and insurance.", "If you have chest pain, trouble breathing or heavy bleeding, call emergency services now.", "patient-intake appointment", "care", [
    ["Your visit", one("Main reason for the visit*", ["Fever or infection", "Injury", "Cut or burn", "Stomach problem", "Rash or allergy", "Something else"]), one("When did this start?*", ["Today", "Yesterday", "This week", "Longer ago"]), one("Pain right now*", ["None", "Mild", "Moderate", "Severe"]), many("Existing conditions", ["Diabetes", "Heart condition", "Asthma", "Pregnancy", "None of these"]), one("Expected arrival*", ["Within an hour", "This afternoon", "This evening"])],
    ["Patient details", photo("Photo of your insurance card"), date("Date of birth*~"), fullName("Patient's name"), phone("Phone*")],
  ], "Check in for today", ["You are checked in", "We will text you the approximate waiting time. Please bring a photo ID."], { phi, subs: "clinics", kind: "tap" }),
];

export const WAVE6_WELLNESS: FormTemplate[] = [
  well("Teeth whitening suitability", "Show patients whether whitening suits them, based on sensitivity and past work.", "Six questions show which kind of whitening may suit your teeth.", "eligibility quiz", "marketing care", [
    ["Your teeth", pick("How sensitive are your teeth to cold?*", { "Not at all": 4, "A little": 2, "Very": 0 }), pick("Do you have crowns, veneers or fillings on your front teeth?*", { "None": 4, "One or two": 2, "Several": 0 }), pick("When was your last dental cleaning?*", { "Within 6 months": 3, "Within a year": 2, "Longer ago": 0 })],
    ["Your goal", pick("Have you whitened your teeth before?*", { "Yes, without problems": 3, "Never": 2, "Yes, with discomfort": 0 }), pick("Do you have gum pain or bleeding?*", { "No": 4, "Sometimes": 1, "Often": 0 }), one("Result you hope for*", ["A shade or two lighter", "Several shades lighter", "Even out stains"])],
    ["Contact details", fullName(), phone("Phone*")],
  ], "See my result", ["Your result is ready", "A dentist confirms every result at a short visit before treatment."], { phi, subs: "dental", bands: [[13, "Whitening is likely to suit you", "Your answers show no common reason to wait."], [7, "Whitening may suit you with some care", "A gentler treatment, or a cleaning first, may be the better start."], [0, "Please see a dentist first", "Sensitivity, gum problems or dental work should be checked before whitening."]] }),
  well("Child's first dental visit", "Prepare a child's first dental visit with age, habits and level of fear.", "A little preparation makes the first visit calm. We move at your child's pace.", "patient-intake", "care", [
    ["Your child", text("Child's full name*"), date("Child's date of birth*~"), text("Name your child likes to be called~"), one("How does your child feel about the visit?*", ["Excited", "Unsure", "Afraid"]), text("A favorite toy, song or character")],
    ["Teeth and habits", num("Times teeth are brushed each day*~"), one("Fluoride toothpaste*~", ["Yes", "No", "Not sure"]), many("Habits", ["Thumb sucking", "Pacifier", "Bottle at bedtime", "Teeth grinding", "None of these"]), text("Tooth pain or injury to look at"), text("Health conditions or allergies")],
    ["Parent or guardian", text("Your relationship to the child*"), fullName("Parent or guardian's name"), phone("Phone*")],
  ], "Request first visit", ["Your request has been received", "We will call to schedule the visit and send a picture guide to read together."], { phi, subs: "dental" }),
  well("Braces consultation", "Collect age, concerns, photos and past treatment before a braces consultation.", "Share your goals and we will recommend a treatment plan.", "consultation patient-intake", "care sales", [
    ["Your smile", one("Who is the treatment for?*", ["An adult", "A teenager", "A child"]), many("Concerns about the teeth or bite*", ["Crowding", "Gaps", "Overbite", "Underbite", "Crooked teeth"]), text("Past braces, retainers or extractions"), photo("Photo of the smile from the front"), photo("Photo of the teeth from the side")],
    ["Treatment and cost", many("Treatments you would consider", ["Metal braces", "Clear braces", "Clear aligners", "Please advise me"]), one("Dental insurance with braces cover*", ["Yes", "No", "Not sure"]), text("Insurance company", { show: when("Dental insurance with braces cover", "is", "Yes") })],
    ["Contact details", date("Patient's date of birth*~"), fullName("Patient's name"), phone("Phone*"), text("Parent or guardian, if under 18")],
  ], "Request a consultation", ["Your request has been received", "We will call within one business day. The first consultation includes a scan of the teeth."], { phi, subs: "dental" }),
  well("Night guard check", "Rate jaw pain, grinding and headaches to see if a night guard may help.", "Think about the past two weeks when you move the sliders.", "questionnaire patient-intake", "care", [
    ["Past two weeks", slider("Jaw pain on waking*", 0, 10), slider("Morning headaches each week*", 0, 7), slider("Quality of your sleep*", 0, 10), one("Has anyone heard you grind your teeth?*", ["Yes", "No", "I sleep alone"])],
    ["Teeth and history", many("Signs you have noticed", ["Worn teeth", "Chipped teeth", "Clicking jaw", "Sore cheeks", "None of these"]), one("Night guard use*", ["Never", "I have one that fits", "I have one that does not fit"])],
    ["Contact details", date("Date of birth*~"), fullName(), phone("Phone*")],
  ], "Send to my dentist", ["Your answers have been received", "Your dentist will review them and call you about the next step."], { phi, subs: "dental" }),
  well("Teen therapy intake", "Begin therapy for a teenager with the reason, safety and privacy choices.", "If your teenager is in danger now, please call or text 988 or your local emergency number.", "patient-intake", "care", [
    ["The teenager", text("Teenager's full name*"), date("Teenager's date of birth*~"), text("School and grade~"), long("What led you to look for support?*"), one("Does your teenager know about this request?*", ["Yes, and agrees", "Yes, but is unsure", "Not yet"])],
    ["Safety and privacy", one("Are you worried about their safety?*", ["No", "Somewhat", "Yes"]), many("Recent changes", ["Sleep", "Eating", "School marks", "Friendships", "Anger", "Low mood"]), one("What should the therapist share with you?*", ["Safety concerns only", "General progress", "Please discuss with us both"])],
    ["Parent or guardian", one("Legal custody*", ["I have full custody", "Shared custody", "I am a legal guardian"]), fullName("Parent or guardian's name"), phone("Phone*~"), email("Email~")],
  ], "Request therapy", ["Your request has been received", "A therapist will call within one business day. For urgent help at any hour, call or text 988."], { phi, subs: "therapy" }),
  well("Anxiety screening", "Rate worry, sleep and restlessness over two weeks before a first session.", "How often have these bothered you in the past two weeks? This screening does not give a diagnosis.", "questionnaire scorecard", "care", [
    ["Past two weeks", scale("Feeling nervous or on edge*", "Never", "Nearly every day"), scale("Being unable to stop worrying*", "Never", "Nearly every day"), scale("Trouble relaxing*", "Never", "Nearly every day"), scale("Being so restless that it is hard to sit still*", "Never", "Nearly every day"), scale("Feeling afraid that something awful might happen*", "Never", "Nearly every day")],
    ["Daily life", one("How difficult has this made daily life?*", ["Not difficult", "Somewhat difficult", "Very difficult"]), one("Have you had thoughts of harming yourself?*", ["No", "Yes", "Prefer to talk in person"]), long("Anything else we should know")],
    ["Contact details", fullName(), phone("Phone*")],
  ], "Send my answers", ["Your answers have been received", "A therapist will call within one business day. If you are thinking about harming yourself, call or text 988 now."], { phi, subs: "therapy" }),
  well("Eating disorder support request", "Request eating disorder support with care needs and a safe way to reach you.", "Thank you for reaching out. Share only what feels comfortable.", "patient-intake callback", "care", [
    ["Support needed", one("Who needs support?*", ["Me", "My child", "Another person I care about"]), long("What has been happening?*"), one("How long has this been going on?*", ["Under 6 months", "6 months to 2 years", "Longer"]), text("Doctor or clinic involved now")],
    ["Health and home", many("Recent signs", ["Fainting or dizziness", "Fast weight change", "Skipped meals", "Trouble sleeping", "None of these"]), one("Is there support at home?*", ["Yes", "A little", "No"]), one("Kind of help you prefer", ["One-to-one therapy", "Group support", "Family therapy", "Please advise me"])],
    ["Contact details", one("Safest way to contact you*", ["Phone call", "Text message", "Email"]), fullName(), phone("Phone*~"), email("Email~")],
  ], "Request support", ["Your request has been received", "A counselor will contact you privately within one business day. If someone faints or has chest pain, seek urgent care now."], { phi, subs: "therapy" }),
  well("Deep tissue massage intake", "Set pressure, focus areas and injuries before a deep tissue massage.", "Your therapist reads this before the session and will check in with you throughout.", "intake appointment", "care", [
    ["Pressure and pain", slider("Pressure you prefer*", 1, 10), slider("Muscle tension today*", 0, 10), slider("Hours at a desk each day", 0, 14, { unit: "hours" }), many("Areas to focus on*", ["Neck and shoulders", "Upper back", "Lower back", "Legs", "Arms and hands", "Feet"])],
    ["Health check", many("Conditions to know about*", ["Blood clots", "Recent surgery", "Fracture", "Skin condition", "Pregnancy", "None of these"]), text("Areas to avoid"), one("Do you take blood thinners or pain medicine?*", ["No", "Yes"])],
    ["Contact details", fullName(), phone("Phone*")],
  ], "Send to my therapist", ["Your intake has been received", "Your therapist will review it before the session."], { phi, subs: "massage" }),
  well("Hot stone massage health check", "Check heart, skin, pregnancy and heat sensitivity before a hot stone massage.", "Heat is not suitable for everyone. Please answer each line.", "checklist consent", "care", [
    ["Health check", matrix("Is each statement true for you?*", ["I can feel hot and cold normally", "I have no open wounds or burns", "My blood pressure is under control", "I am not pregnant", "I have no heart condition"], ["Yes", "No", "Not sure"]), text("Details for any answer of no or not sure")],
    ["Comfort", one("Stone temperature you prefer*", ["Mild", "Warm", "Hot"]), many("Areas to avoid with heat", ["Neck", "Lower back", "Legs", "Feet", "None"]), agree("I will tell the therapist at once if the stones feel too hot"), fullName(), phone("Phone*")],
  ], "Submit health check", ["Your health check has been received", "If any answer needs attention, we will call to suggest another massage."], { phi, subs: "massage" }),
  well("Food and symptom diary", "Track meals, times and symptoms for a nutritionist to review.", "Add a row for each meal or snack, even when you felt well.", "tracking report", "care", [
    ["Your meals", rows("Meals and symptoms", ["Time", "Food and drink", "Symptom", "Strength:choice:None;Mild;Moderate;Severe"], "Add a meal", { required: true, max: 15 }), num("Glasses of water today~")],
    ["Your day", date("Date of this diary*~"), one("Stress level today*", ["Low", "Medium", "High"]), one("Sleep last night*", ["Good", "Fair", "Poor"]), text("Medicines or supplements taken")],
    ["Your details", fullName(), email("Email")],
  ], "Send my diary", ["Your diary has been received", "Your nutritionist will look for patterns before your next session."], { phi, subs: "nutrition" }),
  well("Acupuncture first visit", "Learn the main concern, medicines and comfort with needles before acupuncture.", "Please eat a light meal before your visit and wear loose clothing.", "patient-intake appointment", "care", [
    ["Your concern", long("Main concern to treat*"), one("How long have you had it?*", ["Days", "Weeks", "Months", "Years"]), one("Have you had acupuncture before?*", ["Yes", "No"]), one("How do you feel about needles?*", ["Comfortable", "A little nervous", "Very nervous"])],
    ["Your health", many("Conditions to consider*", ["Bleeding disorder", "Pacemaker", "Pregnancy", "Metal allergy", "None of these"]), text("Medicines, including blood thinners*"), one("Sleep during the past month*", ["Restful", "Broken", "Very poor"]), text("Digestion or appetite changes")],
    ["Contact details", date("Date of birth*~"), fullName(), phone("Phone*")],
  ], "Request first visit", ["Your request has been received", "We will call to confirm a time. The first visit lasts about 75 minutes."], { phi }),
  well("Whiplash recovery intake", "Record the accident, pain areas, scans and claim before chiropractic care.", "If you have numbness, weakness or a severe headache, please seek urgent care before this visit.", "patient-intake", "care", [
    ["The accident", date("Date of the accident*~"), text("State where it happened~"), one("Direction of the impact*", ["From behind", "From the front", "From the side", "Not a vehicle accident"]), one("Did you go to a hospital?*", ["Yes, the same day", "Yes, later", "No"]), files("X-ray, scan or hospital report")],
    ["Symptoms", many("Areas that hurt*", ["Neck", "Shoulders", "Upper back", "Lower back", "Head", "Jaw"]), many("Other symptoms", ["Dizziness", "Tingling arms", "Trouble sleeping", "Trouble concentrating", "None of these"])],
    ["Claim and contact", text("Claim number~"), text("Insurance company or lawyer~"), date("Date of birth*~"), fullName(), phone("Phone*")],
  ], "Send recovery intake", ["Your intake has been received", "We will call within one business day to schedule an examination."], { phi, subs: "chiropractic" }),
];

export const WAVE6_BEAUTY: FormTemplate[] = [
  beauty("Lip filler first visit", "Review goals, past filler and medicines before a first lip filler visit.", "A licensed injector reviews your answers before your consultation.", "consultation intake", "care sales", [
    ["Your goal", one("Result you would like*", ["Subtle volume", "More definition", "Even out the shape", "Add moisture"]), one("Have you had filler before?*", ["Never", "Within a year", "Over a year ago"]), text("Product used last time", { show: when("Have you had filler before?", "not", "Never") }), photo("Photo of your lips, relaxed"), date("Event you are preparing for")],
    ["Safety check", many("Please select any that apply*", ["Cold sores", "Blood thinners", "Pregnancy or nursing", "Autoimmune condition", "Allergy to lidocaine", "None of these"]), text("Medicines and supplements*"), one("Dental work within two weeks*", ["No", "Yes, already done", "Yes, planned"])],
    ["Contact details", date("Date of birth*~"), fullName(), phone("Phone*")],
  ], "Request a consultation", ["Your request has been received", "Our injector will review your answers and call within one business day."], { phi }),
  beauty("Laser tattoo removal consultation", "Assess a tattoo's age, colors and size before laser removal.", "Every tattoo responds differently. These details help us estimate the number of sessions.", "consultation quote", "care sales", [
    ["The tattoo", photo("Photo of the tattoo*"), one("Size of the tattoo*", ["Smaller than a playing card", "Size of a hand", "Larger than a hand", "Full sleeve or back"]), num("Age of the tattoo (years)*~"), many("Ink colors*", ["Black", "Red", "Blue or green", "Yellow or white"]), text("Place on the body*~")],
    ["Your skin", one("How does your skin react to sun?*", ["Always burns", "Burns, then tans", "Rarely burns", "Never burns"]), many("Conditions to consider*", ["Raised scars", "Medicine that increases sun sensitivity", "Recent tan", "Pregnancy", "None of these"]), one("Goal*", ["Remove it completely", "Lighten it for a new tattoo"])],
    ["Contact details", date("Date of birth*~"), fullName(), phone("Phone*")],
  ], "Request an assessment", ["Your request has been received", "A specialist will send an estimated number of sessions and price."], { phi }),
  beauty("Hair extension consultation", "Match hair extensions by length, method, budget and daily care.", "Slide to what suits you. We will confirm the color match in person.", "consultation quote", "sales", [
    ["Your look", slider("Length you would like (inches)*", 12, 30), slider("Extra volume you would like*", 1, 10), slider("Budget for hair and fitting*", 150, 3000, { step: 50, format: "money" }), one("Method*", ["Tape-in", "Clip-in", "Sewn-in", "Fusion", "Please advise me"])],
    ["Your hair", text("Natural and current hair color*"), one("Condition of your hair*", ["Healthy", "Some breakage", "Thinning"]), one("Time for daily care*", ["Under 10 minutes", "10 to 20 minutes", "Over 20 minutes"]), photo("Photo of your hair in daylight")],
    ["Contact details", me()],
  ], "Request color match", ["Your request has been received", "A stylist will reply within one business day with options and prices."], { subs: "salons" }),
  beauty("Balayage photo quote", "Quote balayage from current and goal photos, length and color history.", "Two photos in daylight give the most accurate quote.", "quote", "sales", [
    ["Your photos", photo("Photo of your hair today*"), photo("Photo of the color you would like*"), one("Hair length*", ["Chin", "Shoulder", "Mid-back", "Longer"]), one("Hair thickness*", ["Fine", "Medium", "Thick"])],
    ["Color history", many("In the past two years*", ["Box color", "Salon color", "Bleach", "Henna", "No color"]), text("Date and details of your last color"), date("Preferred appointment date~"), text("Preferred stylist~")],
    ["Contact details", me()],
  ], "Request color quote", ["Your photos have been received", "A colorist will reply with a price and the time needed within one business day."], { subs: "salons" }),
  beauty("Keratin treatment suitability", "Check whether a keratin treatment suits a client's hair and health.", "Your answers show whether to go ahead, wait or choose another treatment.", "eligibility quiz", "marketing care", [
    ["Your hair", pick("What is your hair type?*", { "Straight": 1, "Wavy": 3, "Curly": 4, "Very curly": 4 }), pick("When was your last bleach or relaxer?*", { "Never": 4, "Over 3 months ago": 3, "Within 3 months": 0 }), pick("How would you describe your hair's strength?*", { "Strong": 4, "Some breakage": 2, "Very fragile": 0 })],
    ["Your health", pick("How is your scalp today?*", { "Healthy": 4, "Dry": 2, "Sore or broken": 0 }), one("Are you pregnant or nursing?*", ["No", "Yes", "Prefer to discuss in person"]), many("Sensitivities", ["Strong smells", "Asthma", "Skin allergies", "None of these"])],
    ["Contact details", fullName(), phone("Phone*")],
  ], "See my result", ["Your result is ready", "A stylist will confirm with a strand test. Please speak with us first if you are pregnant or have asthma."], { phi, subs: "salons", bands: [[12, "Your hair looks suitable", "A strand test is the only step left."], [7, "A gentler formula may suit you", "Some breakage or recent color calls for more care."], [0, "Please wait for now", "Repair treatments first will protect your hair."]] }),
  beauty("Brow lamination booking", "Take brow lamination bookings with skin care, reactions and patch test.", "First-time clients need a patch test at least 24 hours before the treatment.", "appointment", "operations", [
    ["Appointment", times("Times that suit you for the treatment*", ["Tue", "Wed", "Thu", "Fri", "Sat"], ["10 am", "1 pm", "4 pm", "6 pm"]), many("Add to the treatment", ["Tint", "Shaping", "Lash lift"])],
    ["Your skin", many("Skin care used this month*", ["Retinol", "Acid peel", "Acne medicine", "None of these"]), one("Past reaction to tint, wax or glue*", ["No", "Yes", "Not sure"]), one("Patch test*", ["Completed here", "I need one", "Not sure"])],
    ["Contact details", callOnly(), email("Email", { required: false })],
  ], "Book brow treatment", ["Your booking has been requested", "We will confirm your patch test and appointment by text message."], { phi }),
  beauty("Quince hair and makeup trial", "Plan a quinceañera look with dress color, theme, court and trial date.", "We would be honored to be part of the celebration. Tell us about the look.", "wedding appointment", "sales events", [
    ["The celebration", date("Date of the celebration*~"), time("Time everyone must be ready*~"), text("Dress color and style*"), text("Theme"), num("People in the court who need hair or makeup*")],
    ["The look", many("Services*", ["Hair", "Makeup", "Lashes", "Nails", "Crown placement"]), files("Photos of looks you love"), text("Allergies or sensitive skin"), date("Preferred date for the trial*")],
    ["Contact details", text("Name of the quinceañera*"), text("Address where we will get ready"), call()],
  ], "Request a trial", ["Your request has been received", "We will reply within one business day with prices and trial times."], { subs: "salons" }),
  beauty("Barber chair rental application", "Take chair rental applications with license, clients, days and tools.", "We are looking for licensed barbers who care about their work and their clients.", "application", "recruiting operations", [
    ["Your work", text("Barber license number and state*"), num("Years of barbering experience*~"), num("Regular clients each week*~"), many("Services you offer*", ["Fades", "Beards", "Straight razor", "Kids' cuts", "Color", "Braids"]), text("Link to your work~", { placeholder: "Instagram or website" })],
    ["The chair", one("Arrangement*", ["Weekly rent", "Monthly rent", "Share of sales"]), many("Days you would work*", WEEK), date("Start date*~"), one("Do you have liability insurance?*", ["Yes", "No, but I will get it"]), files("Copy of your license")],
    ["Contact details", call()],
  ], "Apply for a chair", ["Your application has been received", "The shop owner will contact you within three business days to arrange a visit."], { subs: "salons" }),
  beauty("Nail salon group booking", "Book nail services for a group with prices, gel removal and drinks.", "For four guests or more. We hold the chairs with a confirmation call.", "order booking", "operations sales", [
    ["Services", order("Services for the group*", { "Classic manicure": 28, "Gel manicure": 45, "Classic pedicure": 42, "Spa pedicure": 60, "Gel removal": 12, "Nail art, two nails": 10, "Sparkling wine or juice": 8 }, "Group total")],
    ["The visit", num("Number of guests*~", { min: 4, max: 30 }), date("Date of the visit*~"), time("Arrival time*~"), text("Occasion~", { placeholder: "Birthday, bridal party" }), text("Allergies or accessibility needs")],
    ["Contact details", call()],
  ], "Request group booking", ["Your group booking has been requested", "We will call within one business day to confirm the chairs."], { subs: "salons" }),
  beauty("Facial aftercare check-in", "Follow up after a facial on redness, comfort and products used.", "Please answer two or three days after your treatment.", "feedback questionnaire", "care success", [
    ["Your skin now", smileys("How does your skin feel today?*"), stars("How satisfied are you with the result?*"), scale("Redness today*", "None", "Strong"), one("Have you had any reaction?*", ["No", "Mild dryness", "Spots", "Swelling or pain"])],
    ["Care at home", many("Products used since the facial", ["Cleanser", "Sunscreen", "Serum", "Makeup", "None"]), one("Next visit you would prefer", ["In 4 weeks", "In 6 weeks", "Not sure"]), photo("Photo of your skin"), fullName(), phone("Phone*")],
  ], "Send my check-in", ["Thank you for checking in", "If you reported swelling or pain, we will call you today."], { phi, subs: "spas" }),
  beauty("Prenatal spa day form", "Confirm comfort and doctor's approval before prenatal spa treatments.", "Congratulations. A few answers help us keep the day safe and comfortable.", "checklist consent", "care", [
    ["Health check", matrix("Please confirm each point*", ["I am past the first 12 weeks", "My doctor approves of massage", "I have no high blood pressure", "I have no bleeding or cramps", "I have no blood clots"], ["Yes", "No", "Not sure"]), num("Weeks pregnant*~", { min: 1, max: 42 })],
    ["Your day", many("Treatments you would enjoy*", ["Prenatal massage", "Facial", "Foot soak", "Manicure"]), many("Comfort needs", ["Side-lying pillow", "Extra breaks", "No scented oils", "Cool room"]), date("Preferred spa day*"), fullName(), phone("Phone*")],
  ], "Submit spa form", ["Your form has been received", "If anything needs your doctor's approval, we will call before confirming your day."], { phi, subs: "spas" }),
  beauty("Tattoo design deposit", "Take tattoo requests with size, placement, references and a deposit choice.", "The deposit covers the drawing and is taken off the final price.", "order deposit", "sales operations", [
    ["Deposit", order("Size of the tattoo*", { "Small, up to 3 inches": 50, "Medium, up to 6 inches": 100, "Large, over 6 inches": 200, "Full day session": 400 }, "Deposit due")],
    ["The design", long("Describe the design*"), files("Reference images"), text("Placement on the body*~"), one("Color*~", ["Black and gray", "Full color", "Undecided"]), yesno("Is this covering an older tattoo?*"), date("Preferred date")],
    ["Contact details", date("Date of birth*"), call()],
  ], "Request my design", ["Your design request has been received", "Your artist will contact you with a payment link for the deposit and a first sketch date."], { subs: "tattoo" }),
];

export const WAVE6_FITNESS: FormTemplate[] = [
  fit("Yoga teacher training application", "Review practice, reasons and injuries for a yoga teacher training place.", "We read every application by hand. There is no perfect answer.", "application", "teachers operations", [
    ["Your practice", num("Years of yoga practice*~"), text("Style you practice most*~"), text("Teacher or studio who knows you"), long("Why would you like to teach?*")],
    ["The training", one("Program*", ["200 hours, weekends", "200 hours, four weeks", "300 hours, advanced"]), text("Injuries or conditions we should plan for"), one("Payment*", ["In full", "Monthly plan", "I would like to apply for a scholarship"]), one("Can you attend every session?*", ["Yes", "I may miss one or two", "I need to discuss dates"])],
    ["Contact details", me()],
  ], "Submit application", ["Your application has been received", "We will reply within five business days and invite you to a short conversation."], { subs: "studios" }),
  fit("Injury and movement screen", "Screen a new client's movement, pain and past injuries before training.", "Please try each movement slowly. Stop if anything hurts.", "checklist intake", "care teachers", [
    ["Movement check", matrix("Can you do each movement without pain?*", ["Squat to a chair", "Reach both arms overhead", "Touch your shins", "Stand on one leg for ten seconds", "Kneel and stand up"], ["Yes", "With some pain", "No"])],
    ["Health and history", many("Past injuries or surgery*", ["Back", "Knee", "Shoulder", "Ankle", "Hip", "None of these"]), one("Has a doctor limited your exercise?*", ["No", "Yes"]), text("Please describe the limits", { show: when("Has a doctor limited your exercise?", "is", "Yes") }), many("Conditions to consider*", ["Heart condition", "High blood pressure", "Diabetes", "Asthma", "None of these"])],
    ["Contact details", date("Date of birth*~"), fullName(), phone("Phone*")],
  ], "Send movement screen", ["Your screen has been received", "Your trainer will adapt the first session to your answers."], { phi, subs: "personal-training" }),
  fit("Weight loss challenge sign-up", "Enter members in a weight loss challenge with goals, team and check-ins.", "The challenge runs for eight weeks. Healthy progress matters more than speed.", "registration signup", "events marketing", [
    ["Your goals", slider("Weight loss goal (pounds)*", 2, 25), slider("Workouts you will aim for each week*", 1, 7), slider("Hours of sleep you will aim for*", 5, 10, { unit: "hours" }), one("Main reason for joining*", ["More energy", "Better health", "Company of a team", "An event"])],
    ["Team and check-ins", text("Team name or teammates"), one("Weekly check-in day*", ["Monday", "Wednesday", "Saturday"]), many("Support you would like", ["Meal ideas", "Group workouts", "Coach messages", "Private weigh-ins"]), agree("I understand that I should ask a doctor before a new diet or exercise plan")],
    ["Contact details", me()],
  ], "Join the challenge", ["You are in the challenge", "We will email the starting date, your team and the first week's plan."], { subs: "gyms", seasons: [1, 2] }),
  fit("Boxing trial class", "Reserve a boxing trial with experience, gloves, injuries and class time.", "Your first class is complimentary, and gloves are provided.", "class booking", "sales teachers", [
    ["Your trial", one("Boxing experience*", ["New to boxing", "A few classes", "I train regularly"]), one("Class time*", ["6 am", "12 pm", "6 pm", "Saturday 10 am"]), one("Gloves*", ["I have my own", "Please lend me a pair"]), one("What interests you most?*", ["Fitness", "Technique", "Sparring", "Stress relief"]), many("Injuries to plan around", ["Hands or wrists", "Shoulders", "Knees", "Back", "None"])],
    ["Contact details", me()],
  ], "Reserve my trial", ["Your trial is reserved", "Please arrive fifteen minutes early for hand wraps. Water and a towel are all you need."], { subs: "gyms" }),
  fit("Climbing belay test sign-off", "Record a climber's belay test, from the knot to the catch.", "The instructor completes this while watching the climber.", "checklist evaluation", "teachers operations", [
    ["Belay test", matrix("Result of each skill*", ["Harness fitted correctly", "Figure eight knot", "Belay device threaded", "Partner check", "Climbing commands", "Catching a fall", "Smooth lowering"], ["Pass", "Needs practice"]), one("Type of belay*", ["Top rope", "Lead"]), one("Overall result*", ["Passed", "Retest needed"])],
    ["Sign-off", text("Climber's name*~"), date("Date of the test*~"), text("Notes for the climber"), text("Instructor's name*"), sign("Instructor's signature")],
  ], "Record belay test", ["The belay test has been recorded", "The climber's profile will show the new status at the front desk."], { internal: true, subs: "gyms" }),
  fit("Swim fitness assessment", "Rate a swimmer's comfort, breathing and strokes to choose a class level.", "Rate yourself honestly. We will confirm the level in the water.", "evaluation questionnaire", "teachers", [
    ["Your swimming", stars("How comfortable are you in deep water?*"), stars("How strong is your freestyle?*"), stars("How strong is your backstroke?*"), stars("How relaxed is your breathing?*")],
    ["Goal and distance", one("Farthest you can swim without stopping*", ["Under 25 yards", "25 to 100 yards", "100 to 400 yards", "Over 400 yards"]), one("Swimming goal*", ["Learn the basics", "Fitness", "A race or triathlon", "Recovery from injury"])],
    ["Contact details", me()],
  ], "Find my level", ["Your assessment has been received", "A coach will suggest a class within two business days."]),
  fit("Family membership builder", "Let families build a gym membership with adults, children and childcare.", "Add each person and extra to see your monthly total.", "membership order", "sales", [
    ["Your membership", order("Members and extras*", { "First adult": 55, "Additional adult": 40, "Teenager": 25, "Child under 12": 15, "Childcare during workouts": 30, "Group classes": 20, "Pool access": 15 }, "Monthly total")],
    ["Start and interests", date("Start date*~"), one("Contract*~", ["Month to month", "12 months, one month free"]), many("Interests in the family", ["Swimming", "Weights", "Kids' classes", "Basketball", "Yoga"]), text("Names and ages of the children")],
    ["Contact details", me()],
  ], "Request membership", ["Your membership has been requested", "We will email the agreement and a payment link within one business day."], { subs: "gyms" }),
  fit("Gym equipment fault", "Let members report a broken machine in seconds, with a photo.", "Thank you for helping us keep the gym safe.", "maintenance report", "operations", [
    ["The machine", one("Type of machine*", ["Treadmill", "Bike or rower", "Weight machine", "Free weights", "Cable machine", "Other"]), one("What is wrong?*", ["Will not start", "Strange noise", "Loose or broken part", "Screen problem", "Torn padding"]), one("Is it still in use?*", ["Yes", "No, it is switched off", "Not sure"]), one("Was anyone hurt?*", ["No", "Yes"])],
    ["Location", text("Machine number or place in the gym*"), photo("Photo of the fault"), text("Your name, if you would like a reply")],
  ], "Report the machine", ["Your report has been received", "Our team will check the machine today."], { subs: "gyms", kind: "tap" }),
  fit("Corporate wellness class inquiry", "Plan classes at work by team size, space, budget and days.", "Tell us about your team and we will suggest a program.", "quote lead-generation", "sales hr", [
    ["Your team", slider("Number of employees*", 10, 1000, { step: 10 }), slider("Expected people in each class*", 5, 60), slider("Monthly budget*", 200, 10000, { step: 100, format: "money" }), many("Classes of interest*", ["Yoga", "Stretching", "Strength", "Meditation", "Running club"])],
    ["Place and time", one("Space available*", ["Meeting room", "Open floor", "Outdoor area", "Online only"]), many("Days that work best*", ["Mon", "Tue", "Wed", "Thu", "Fri"]), one("Time of day*", ["Before work", "Lunch break", "After work"])],
    ["Contact details", office()],
  ], "Request a program", ["Your inquiry has been received", "We will send a program and price within two business days."], { subs: "studios" }),
  fit("Nutrition and training check-in", "Review a client's week: energy, sleep, sessions and meals.", "Two minutes each Sunday keeps your plan on track.", "tracking questionnaire", "teachers success", [
    ["Your week", stars("How was your energy?*"), stars("How well did you sleep?*"), stars("How closely did you follow the meal plan?*"), stars("How strong did you feel in training?*")],
    ["Progress", num("Weight this week~"), num("Training sessions completed*~"), long("What went well, and what was difficult?"), files("Progress photos"), one("Changes for next week", ["Keep the same plan", "Easier", "Harder", "Please call me"])],
    ["Your details", me()],
  ], "Send my check-in", ["Your check-in has been received", "Your coach will reply by Monday evening."], { subs: "personal-training" }),
  fit("Senior strength class sign-up", "Enroll older adults in a strength class with balance and doctor's approval.", "The class is gentle, and chairs are always available.", "class enrollment", "teachers care", [
    ["Your health", one("How is your balance?*", ["Steady", "Sometimes unsteady", "I use a cane or walker"]), one("Has your doctor approved exercise?*", ["Yes", "Not yet"]), text("Medicines that cause dizziness or tiredness"), many("Conditions to plan for*", ["Arthritis", "Osteoporosis", "Heart condition", "Joint replacement", "None of these"]), one("Have you fallen in the past year?*", ["No", "Once", "More than once"])],
    ["Your class", one("Class you would like*", ["Monday 10 am", "Wednesday 10 am", "Friday 2 pm"]), text("Help you need with transport")],
    ["Contact details", fullName(), phone("Phone*"), text("Emergency contact name*~"), phone2("Emergency contact phone*~")],
  ], "Join the class", ["Your place has been requested", "We will call before the first class to answer your questions."], { phi, subs: "gyms", kind: "classic" }),
  fit("Freeze my membership", "Pause a gym membership with dates, reason and a restart reminder.", "You may pause for up to three months in a year.", "request", "support success", [
    ["Your pause", one("Length of the pause*", ["1 month", "2 months", "3 months"]), one("Reason for the pause*", ["Injury or illness", "Travel", "Cost", "Busy period", "Something else"]), one("Would you like a reminder before it restarts?*", ["Yes, by email", "Yes, by text message", "No"]), one("Could something else help you stay?", ["A cheaper plan", "Online classes", "A session with a trainer", "No, thank you"])],
    ["Membership details", date("Start of the pause*~"), text("Membership number~"), files("Medical note, if the reason is health"), me()],
  ], "Pause my membership", ["Your pause has been requested", "We will confirm the dates by email within one business day."], { subs: "gyms", kind: "tap" }),
];
