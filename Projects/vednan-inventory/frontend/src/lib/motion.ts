/** One easing curve and two speeds for the whole product (see design spec). */
export const ease = [0.22, 1, 0.36, 1] as const;

/** Landing page: sections fade and rise once as they enter the viewport. */
export const landing = { duration: 0.55, stagger: 0.06, rise: 24 };

/** Inside the app: quick and quiet. */
export const app = { duration: 0.2, stagger: 0.04, rise: 8 };
