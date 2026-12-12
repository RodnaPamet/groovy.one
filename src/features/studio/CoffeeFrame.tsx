import { useId } from "react";
import s from "./Studio.module.css";

/** Local, editable title treatment. The illustration always stays the same. */
export function CoffeeFrame({ headline, cta, landscape, dusk }: {
  headline: string;
  cta: string;
  landscape: boolean;
  dusk: boolean;
}) {
  const sky = useId();
  return (
    <div className={s.poster} data-landscape={landscape} data-dusk={dusk}>
      <svg viewBox="0 0 640 640" className={s.art} aria-hidden="true">
        <defs>
          <linearGradient id={sky} x2="0" y2="1">
            <stop stopColor="var(--sky)" />
            <stop offset=".62" stopColor="var(--horizon)" />
          </linearGradient>
        </defs>
        <rect width="640" height="640" fill={`url(#${sky})`} />
        <circle cx="320" cy="271" r="209" fill="var(--sun)" />
        <path d="M0 226L125 174 238 241 443 148 477 161 640 89V640H0Z" fill="var(--ridge)" />
        <path d="M0 251C114 272 241 164 361 226S521 283 640 204V640H0Z" fill="var(--hill)" />
        <path d="M0 324C108 201 170 243 267 300S548 182 640 258V640H0Z" fill="var(--table)" />
        <g transform="translate(0 18)">
          <ellipse cx="314" cy="507" rx="245" ry="37" fill="var(--shadow)" />
          <path d="M95 459C113 540 496 559 548 461Z" fill="#ca7150" />
          <ellipse cx="321" cy="458" rx="227" ry="51" fill="#ffefc2" />
          <ellipse cx="339" cy="464" rx="172" ry="30" fill="#e69b63" />
          <path d="M449 301C570 252 594 409 440 418" fill="none" stroke="#ef9b65" strokeWidth="33"/>
          <path d="M449 295C557 250 593 394 440 412" fill="none" stroke="#ffefc2" strokeWidth="23"/>
          <path d="M157 275Q171 482 304 481T455 275Z" fill="#ffebbb" />
          <path d="M157 275Q171 482 304 481Q359 479 393 436Q283 495 239 307Z" fill="#ec9960" />
          <ellipse cx="306" cy="277" rx="149" ry="48" fill="#fffae4" />
          <ellipse cx="306" cy="279" rx="133" ry="37" fill="#c35a30" />
          <ellipse cx="302" cy="285" rx="121" ry="29" fill="#53271f" />
          <path d="M346 270Q399 283 354 294M235 280L250 276" fill="none" stroke="#f1b274" strokeWidth="6" strokeLinecap="round" />
          <path d="M278 235C318 187 220 189 274 116M329 215C380 152 269 153 353 73" fill="none" stroke="#fff4d1" strokeWidth="15" strokeLinecap="round" />
          <path d="M313 381L337 378L350 350L354 377L380 382L352 388L341 414L338 387Z" fill="var(--hill)" />
        </g>
      </svg>
      <div className={s.type}>
        <div className={s.imprint}>Roast No. 01</div>
        <strong className={s.headline} data-size={headline.length > 15 ? "long" : headline.length > 11 ? "medium" : "short"}>{headline || "Your headline"}</strong>
      </div>
      <span className={s.cta}>{cta || "Your call to action"}</span>
    </div>
  );
}
