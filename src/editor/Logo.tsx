import a from "../assets/icons/a.svg?url";
import alma from "../assets/icons/alma.svg?url";
import de from "../assets/icons/de.svg?url";

/** The drawn letters of the public home page, on one line. */
export function Logo() {
  return (
    <span
      role="img"
      aria-label="a de alma"
      className="flex shrink-0 gap-3 *:h-3.5 *:w-auto sm:gap-4 sm:*:h-5"
    >
      {[a, de, alma].map((src) => (
        <img key={src} src={src} alt="" />
      ))}
    </span>
  );
}
