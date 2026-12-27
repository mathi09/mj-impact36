/** Brings the tables of a server up to date. Part of "./impact360.sh start" and "./impact360.sh update". */
import { migrate } from "./lib/migrations";
import "./lib/plain-errors";

const steps = migrate();
console.log(steps.length ? `Tables brought up to date: ${steps.map((step) => step.name.replaceAll("_", " ")).join(", ")}.` : "The tables are up to date.");
