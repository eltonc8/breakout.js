function getCanvas() {
    const element = document.querySelector('#breakout');
    if (!element)
        throw new Error('Missing game canvas');
    return element;
}
export const canvas = getCanvas();
function getContext() {
    const context = canvas.getContext('2d');
    if (!context)
        throw new Error('Canvas 2D is unavailable');
    return context;
}
export const ctx = getContext();
