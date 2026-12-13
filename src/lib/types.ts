export type RegionId = "jateng" | "grobogan" | "grobogan_nov";

export const REGION_IDS: RegionId[] = ["jateng", "grobogan", "grobogan_nov"];

export interface RegionPreset {
  id: RegionId;
  name: string;
  shortLabel: string;
  description: string;
  formKeywords: string[];
  masterOrder: string[];
  aliases: Record<string, string>;
}
