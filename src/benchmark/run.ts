import fs from "fs";
import { Checkr } from "@lib/core/main.js";
import { runWithResourceUsage } from "@benchmark/utils.js";

const schemaUrl = new URL("./fixtures/books.xsd", import.meta.url);
const xmlUrl = new URL("./fixtures/books.xml", import.meta.url);

const schemaContent = fs.readFileSync(schemaUrl, "utf-8");
const testXml = fs.readFileSync(xmlUrl, "utf-8");

const validateBooks = async () => {
  const validator = new Checkr();
  await validator.validate(testXml, schemaContent);
};

runWithResourceUsage("Validate Books XML", validateBooks).catch(console.error);
