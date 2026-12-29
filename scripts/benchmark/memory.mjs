// Prints the peak memory, in bytes, of a process that validates one workload: node memory.mjs <entry point>.
// Reads the document and its schema from stdin as { xml, xsd }, so that making them does not count.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { print } from "../lib/print.mjs";

const { Checkr } = await import(pathToFileURL(process.argv[2]).href);
const { xml, xsd } = JSON.parse(readFileSync(0, "utf8"));
new Checkr().validate(xml, xsd);
print(String(process.resourceUsage().maxRSS * 1024));
