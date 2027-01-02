// Messages and yes-or-no questions in the site's own style. Some in-app browsers block alert() and confirm().
let show = () => {}

export const onPopup = (handler) => { show = handler }

/** Show a message. Resolves when it is closed. */
export const tell = (text) => new Promise((resolve) => show({ text, resolve }))

/** Ask before doing something. Resolves to true or false. Name the button after what it does. */
export const ask = (text, yes) => new Promise((resolve) => show({ text, yes, resolve }))
