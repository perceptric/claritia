// The gallery's photos, by a short name with words for what each shows. Each is saved once per shape it's used in, on the
// website beside Tia's own photos (photos.ts), as <name>-<shape>.jpg. All are free to use under the Unsplash license;
// the website's docs/email-photos.json says where each came from. Runs in the browser and on the server.

import { EMAIL_PHOTO_BASE } from "../photos.ts";

/** Saved at twice the size they show, so they stay sharp on phones. */
export const SHAPES = { wide: [1200, 540], photo: [1200, 800], square: [600, 520], tall: [700, 740] } as const;
export type PhotoShape = keyof typeof SHAPES;

export const GALLERY_PHOTOS = {
  "blue-plates": { alt: "A stack of blue glazed plates on a wooden shelf" },
  "clay-bottles": { alt: "Speckled clay bottles against a dark wall" },
  "coffee-beans": { alt: "Roasted coffee beans" },
  "coffee-pour": { alt: "Hot water poured over coffee in a glass brewer" },
  "coffee-cheers": { alt: "Friends holding their coffees together" },
  "coffee-board": { alt: "Coffee grounds, beans and a latte on wooden boards" },
  "house-dusk": { alt: "A modern two-story home at dusk, lit from inside" },
  "house-screens": { alt: "Wooden screens on an upper floor, lit from inside" },
  "house-living": { alt: "A living room with a grey sofa, a wood wall and an open kitchen" },
  "house-porch": { alt: "A grey shingle house with a wide front porch and a lawn" },
  "house-lodge": { alt: "A timber house lit up at night" },
  "sunny-room": { alt: "A sunny living room with plants and a leather sofa" },
  "bay-room": { alt: "A bright living room with armchairs and big windows" },
  "kitchen-island": { alt: "A white kitchen with a long island and wooden stools" },
  "kitchen-lemons": { alt: "A white kitchen with lemons and flowers on the counter" },
  "kitchen-before": { alt: "A small kitchen with a dark tiled wall" },
  "paint-roller": { alt: "A roller painting a wall blue" },
  "pasta-steak": { alt: "Ribbon pasta in a pan with steak, spinach and tomato" },
  "dinner-table": { alt: "A table set for dinner with wine glasses and a plated dish" },
  "restaurant-room": { alt: "A restaurant dining room with wooden chairs" },
  "shared-plates": { alt: "Plates of grilled steak, salad and grains on a table" },
  "wine-toast": { alt: "Friends raising glasses of red wine" },
  "wine-cheers": { alt: "Hands holding out glasses of wine from above" },
  "group-dinner": { alt: "A long table of friends eating dinner together" },
  "flower-table": { alt: "A long table set with glasses and bright flowers" },
  "cafe-room": { alt: "A bright cafe with a counter and wooden tables" },
  stethoscope: { alt: "A doctor in a white coat holding up a stethoscope" },
  "doctor-phone": { alt: "A doctor in a white coat using a phone" },
  "holding-hands": { alt: "Two people holding hands" },
  "gym-situps": { alt: "A woman doing sit-ups on a mat by a window" },
  "gym-class": { alt: "People in a mat class in a brick studio" },
  "gym-bright": { alt: "A bright gym full of weights and bikes" },
  "yoga-sunset": { alt: "Someone stretching by the sea at sunset" },
  "students-laughing": { alt: "Students laughing together in a library" },
  "apple-books": { alt: "A red apple on a stack of books" },
  "library-aisle": { alt: "A student walking between library shelves" },
  "lecture-room": { alt: "A talk in a full lecture room" },
  "law-library": { alt: "Old law books on tall library shelves" },
  "contract-review": { alt: "Two people going over a document together" },
  handshake: { alt: "Two people shaking hands" },
  "team-laughing": { alt: "Three coworkers laughing around their laptops" },
  "sticky-notes": { alt: "A team planning with sticky notes on a wall" },
  "talking-hands": { alt: "Someone explaining an idea beside a laptop" },
  "food-boxes": { alt: "Volunteers loading boxes of food" },
  "volunteer-shirt": { alt: "A volunteer in a bright shirt at an event" },
  "garden-path": { alt: "A garden path between flowering hedges" },
  "potting-soil": { alt: "A trowel and potting soil on a table" },
  "gift-box": { alt: "Someone holding a gift wrapped in brown paper" },
  "tree-lights": { alt: "A holiday tree with red ribbon and warm lights" },
  ornament: { alt: "A gold ornament on a tree branch" },
  sparklers: { alt: "Two lit sparklers at dusk" },
  "shop-counter": { alt: "A shopkeeper helping a customer pay" },
  "writing-desk": { alt: "Someone writing notes at a desk" },
  "desk-coffee": { alt: "A laptop, a notepad and a coffee on a wooden desk" },
  "calendar-coffee": { alt: "A paper calendar with a cup of coffee on it" },
} as const satisfies Record<string, { alt: string }>;
export type GalleryPhotoName = keyof typeof GALLERY_PHOTOS;

export const galleryPhotoUrl = (name: GalleryPhotoName, shape: PhotoShape) => `${EMAIL_PHOTO_BASE}${name}-${shape}.jpg`;
