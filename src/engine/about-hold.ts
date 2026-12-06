// About's landing hold (§4.5, U80): Contact follows About after the normal section gap, so at About's landing Contact's
// rule is already past the index line and the zone line. After an About landing (a jump or a deep link) the index keeps
// About active and the Contact zone stays shut, until the page end (Contact) or until the visitor's scroll puts
// Contact's rule back under the zone line. index-sync arms and releases it; strip reads it.

/** The Contact zone is entered once Contact's rule is above this share of H (§7.6.5). */
export const ZONE_ENTER = 0.58;

let held = false;

export const holdAbout = (on: boolean): void => {
  held = on;
};
export const aboutHeld = (): boolean => held;
