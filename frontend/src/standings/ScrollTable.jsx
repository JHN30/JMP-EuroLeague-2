import { useEffect, useLayoutEffect, useRef, useState } from "react";

const headCells = (root) => Array.from(root.querySelector("thead tr").cells);

// Table cells are unreliable native snap targets. Keep the first number clear of the pinned team.
const settling = new WeakMap();
function alignColumns(scroller) {
  clearTimeout(settling.get(scroller));
  if (!scroller.scrollLeft || !matchMedia("(max-width:700px)").matches) return;
  settling.set(
    scroller,
    setTimeout(() => {
      if (!scroller.isConnected) return;
      const width = scroller.querySelector("thead :is(.n0,.stat-cell)")?.getBoundingClientRect().width;
      if (!width) return;
      const target = Math.round(scroller.scrollLeft / width) * width;
      if (Math.abs(scroller.scrollLeft - target) > 1) scroller.scrollLeft = target;
    }, 140),
  );
}

// Browsers centre a focused heading, which can leave it under the pinned team or cut off once the columns settle.
function revealHeading({ target, currentTarget: scroller }) {
  const cell = target.closest("thead th");
  if (!cell || !target.matches(":focus-visible")) return;
  const box = cell.getBoundingClientRect();
  const view = scroller.getBoundingClientRect();
  const pinned = Math.max(view.left, scroller.querySelector("thead .identity").getBoundingClientRect().right);
  if (box.left < pinned) scroller.scrollLeft -= pinned - box.left;
  else if (box.right > view.right) scroller.scrollLeft += box.right - view.right;
}

// Gives the floating heading the real one's column widths and sideways position. Its negative margin keeps it out of the layout.
function matchHead(scroller, strip) {
  const copy = strip.firstElementChild;
  strip.style.marginBottom = copy ? -copy.offsetHeight + "px" : "";
  if (!copy) return;
  const table = copy.querySelector("table");
  table.style.tableLayout = "fixed";
  table.style.width = scroller.querySelector("table").getBoundingClientRect().width + "px";
  const cells = headCells(copy);
  headCells(scroller).forEach((cell, i) => (cells[i].style.width = cell.getBoundingClientRect().width + "px"));
  copy.scrollLeft = scroller.scrollLeft;
}

// A table that swipes sideways on narrow screens. A sideways scroller traps its own sticky heading, so while the real heading is
// behind the app bar a copy of it stays under the bar. The copy is hidden from assistive technology and passes taps to the real one.
export default function ScrollTable({ className, tableClass, items, columnSet, describedBy, head, children }) {
  const scroller = useRef(null);
  const strip = useRef(null);
  const [stuck, setStuck] = useState(false);
  const style = { "--items": items };

  useLayoutEffect(() => {
    scroller.current.scrollLeft = 0;
  }, [columnSet]);
  useLayoutEffect(() => matchHead(scroller.current, strip.current));

  useEffect(() => {
    // Held here because the observer can still report after React has cleared the refs.
    const area = scroller.current;
    const bar = strip.current;
    const update = () => {
      const top = parseFloat(getComputedStyle(bar).top);
      const box = area.getBoundingClientRect();
      setStuck(getComputedStyle(area).overflowX !== "visible" && box.top < top && box.bottom > top);
    };
    const sizes = new ResizeObserver(() => {
      update();
      matchHead(area, bar);
    });
    sizes.observe(area.querySelector("table"));
    window.addEventListener("scroll", update, { passive: true });
    return () => {
      sizes.disconnect();
      window.removeEventListener("scroll", update);
    };
  }, []);

  function pressHeading(event) {
    // The pinned cells come first, so a tap on them never reaches the column scrolled beneath.
    const index = headCells(event.currentTarget).findIndex((cell) => {
      const box = cell.getBoundingClientRect();
      return event.clientX >= box.left && event.clientX < box.right;
    });
    headCells(scroller.current)[index]?.querySelector("button")?.click();
  }

  return (
    <div className="scroll-table">
      <div ref={strip} className="stuck-head" aria-hidden="true" onClick={pressHeading}>
        {stuck && (
          <div inert className={className} style={style}>
            <table className={tableClass}>
              <thead>{head}</thead>
            </table>
          </div>
        )}
      </div>
      <div
        ref={scroller}
        className={className}
        style={style}
        onFocus={revealHeading}
        onScroll={() => {
          alignColumns(scroller.current);
          matchHead(scroller.current, strip.current);
        }}
      >
        <table className={tableClass} aria-describedby={describedBy}>
          <thead>{head}</thead>
          <tbody>{children}</tbody>
        </table>
      </div>
    </div>
  );
}
