// Edit these lists freely — they're seeded into the DB on startup (existing rows are updated, not duplicated).

export const RULES = [
  { n: 1, title: 'No doxxing', text: 'No names, phone numbers, roll numbers, photos, social handles or other identifying details of students or staff without their consent.' },
  { n: 2, title: 'No harassment', text: 'No threats, targeted bullying or brigading against a person.' },
  { n: 3, title: 'No hate', text: 'No attacks on anyone for religion, caste, gender, region, sexuality or disability.' },
  { n: 4, title: 'No sexual content about real people', text: 'Nothing sexual involving real, identifiable people. No non-consensual images, ever.' },
  { n: 5, title: 'No spam or scams', text: 'No floods, fake listings, referral spam or phishing links.' },
  { n: 6, title: 'Buy/Sell honestly', text: 'Real items, real prices. Nothing illegal or banned on campus.' },
  { n: 7, title: 'Criticism is allowed', text: 'Criticising courses, policies, the administration or the platform itself is never a reason for removal.' },
];

// Spaces work like Reddit post flairs: every post has exactly one, shown as a coloured tag,
// and clicking it filters the feed. `hue` sets the tag colour.
export const SPACES = [
  { slug: 'query', name: 'Query', icon: '❓', hue: 210, description: 'Ask anything about campus, classes, hostels or admin work.' },
  { slug: 'discussion', name: 'Discussion', icon: '💬', hue: 260, description: 'Opinions, debates and campus news.' },
  { slug: 'academics', name: 'Academics', icon: '📚', hue: 230, description: 'Classes, exams, attendance, profs, assignments.' },
  { slug: 'placements', name: 'Placements', icon: '💼', hue: 160, description: 'Interview experiences, OA prep, offers, internships.' },
  { slug: 'hostel-life', name: 'Hostel Life', icon: '🏠', hue: 25, description: 'Rooms, roommates, mess food, hostel drama.' },
  { slug: 'confessions', name: 'Rant / Confession', icon: '🤫', hue: 290, description: 'Rants and confessions. Anonymous mode is on by default here.', ghostDefault: true },
  { slug: 'memes', name: 'Meme', icon: '😂', hue: 45, description: 'Campus memes. Keep them about situations, not specific people.' },
  { slug: 'events', name: 'Events', icon: '🎉', hue: 330, description: 'Fests, club events, workshops, sports.' },
];

// Placeholder list — replace with the real canteen names before launch.
export const CANTEENS = [
  { slug: 'hostel-a', name: 'Hostel A canteen', area: 'Hostel A' },
  { slug: 'hostel-b', name: 'Hostel B canteen', area: 'Hostel B' },
  { slug: 'hostel-c', name: 'Hostel C canteen', area: 'Hostel C' },
  { slug: 'hostel-j', name: 'Hostel J canteen', area: 'Hostel J' },
  { slug: 'hostel-k', name: 'Hostel K canteen', area: 'Hostel K' },
  { slug: 'hostel-m', name: 'Hostel M canteen', area: 'Hostel M' },
  { slug: 'main-market', name: 'Main market stalls', area: 'Campus market' },
];

export const HOSTELS = [
  'Hostel A', 'Hostel B', 'Hostel C', 'Hostel D', 'Hostel E', 'Hostel F', 'Hostel G', 'Hostel H',
  'Hostel I', 'Hostel J', 'Hostel K', 'Hostel L', 'Hostel M', 'Day scholar', 'Other',
];

export const YEARS = ['1st year', '2nd year', '3rd year', '4th year', 'PG', 'PhD'];

export const FLAG_REASONS = ['doxxing', 'harassment', 'hate', 'sexual', 'spam', 'other'];

export const KARMA_TIERS = [
  { min: 1000, name: 'Legend' },
  { min: 250, name: 'Senior' },
  { min: 50, name: 'Regular' },
  { min: 0, name: 'Fresher' },
];

// Starter wiki page. Mods edit and add pages from the app.
export const WIKI_SEED = [
  {
    slug: 'welcome',
    title: 'Welcome — start here',
    body: `# What this is
A student-run space for Thapar. Only people with an @thapar.edu email can join, and nobody here sees that email.

# How posting works
- Pick a flair for every post so people can filter by topic.
- Turn on anonymous mode when you'd rather not use your handle.
- Upvote what's useful, downvote what isn't. Your karma comes from other people's votes.

# Moderation
- Moderators are students. Every removal names the rule it broke and shows up in the public mod log.
- Five reports from different students hide a post until a mod reviews it.

# Adding to this wiki
Mods can edit this page and add new ones — freshers' guide, hostel FAQ, elective tips.`,
  },
];

