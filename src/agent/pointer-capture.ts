// The capture of a repeated press: the browser holds one only for a pointer it knows.

/** The pointer of the agent's events: the mouse's id. */
export const POINTER_ID = 1;

/**
 * The capture of the agent's pointer while it is pressed. The page's calls for it are answered here — the browser knows no such
 * pointer and throws; those for another pointer go to the browser.
 */
export function captures() {
  const proto = Element.prototype;
  const own = {
    set: proto.setPointerCapture,
    release: proto.releasePointerCapture,
    has: proto.hasPointerCapture,
  };
  let holder: Element | null = null;
  const tell = (el: Element, type: string) =>
    el.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        composed: true,
        pointerId: POINTER_ID,
        isPrimary: true,
        pointerType: "mouse",
      }),
    );
  const release = () => {
    const was = holder;
    holder = null;
    if (was?.isConnected) tell(was, "lostpointercapture");
  };
  proto.setPointerCapture = function (this: Element, id: number) {
    if (id !== POINTER_ID) return own.set.call(this, id);
    if (holder === this) return;
    release();
    holder = this;
    tell(this, "gotpointercapture");
  };
  proto.releasePointerCapture = function (this: Element, id: number) {
    if (id !== POINTER_ID) return own.release.call(this, id);
    if (holder === this) release();
  };
  proto.hasPointerCapture = function (this: Element, id: number) {
    return id === POINTER_ID ? holder === this : own.has.call(this, id);
  };
  return {
    element: () => (holder?.isConnected ? holder : null),
    release,
    restore() {
      proto.setPointerCapture = own.set;
      proto.releasePointerCapture = own.release;
      proto.hasPointerCapture = own.has;
    },
  };
}
