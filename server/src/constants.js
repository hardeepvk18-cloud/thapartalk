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

export const SPACES = [
  { slug: 'hostel-life', name: 'Hostel Life', icon: '🏠', description: 'Rooms, roommates, mess food, hostel drama.' },
  { slug: 'academics', name: 'Academics', icon: '📚', description: 'Classes, exams, attendance, profs, assignments.' },
  { slug: 'placements', name: 'Placements', icon: '💼', description: 'Interview experiences, OA prep, offers, internships.' },
  { slug: 'confessions', name: 'Confessions', icon: '🤫', description: 'Rants and confessions. Ghost mode is on by default here.', ghostDefault: true },
  { slug: 'night-canteen', name: 'Night Canteen', icon: '🌙', description: 'Late-night food, what is open, what is worth it.' },
  { slug: 'buy-sell', name: 'Buy / Sell', icon: '🛒', description: 'Cycles, coolers, mattresses, books. Put the price in the title.', allowContact: true },
  { slug: 'courses', name: 'Course Reviews', icon: '⭐', description: 'Honest reviews of courses and electives. Course code in the title.' },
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
