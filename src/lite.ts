// The lite path (phones and touch devices; detected in index.html before first paint): no WebGL or canvas, no pinned or
// scrubbed sequences, no smooth-scroll library, everything in its final state. Desktop never has the class.
export const lite = typeof document !== "undefined" && document.documentElement.classList.contains("lite");
