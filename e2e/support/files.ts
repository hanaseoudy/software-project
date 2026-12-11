// Images for the upload tests (GEN-08), made in memory: no files are committed.
const PNG_1PX = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

export const smallPng = (name = "e2e.png") => ({ name, mimeType: "image/png", buffer: PNG_1PX });

/** A valid PNG header followed by padding: just over 5 MB. */
export const bigPng = () => ({ name: "e2e-big.png", mimeType: "image/png", buffer: Buffer.concat([PNG_1PX, Buffer.alloc(5 * 1024 * 1024 + 10)]) });

export const gifFile = () => ({ name: "e2e.gif", mimeType: "image/gif", buffer: Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64") });
