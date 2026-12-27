import type { SameKeys } from "../types";
import * as base from "./base";
import * as delivery from "./delivery";
import * as mail from "./mail";
import * as measurement from "./measurement";
import * as people from "./people";
import * as reports from "./reports";
import * as settings from "./settings";

export const en = { ...base.en, ...people.en, ...delivery.en, ...measurement.en, ...reports.en, ...settings.en, ...mail.en };
export const ms: SameKeys<typeof en> = { ...base.ms, ...people.ms, ...delivery.ms, ...measurement.ms, ...reports.ms, ...settings.ms, ...mail.ms };