// Question of the Day bank — one per day, cycling. Mods can override any day from the app.
// Keep them about shared campus life, never about specific people.
export const QOTD_BANK = [
  { question: 'Mid-sem prep status?', options: ['Done, revising', 'Halfway', 'Just started', 'What mid-sems?'] },
  { question: 'Best late-night food on campus?', options: ['Maggi', 'Paratha', 'Momos', 'Cold coffee + sandwich'] },
  { question: 'How many hours did you sleep last night?', options: ['Under 4', '4–6', '6–8', '8+ (legend)'] },
  { question: 'Your attendance this semester is…', options: ['90%+', '75–90%', 'Exactly 75%', "Don't ask"] },
  { question: 'Most underrated spot on campus?', options: ['Library late hours', 'The lawns', 'Hostel terrace', 'Sports complex'] },
  { question: 'Best time to study?', options: ['Early morning', 'Afternoon', 'Late night', 'Night before the exam'] },
  { question: 'How do you get to Patiala city?', options: ['Auto', 'Cab', 'Friend’s scooty', 'Never leave campus'] },
  { question: 'Placement prep: what are you grinding?', options: ['DSA', 'Development projects', 'Core subjects', 'Nothing yet'] },
  { question: 'Mess food this week, rate it:', options: ['Surprisingly good', 'Edible', 'Survived', 'Ordered outside daily'] },
  { question: 'Your go-to study spot?', options: ['Library', 'Room', 'Canteen', 'Wherever the WiFi works'] },
  { question: 'Coding language of choice?', options: ['C++', 'Java', 'Python', 'JavaScript'] },
  { question: 'Fest season: what are you most excited for?', options: ['Concerts', 'Competitions', 'Food stalls', 'Skipping classes'] },
  { question: 'How many tabs do you have open right now?', options: ['Under 5', '5–15', '15–40', 'My laptop is crying'] },
  { question: 'First thing you do after waking up?', options: ['Check phone', 'Run to class', 'Breakfast', 'Go back to sleep'] },
  { question: 'Best way to spend a Sunday on campus?', options: ['Sleep till noon', 'Sports', 'Study', 'Out with friends'] },
  { question: 'Laptop or tablet for notes?', options: ['Laptop', 'Tablet', 'Notebook and pen', 'Photos of the board'] },
  { question: 'Dream first job location?', options: ['Bangalore', 'Gurgaon/Delhi', 'Hyderabad', 'Abroad'] },
  { question: 'Most useful elective you’ve taken?', options: ['Tech-heavy one', 'Management one', 'The easy-grade one', 'Haven’t picked yet'] },
  { question: 'How often do you skip breakfast?', options: ['Never', 'Sometimes', 'Most days', 'What is breakfast'] },
  { question: 'Best season on campus?', options: ['Winter', 'Monsoon', 'Spring', 'Summer (no one says this)'] },
  { question: 'Group project role you always end up with?', options: ['Does everything', 'Makes the PPT', 'Presents', 'Moral support'] },
  { question: 'Cycle, walk or scooty around campus?', options: ['Cycle', 'Walk', 'Scooty', 'Borrow a friend’s'] },
  { question: 'What would improve campus life most?', options: ['Better food', 'Longer library hours', 'More events', 'Faster WiFi'] },
  { question: 'How many cups of chai/coffee a day?', options: ['0', '1–2', '3–4', 'I am caffeine'] },
  { question: 'Exam-season survival strategy?', options: ['Planned schedule', 'Group study', 'Seniors’ notes', 'Pure faith'] },
  { question: 'Internship or projects this summer?', options: ['Internship', 'Own projects', 'Research', 'Rest, finally'] },
  { question: 'Best club activity type?', options: ['Tech', 'Cultural', 'Sports', 'Entrepreneurship'] },
  { question: 'Netflix, YouTube or Instagram?', options: ['Netflix', 'YouTube', 'Instagram', 'Textbooks (lie)'] },
  { question: 'Your alarm count every morning?', options: ['1', '2–3', '4–6', 'Alarms don’t work on me'] },
  { question: 'Favourite thing about Thapar?', options: ['The people', 'The campus', 'The opportunities', 'The canteens'] },
];

