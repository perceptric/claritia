// Made-up brands the gallery shows its emails in, on the website and until a workspace has a brand of its own. In the
// app a template always shows in the workspace's brand. Runs in the browser and on the server.

import type { Industry } from "../../../forms/gallery/types.ts";
import type { Tokens } from "../../../forms/brand.ts";
import { fontStack, fontUrl } from "../../fonts.ts";
import type { EmailTemplate, SampleBrandKey, UseCaseId } from "./types.ts";

export type SampleBrand = { name: string; address: string; tokens: Partial<Tokens> };

type Colors = { text: string; muted: string; bg?: string; border: string; accent: string; button?: string; on?: string };
const brand = (name: string, address: string, head: string, body: string, radius: number, c: Colors): SampleBrand => ({
  name,
  address,
  tokens: { font: fontStack(body), headingFont: fontStack(head), fontUrl: fontUrl([body, head]), text: c.text, muted: c.muted, background: c.bg ?? "#ffffff", inputBg: c.bg ?? "#ffffff", border: c.border, accent: c.accent, buttonBg: c.button ?? c.accent, buttonText: c.on ?? "#ffffff", buttonRadius: radius, radius: Math.min(radius, 16), buttonWeight: 600 },
});

const NAMED: Record<SampleBrandKey, SampleBrand> = {
  pottery: brand("Marsh Lane Pottery", "12 Marsh Lane, Portland, ME 04101", "Bricolage Grotesque", "Karla", 4, { text: "#17263a", muted: "#53647a", border: "#d3dde8", accent: "#1f5a96" }),
  coffee: brand("Longhand Coffee", "300 Canal Street, Richmond, VA 23219", "Outfit", "Figtree", 999, { text: "#451022", muted: "#7c4353", bg: "#ffe4e9", border: "#efbcc7", accent: "#8c1d40", button: "#5b1229", on: "#ffe4e9" }),
  paper: brand("Fern and Fold", "48 Orchard Row, Asheville, NC 28801", "Fraunces", "Nunito", 24, { text: "#2b1a3d", muted: "#66567a", border: "#e0d6ea", accent: "#7a3aa8" }),
  cycles: brand("Northgate Cycles", "9 Station Road, Boise, ID 83702", "Archivo", "Archivo", 2, { text: "#1b1d22", muted: "#5a5f69", border: "#dcdee3", accent: "#6d5600", button: "#ffd21f", on: "#1b1d22" }),
  garden: brand("Juniper Garden Supply", "77 Mill Street, Eugene, OR 97401", "Urbanist", "Mulish", 10, { text: "#1d2b1a", muted: "#566351", bg: "#f6faee", border: "#d3dec2", accent: "#3d6b1f", button: "#2f5518" }),
  reader: brand("The Slow Friday", "PO Box 214, Duluth, MN 55802", "Merriweather", "Source Sans 3", 6, { text: "#1c2420", muted: "#5b665f", border: "#dbe2dd", accent: "#0f6b4f" }),
  school: brand("Maple Street School", "18 Maple Street, Burlington, VT 05401", "Poppins", "Nunito", 10, { text: "#17324d", muted: "#52677b", border: "#d3e0eb", accent: "#1a63a8" }),
  app: brand("Stockpot", "1100 Market Street, San Francisco, CA 94102", "Sora", "Inter", 8, { text: "#1a1833", muted: "#5d5b78", border: "#dddcea", accent: "#4b3fc4" }),
};

/** Emails for any business show in a different brand per use case, so the general ones don't look alike either. */
const GENERAL: Record<UseCaseId, SampleBrandKey> = { newsletters: "pottery", welcome: "paper", "follow-up": "garden", launches: "cycles", offers: "coffee", orders: "pottery", bookings: "paper", events: "garden", thanks: "coffee", "win-back": "cycles" };

const BY_INDUSTRY: Partial<Record<Industry, SampleBrand>> = {
  saas: brand("Rotaboard", "500 Pine Street, Suite 4, Austin, TX 78701", "Manrope", "Manrope", 10, { text: "#0d2b30", muted: "#4d686d", border: "#cfe0e2", accent: "#00707a" }),
  ecommerce: brand("Oak and Linen", "21 Harbor Street, Savannah, GA 31401", "DM Sans", "DM Sans", 0, { text: "#26281c", muted: "#626551", border: "#dddfd0", accent: "#59651f", button: "#434d14" }),
  agency: brand("Brightside Studio", "640 Union Street, Seattle, WA 98101", "Space Grotesk", "Space Grotesk", 6, { text: "#24103a", muted: "#665676", border: "#e4daee", accent: "#c2255c" }),
  consulting: brand("Halden Partners", "88 Wacker Drive, Chicago, IL 60601", "Source Serif 4", "Source Sans 3", 3, { text: "#14213d", muted: "#55617a", border: "#d6dce8", accent: "#28499a", button: "#1c2f5c" }),
  healthcare: brand("Riverbend Family Clinic", "410 River Road, Madison, WI 53703", "Lexend", "Lexend", 14, { text: "#12303c", muted: "#4f6873", border: "#cfe1e8", accent: "#0b6585" }),
  real_estate: brand("Alder Row Homes", "210 SE Alder Street, Portland, OR 97214", "Lora", "Public Sans", 6, { text: "#16271f", muted: "#586860", border: "#d5dfd9", accent: "#24614a", button: "#1d4c3a" }),
  education: brand("Larkfield College", "1 Larkfield Avenue, Burlington, VT 05401", "Crimson Pro", "Work Sans", 8, { text: "#2c1236", muted: "#6a5474", border: "#e3d6e8", accent: "#7b2d8e", button: "#5c1f6c" }),
  legal: brand("Moreno Hale Law", "15 Court Square, Charleston, SC 29401", "Libre Baskerville", "IBM Plex Sans", 2, { text: "#26201d", muted: "#665c56", border: "#ded8d3", accent: "#7c4a2d", button: "#3b2f2a" }),
  fitness: brand("Foundry Gym", "33 Foundry Lane, Denver, CO 80205", "Barlow", "Barlow", 4, { text: "#1c1512", muted: "#66594f", border: "#e6dcd4", accent: "#b83a0b", button: "#d2420c" }),
  nonprofit: brand("Harbor Food Share", "5 Pier Avenue, Baltimore, MD 21230", "Rubik", "Rubik", 12, { text: "#132a4a", muted: "#536580", border: "#d4deec", accent: "#1d56a8", button: "#ffb52e", on: "#132a4a" }),
  food: brand("Bar Lucca", "77 Orchard Street, Providence, RI 02903", "DM Serif Display", "Work Sans", 0, { text: "#3b1210", muted: "#7a4a3a", bg: "#ffeeb8", border: "#e3c36f", accent: "#a82218", on: "#fff4d1" }),
  construction: brand("Tilden and Sons", "1200 Mason Road, Columbus, OH 43215", "Barlow", "Public Sans", 5, { text: "#1b2733", muted: "#566371", border: "#d8dfe6", accent: "#b04a00", button: "#1f3a56" }),
};

export const sampleBrand = (t: Pick<EmailTemplate, "industry" | "useCase" | "brand">): SampleBrand => (t.brand && NAMED[t.brand]) ?? BY_INDUSTRY[t.industry] ?? NAMED[GENERAL[t.useCase]];
