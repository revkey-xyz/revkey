/* Browser storage keys. Deliberately neutral, so a rename never orphans what visitors' browsers already hold. */
const PREFIX = "rk1";
export const storageKey = (...parts: string[]) => [PREFIX, ...parts].join(".");
