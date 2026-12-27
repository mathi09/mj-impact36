/** Every person, organisation, place name for a venue and phone number in this file is invented. */
import type { Person } from "../lib/local";

export const DEFAULT_PASSWORD = "Demo-Kedah-360";

export const ACCOUNTS = {
  platform: { email: "platform@impact360.example", fullName: "Hafiz Zulkifli" },
  admin: { email: "rohana@seripadi.example", fullName: "Rohana Idris" },
  manager: { email: "farah@seripadi.example", fullName: "Farah Nordin" },
  coachA: { email: "meiling@seripadi.example", fullName: "Tan Mei Ling" },
  coachB: { email: "kavitha@seripadi.example", fullName: "Kavitha Raman", language: "ms" },
  funder: { email: "daniel@tabungcontoh.example", fullName: "Daniel Lim" },
  otherAdmin: { email: "azman@bayu.example", fullName: "Azman Yusof" },
  otherManager: { email: "hajar@bayu.example", fullName: "Siti Hajar Kamal" },
  otherCoach: { email: "jason@bayu.example", fullName: "Jason Wong" },
} satisfies Record<string, Person>;

export interface DemoPerson {
  name: string;
  district: string;
  age: string;
  sector: string;
  stage: string;
  pre: number | null;
  post: number | null;
  /** Knowledge score 30 days after training, where one was taken. */
  later?: number | "declined";
  language?: "en" | "ms";
  research?: "declined";
  contact?: "declined";
}

const p = (
  name: string,
  district: string,
  age: string,
  sector: string,
  stage: string,
  pre: number | null,
  post: number | null,
  more: Partial<DemoPerson> = {},
): DemoPerson => ({ name, district, age, sector, stage, pre, post, language: "ms", ...more });

/** Ten matched pairs, one person with only a first score and one with only a second score. */
export const COHORT_A: DemoPerson[] = [
  p("Nor Aini Saad", "Kota Setar", "35-44", "food_beverage", "start_up", 3, 9, { later: 8 }),
  p("Faridah Hamzah", "Kota Setar", "45-54", "food_beverage", "growing", 4, 8, { later: 7 }),
  p("Tan Siew Hoon", "Kuala Muda", "45-54", "retail", "established", 4, 8, { later: 8, language: "en" }),
  p("Rokiah Kadir", "Kubang Pasu", "55-64", "handicraft", "start_up", 4, 9),
  p("Kamala Suppiah", "Kota Setar", "35-44", "beauty_wellness", "growing", 5, 9, { later: 9, language: "en" }),
  p("Zaiton Idris", "Kubang Pasu", "25-34", "fashion_textiles", "start_up", 5, 10, { later: 9 }),
  p("Halimah Osman", "Kota Setar", "35-44", "food_beverage", "growing", 5, 10, { later: 9 }),
  p("Lim Bee Lian", "Kuala Muda", "25-34", "retail", "idea", 5, 10, { later: "declined", language: "en", research: "declined" }),
  p("Salmah Yaakob", "Kota Setar", "45-54", "agriculture", "idea", 5, 10, { later: 8 }),
  p("Nurul Huda Zainal", "Kuala Muda", "18-24", "beauty_wellness", "start_up", 6, 9, { later: 8 }),
  p("Normala Bakri", "Kota Setar", "35-44", "services", "start_up", 5, null),
  p("Che Som Daud", "Kubang Pasu", "55-64", "handicraft", "established", null, 8, { contact: "declined" }),
];

/** Ten matched pairs, one person with only a first score and one with neither. */
export const COHORT_B: DemoPerson[] = [
  p("Aishah Rahim", "Kuala Muda", "25-34", "food_beverage", "start_up", 3, 9),
  p("Maimunah Salleh", "Baling", "45-54", "agriculture", "growing", 4, 8),
  p("Goh Mei Fong", "Kuala Muda", "35-44", "retail", "growing", 4, 8, { language: "en" }),
  p("Letchumi Perumal", "Kota Setar", "35-44", "fashion_textiles", "start_up", 5, 9, { language: "en", research: "declined" }),
  p("Noraini Jusoh", "Kubang Pasu", "35-44", "food_beverage", "growing", 5, 9),
  p("Suriani Talib", "Kota Setar", "25-34", "beauty_wellness", "idea", 5, 10),
  p("Hasnah Mat Isa", "Baling", "55-64", "handicraft", "established", 5, 10),
  p("Ong Li Ping", "Kuala Muda", "25-34", "services", "start_up", 5, 10, { language: "en" }),
  p("Rohani Embong", "Kota Setar", "45-54", "food_beverage", "growing", 5, 10),
  p("Fatimah Zahari", "Kubang Pasu", "18-24", "fashion_textiles", "idea", 6, 9),
  p("Sarala Nair", "Kuala Muda", "35-44", "beauty_wellness", "start_up", 4, null, { language: "en", research: "declined" }),
  p("Azlina Hashim", "Kuala Muda", "25-34", "retail", "idea", null, null, { contact: "declined" }),
];

