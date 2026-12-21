// A name and a face for a visitor nobody knows yet (the Visitors page): two random words, like "Electric Potato", and
// the second word's emoji as their picture, picked from the visit's id so the same visit keeps both on every screen and
// every load. Words are kind and silly, never about
// how someone looks, where they're from or who they are. Pure, so the tests cover it.

const FIRST = [
  "Electric",
  "Busy",
  "Noble",
  "Cosmic",
  "Fuzzy",
  "Brave",
  "Sleepy",
  "Jolly",
  "Sneaky",
  "Mighty",
  "Curious",
  "Bouncy",
  "Sparkly",
  "Dapper",
  "Zesty",
  "Wobbly",
  "Turbo",
  "Humble",
  "Breezy",
  "Crispy",
  "Gentle",
  "Lucky",
  "Peppy",
  "Quiet",
  "Royal",
  "Snappy",
  "Spicy",
  "Sunny",
  "Swift",
  "Toasty",
  "Velvet",
  "Witty",
  "Zippy",
  "Cheery",
  "Clever",
  "Cozy",
  "Daring",
  "Fancy",
  "Frosty",
  "Giddy",
  "Groovy",
  "Happy",
  "Jazzy",
  "Lively",
  "Magic",
  "Merry",
  "Nifty",
  "Plucky",
  "Polite",
  "Rapid",
  "Rustic",
  "Silly",
  "Sly",
  "Speedy",
  "Stellar",
  "Tiny",
  "Wise",
  "Bold",
  "Calm",
  "Chill",
  "Dizzy",
  "Eager",
  "Fearless",
  "Golden",
] as const;

/** The second word and its face: each name's picture is the thing it names. */
const SECOND = [
  ["Potato", "🥔"],
  ["Banana", "🍌"],
  ["Bagel", "🥯"],
  ["Pickle", "🥒"],
  ["Waffle", "🧇"],
  ["Noodle", "🍜"],
  ["Cookie", "🍪"],
  ["Taco", "🌮"],
  ["Pretzel", "🥨"],
  ["Dumpling", "🥟"],
  ["Avocado", "🥑"],
  ["Burrito", "🌯"],
  ["Cupcake", "🧁"],
  ["Donut", "🍩"],
  ["Falafel", "🧆"],
  ["Mango", "🥭"],
  ["Pancake", "🥞"],
  ["Pumpkin", "🎃"],
  ["Carrot", "🥕"],
  ["Broccoli", "🥦"],
  ["Seal", "🦭"],
  ["Penguin", "🐧"],
  ["Otter", "🦦"],
  ["Llama", "🦙"],
  ["Panda", "🐼"],
  ["Koala", "🐨"],
  ["Badger", "🦡"],
  ["Hedgehog", "🦔"],
  ["Raccoon", "🦝"],
  ["Squid", "🦑"],
  ["Parrot", "🦜"],
  ["Bison", "🦬"],
  ["Flamingo", "🦩"],
  ["Gecko", "🦎"],
  ["Lobster", "🦞"],
  ["Swan", "🦢"],
  ["Sloth", "🦥"],
  ["Teapot", "🫖"],
  ["Rocket", "🚀"],
  ["Comet", "☄️"],
  ["Cactus", "🌵"],
  ["Acorn", "🌰"],
  ["Croissant", "🥐"],
  ["Dino", "🦕"],
  ["Duck", "🦆"],
  ["Popcorn", "🍿"],
  ["Sock", "🧦"],
  ["Teacup", "🍵"],
  ["Pizza", "🍕"],
  ["Cheese", "🧀"],
  ["Pineapple", "🍍"],
  ["Coconut", "🥥"],
  ["Kiwi", "🥝"],
  ["Cherry", "🍒"],
  ["Lemon", "🍋"],
  ["Melon", "🍉"],
  ["Mushroom", "🍄"],
  ["Octopus", "🐙"],
  ["Turtle", "🐢"],
  ["Frog", "🐸"],
  ["Snail", "🐌"],
  ["Owl", "🦉"],
  ["Fox", "🦊"],
  ["Hamster", "🐹"],
] as const;

/** FNV-1a, so the same id always gives the same words. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** "Electric Potato" for a visit's id: the same id gives the same name. */
export function funnyName(id: string): string {
  const h = hash(id);
  // The two words come from different bits, so names don't move together.
  const a = FIRST[h % FIRST.length]!;
  const b = SECOND[Math.floor(h / FIRST.length) % SECOND.length]![0];
  return `${a} ${b}`;
}

/** The picture for a visit's name: the second word's emoji (a Spicy Sock is a sock). */
export function funnyFace(id: string): string {
  return SECOND[Math.floor(hash(id) / FIRST.length) % SECOND.length]![1];
}

/** How many names there are: 64 × 64. */
export const NAME_COUNT = FIRST.length * SECOND.length;
