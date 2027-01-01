const CHECKR_NAMESPACE = "urn:checkr";

/** Remembers on an xs:schema where its document comes from, for messages. */
export const setLocation = (root: Element, location: string): void =>
  root.setAttributeNS(CHECKR_NAMESPACE, "checkr:location", location);

/** What to add to a message about a node: nothing in the schema that was passed to `validate()`. */
export const placeOf = (node: Element): string => {
  const location = node.ownerDocument.documentElement.getAttributeNS(CHECKR_NAMESPACE, "location");
  return location ? ` in "${location}"` : "";
};

const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

const joinPaths = (base: string, path: string): string => {
  const parts: string[] = [];
  for (const part of [...base.split("/").slice(0, -1), ...path.split("/")]) {
    if (part === ".") continue;
    const isUp = part === ".." && parts.length > 0 && !["", ".."].includes(parts.at(-1)!);
    if (isUp) parts.pop();
    else parts.push(part);
  }
  return parts.join("/");
};

/** A `schemaLocation` as seen from the document that has it. Both can be a URL or a relative path. */
export const resolveLocation = (location: string, base?: string): string => {
  if (base === undefined || SCHEME.test(location)) return location;
  if (!SCHEME.test(base)) return location.startsWith("/") ? location : joinPaths(base, location);
  try {
    return new URL(location, base).href;
  } catch {
    return location; // The base cannot have relative locations, as with urn:
  }
};
