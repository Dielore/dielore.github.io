// The hero entrance, in ms from the moment the headline arrives (the preloader's shutters part). One clock drives
// both versions of it: the live chip (World.tsx, from world.introMs) and, while the 3D is still loading, the same move
// on the stills (site.css, html.hero-enter). The live chip cross-fades in over the still wherever the move has got to.
// The chip takes input (drag, the lens) once the lid is mostly off: INTERACTIVE_AT, about 2.3 s in.
export const APPROACH = 1800; // the eased approach toward the viewer
export const LIGHT_UP = 1600; // the lights come up over the approach
export const LIFT_AT = 1500; // the lid starts to lift as the approach settles
export const INTRO_LIFT = 1100;
export const INTRO_FLOAT = 1500; // the lid floats away
export const INTRO_END = LIFT_AT + INTRO_LIFT + INTRO_FLOAT;
export const INTERACTIVE_AT = LIFT_AT + INTRO_LIFT * 0.7;