// Official page-style accounts the admin can post from. Nobody can log in as them: their emailHash
// is not an HMAC of any email. The handle itself says it's a desk, not a student.
export const DESKS = [
  { slug: 'campus-desk', handle: 'Campus_Desk' },
  { slug: 'placement-desk', handle: 'Placement_Desk' },
  { slug: 'events-desk', handle: 'Events_Desk' },
];

// Petitions seeded live at launch so ThaparVoice isn't empty. Real asks, zero fake signatures —
// students sign them for real. Posted from the Campus_Desk account.
export const LAUNCH_PETITIONS = [
  {
    title: 'Add regular non-veg meals in the hostel mess',
    ask: 'Serve non-veg options in the mess on fixed days each week, so students can meet their protein needs without depending on outside food.',
    body: 'Many of us eat every meal in the mess, and the current menu makes it hard to get enough protein. A dedicated non-veg counter, or two to three non-veg dinners a week, would help students eat better and spend less on ordering out.',
    category: 'mess',
  },
  {
    title: 'Allow food delivery until 1 AM',
    ask: 'Extend the campus delivery cut-off for Zomato, Swiggy and similar apps from 11 PM to 1 AM.',
    body: 'Students often study, work on projects or finish submissions late into the night. With delivery stopped at 11 PM and the mess closed, there is no way to get a proper meal. Allowing deliveries until 1 AM, handled at the gate as usual, would fix this without any extra burden on the hostels.',
    category: 'facilities',
  },
  {
    title: 'Placement Cell: publish the schedule and eligibility criteria',
    ask: 'Publish a weekly-updated list of visiting companies, their eligibility criteria (branch and CGPA cutoff) and the drive schedule on the student portal.',
    body: 'Right now students learn about company visits and criteria too late, or only through rumours. A simple page, updated every week, listing who is visiting, the eligibility and the schedule would let every eligible student prepare and apply on time, and make the whole process fairer and clearer.',
    category: 'administration',
  },
];

// ---------- Thapar Pact ----------
// Five categories with weights that add up to 100; four statements each, answered 1 (strongly
// disagree) to 5 (strongly agree). Order matters: answers are stored by index.
export const PACT_CATEGORIES = [
  { id: 'values', name: 'Values', weight: 30 },
  { id: 'lifestyle', name: 'Lifestyle', weight: 25 },
  { id: 'personality', name: 'Personality', weight: 20 },
  { id: 'relationship', name: 'Relationship style', weight: 15 },
  { id: 'interests', name: 'Interests', weight: 10 },
];

export const PACT_QUESTIONS = [
  // values (weight 30)
  { cat: 'values', text: 'I’m really ambitious about where my career is going.' },
  { cat: 'values', text: 'I want to settle abroad someday.' },
  { cat: 'values', text: 'My family’s opinion matters in my big life decisions.' },
  { cat: 'values', text: 'Loyalty is the biggest green flag for me.' },
  // lifestyle (weight 25)
  { cat: 'lifestyle', text: 'I’m a night owl — I come alive after midnight.' },
  { cat: 'lifestyle', text: 'On a free night, I’d rather go out than stay in.' },
  { cat: 'lifestyle', text: 'Gym and fitness are part of my routine.' },
  { cat: 'lifestyle', text: 'I’m totally fine with partying and drinking.' },
  // personality (weight 20)
  { cat: 'personality', text: 'I’m the extrovert who can talk to anyone.' },
  { cat: 'personality', text: 'I say what I think, no filter.' },
  { cat: 'personality', text: 'I overthink everything.' },
  { cat: 'personality', text: 'I’m the planner in my friend group.' },
  // relationship style (weight 15)
  { cat: 'relationship', text: 'I’m a text-all-day kind of person.' },
  { cat: 'relationship', text: 'I’m looking for something serious, not a situationship.' },
  { cat: 'relationship', text: 'I get jealous easily.' },
  { cat: 'relationship', text: 'I’m big on PDA and being affectionate.' },
  // interests (weight 10)
  { cat: 'interests', text: 'I can binge an entire series in one sitting.' },
  { cat: 'interests', text: 'Gaming is one of my main hobbies.' },
  { cat: 'interests', text: 'I’m into anime or K-dramas.' },
  { cat: 'interests', text: 'I keep up with cricket, football or other sports.' },
];

export const PACT_MATCHES_PER_PERSON = 3;
// Asymmetric caps for skewed gender ratios: the scarcer side (women) holds more matches so more men get one.
export const PACT_MAX_WOMEN = 6;
export const PACT_MAX_MEN = 3;
export const PACT_REVEAL_HOUR_IST = 20; // results go out at 8 pm on the 1st
