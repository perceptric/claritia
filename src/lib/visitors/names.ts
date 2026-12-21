// A name for a visitor nobody knows yet (the Visitors page): two random words, like "Electric Potato", picked from the
// visit's id so the same visit keeps its name on every screen and every load. Words are kind and silly, never about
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

const SECOND = [
  "Potato",
  "Banana",
  "Bagel",
  "Pickle",
  "Waffle",
  "Noodle",
  "Muffin",
  "Taco",
  "Pretzel",
  "Dumpling",
  "Avocado",
  "Biscuit",
  "Burrito",
  "Cupcake",
  "Donut",
  "Falafel",
  "Mango",
  "Nacho",
  "Pancake",
  "Pumpkin",
  "Radish",
  "Sprout",
  "Turnip",
  "Walrus",
  "Penguin",
  "Otter",
  "Llama",
  "Panda",
  "Koala",
  "Badger",
  "Narwhal",
  "Hedgehog",
  "Platypus",
  "Raccoon",
  "Squid",
  "Toucan",
  "Yak",
  "Moose",
  "Puffin",
  "Gecko",
  "Lobster",
  "Pelican",
  "Wombat",
  "Ferret",
  "Teapot",
  "Kettle",
  "Rocket",
  "Comet",
  "Cactus",
  "Acorn",
  "Meatball",
  "Croissant",
  "Dino",
  "Goose",
  "Jellybean",
  "Marshmallow",
  "Nugget",
  "Pebble",
  "Pigeon",
  "Popcorn",
  "Sock",
  "Teacup",
  "Tortilla",
  "Zucchini",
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
  const b = SECOND[Math.floor(h / FIRST.length) % SECOND.length]!;
  return `${a} ${b}`;
}

/** How many names there are: 64 × 64. */
export const NAME_COUNT = FIRST.length * SECOND.length;