/** Position in COHORT_A, then the month before training and the latest complete month, in ringgit. */
type Amount = number | "declined" | "missing" | null;
export const SALES_A: [Amount, Amount][] = [
  [1200, 1450],
  [850, 900],
  [2300, 2250],
  [640, null],
  [1500, 1820],
  [980, 980],
  [3100, 3600],
  [450, "declined"],
  [0, 300],
  ["declined", null],
  [1750, null],
  ["missing", null],
];
/** Two businesses made a loss before training. Sales alone would not show that. */
export const PROFIT_A: [Amount, Amount][] = [
  [320, 410],
  [-150, 60],
  [610, 540],
  [140, null],
  [-80, 120],
  [210, 210],
  [900, 1040],
  [90, "declined"],
  [0, "missing"],
  ["declined", null],
  [380, null],
  ["missing", null],
];
export const PRACTICES_A: [number, number | null][] = [
  [1, 4],
  [2, 3],
  [3, 5],
  [0, null],
  [2, 5],
  [1, 4],
  [4, 6],
  [2, 3],
  [0, 2],
  [3, null],
  [1, null],
  [2, null],
];
export const CONFIDENCE_A: [number, number | null][] = [
  [4, 7],
  [3, 5],
  [6, 7],
  [2, null],
  [5, 8],
  [4, 7],
  [6, 8],
  [5, 5],
  [3, 6],
  [5, null],
  [4, null],
  [5, null],
];
export const CHALLENGES_A: [string[], string[] | null][] = [
  [["customers", "digital_skills"], ["customers"]],
  [["digital_skills"], ["time"]],
  [["pricing"], ["pricing", "logistics"]],
  [["internet", "digital_skills"], null],
  [["capital", "digital_skills"], ["capital"]],
  [["digital_skills", "time"], ["time"]],
  [["logistics"], ["logistics"]],
  [["customers"], ["customers"]],
  [["digital_skills", "customers"], ["none"]],
  [["time"], null],
  [["customers", "digital_skills"], null],
  [["logistics"], null],
];
export const SALES_B: Amount[] = [760, 1350, 1980, 540, 1640, 0, 2700, 890, 1420, 300, "declined", "missing"];
export const PROFIT_B: Amount[] = [180, 290, 520, -60, 430, 0, 780, 240, 350, 70, "declined", "missing"];

/** A finished course of the year before, so that programmes and years can be compared. Eight matched pairs. */
export const EARLIER: DemoPerson[] = [
  p("Zaleha Ismail", "Kubang Pasu", "45-54", "food_beverage", "growing", 3, 6),
  p("Norliza Harun", "Kubang Pasu", "35-44", "food_beverage", "start_up", 4, 7),
  p("Chong Yoke Peng", "Kota Setar", "45-54", "retail", "established", 4, 6, { language: "en" }),
  p("Puspa Arumugam", "Kubang Pasu", "25-34", "beauty_wellness", "start_up", 5, 8, { language: "en" }),
  p("Siti Zubaidah Latif", "Kota Setar", "35-44", "fashion_textiles", "growing", 5, 7),
  p("Rozita Manaf", "Padang Terap", "55-64", "handicraft", "established", 5, 5),
  p("Khoo Ai Ling", "Kota Setar", "25-34", "services", "start_up", 6, 8, { language: "en" }),
  p("Mazlina Ghani", "Kubang Pasu", "18-24", "retail", "idea", 6, 7),
  p("Jamilah Sulaiman", "Padang Terap", "45-54", "agriculture", "growing", 4, null),
  p("Thilagavathi Raju", "Kota Setar", "35-44", "food_beverage", "idea", null, null, { language: "en" }),
];
/** The first six people: sales and net profit before training, then 30 days after it. */
export const EARLIER_VALUES: { sales: [number, number]; profit: [number, number] }[] = [
  { sales: [900, 1100], profit: [220, 300] },
  { sales: [1250, 1300], profit: [310, 320] },
  { sales: [700, 850], profit: [-40, 60] },
  { sales: [0, 200], profit: [0, 40] },
  { sales: [1600, 1550], profit: [450, 400] },
  { sales: [540, 700], profit: [120, 170] },
];
