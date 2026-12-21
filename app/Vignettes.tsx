import { useId } from "react";

type Scene = "romance" | "coast" | "zen";

export default function Vignette({ kind }: { kind: Scene }) {
  // These can be mounted together in the design gallery.
  const id = useId();
  const Illustration = { romance: City, coast: Coast, zen: TeaGarden }[kind];
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className="vignette"
      viewBox="0 0 540 180"
      width="100%"
      height="100%"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <Illustration id={id} />
    </svg>
  );
}

function City({ id }: { id: string }) {
  const ink = "#42202b";
  const red = "#dc1c41";
  const paper = "#fff6e9";
  const bowTie = (
    <g stroke="#6d1428" strokeWidth="1.8">
      <path
        fill={red}
        d="M273 91Q262 76 260 68C255 50 237 52 227 60Q219 65 219 77C218 85 228 87 238 87Q254 88 267 96Z"
      />
      <path
        fill="#9f0c30"
        d="M267 94C250 78 234 69 223 75C215 82 230 87 240 87Q253 87 267 94"
      />
      <path
        fill="#ff6d89"
        stroke="none"
        d="M225 71Q228 58 244 57Q252 57 255 64Q240 57 225 71M259 74L267 87L257 77L253 68Z"
      />
      <path
        d="M245 63Q250 60 254 65M253 75L263 87"
        fill="none"
        strokeWidth="1.3"
      />
    </g>
  );

  return (
    <>
      <defs>
        <linearGradient id={id + "sky"} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#ef93a8" />
          <stop offset="1" stopColor="#f7b6ce" stopOpacity=".15" />
        </linearGradient>
        <linearGradient id={id + "metal"}>
          <stop stopColor="#ad643d" />
          <stop offset=".28" stopColor="#ffd688" />
          <stop offset=".42" stopColor="#fff9d2" />
          <stop offset=".56" stopColor="#ffc67d" />
          <stop offset=".85" stopColor="#ce8253" />
          <stop offset="1" stopColor="#ffedb2" />
        </linearGradient>
        <pattern
          id={id + "lights"}
          width="8"
          height="10"
          patternUnits="userSpaceOnUse"
        >
          <path stroke="#fff6ec" strokeWidth="3" d="M1 2v4M5 2v4" />
        </pattern>
        <path
          id={id + "heart"}
          d="M0 10C-4 6-14-1-11-7C-8-13-2-10 0-6C2-12 10-12 11-6C13 0 6 6 0 10Z"
        />
        <path id={id + "glint"} d="M0-11Q1 0 7 0Q0 1 0 11Q-1 1-7 0Q-1-1 0-11" />
      </defs>

      {/* Manhattan in rose ink */}
      <g
        stroke="#d67899"
        strokeWidth="1.2"
        fill={`url(#${id}sky)`}
        opacity=".72"
      >
        <path
          d="M20 128V96H36V85H44V80H56V85H63V72H85V60H110V100H121V83H148V52H159V44H163V31H169V14H175V31H179V44H184V52H191V80H200V62H213V53H228V109H240V77H258V61H273V90H287V45H297V39H308V46H316V94H321V75H330V66H335L342 45L349 66H355V75H363V89H373V63H389V47H393V39L403 23L413 39V47H416V53H421V87H433V57H448V68H457V78H470V73H483V105H504V95H517V129"
          strokeWidth="1.3"
        />
        <path
          stroke="none"
          fill={`url(#${id}lights)`}
          d="M24 100H34V127H24ZM43 89H58V122H43ZM155 57H165V115H155ZM177 57H187V116H177ZM205 65H212V101H205ZM291 51H310V90H291ZM336 78H357V104H336ZM377 68H386V101H377ZM437 61H446V98H437ZM462 83H480V129H462ZM506 100H516V123H506Z"
        />
        <path
          fill="none"
          d="M172 2V29M169 49V102M173 49V102M164 52V37M180 52V39M402 14V26M403 34V72M399 54V65M407 54V65M394 55V65M413 55V65M342 38V65M117 89V67M52 76V67M144 54H158M294 39V32M449 64V55M468 70V67"
        />
        <path
          fill={paper}
          d="M394 47Q403 32 412 47Q403 41 394 47M389 57Q403 37 417 57Q402 47 389 57"
        />
        <path
          fill="none"
          d="M8 124L62 124M507 117H528M75 54H130M55 58H79M301 28H334M308 24H320M425 44H467M448 40H460"
        />
      </g>

      {/* Desk shadows and pencil marks */}
      <path
        fill="#e4768d"
        opacity=".21"
        d="M38 150Q35 146 121 140L347 136Q442 133 507 149Q532 155 493 159L442 160Q461 165 415 166L241 171L115 156Q34 155 38 150"
      />
      <path
        d="M38 150L95 149M22 152H33M58 154L81 154M166 155L207 155M333 164L373 163M357 167H381M482 153H516M498 156H506"
        stroke={ink}
        opacity=".7"
        fill="none"
        strokeWidth="1.4"
      />

      {/* Coffee to go */}
      <g stroke={ink} strokeWidth="2.2" transform="rotate(-8 118 129)">
        <path fill={paper} d="M83 60L93 143Q114 153 139 143L149 60Z" />
        <path
          stroke="none"
          fill="#ead1c7"
          d="M85 66L93 143L104 146L98 66L141 71L147 67Z"
        />
        <path fill="#f7b0c2" d="M83 79Q117 83 149 79L144 121Q119 128 88 122Z" />
        <path
          fill="none"
          stroke="#ce617f"
          strokeWidth="1.5"
          d="M88 83L92 119M92 85L96 121M140 87L136 119M144 86L140 118"
        />
        <use
          href={"#" + id + "heart"}
          transform="translate(117 103) rotate(-7) scale(1.22)"
          fill={red}
          strokeWidth="1.25"
        />
        <path
          d="M107 99Q108 94 113 95"
          fill="none"
          stroke="#ffd1da"
          strokeWidth="2.2"
        />
        <path
          fill={ink}
          d="M83 56L86 45L91 41Q119 39 142 42L146 55L152 58V64Q114 69 79 64V58Z"
        />
        <path
          stroke="#f9d6d8"
          strokeWidth="1.8"
          fill="none"
          d="M86 56Q110 59 143 55M91 46Q104 45 110 45M91 50H96M83 61L93 62M100 62H110M93 132L95 139"
        />
        <path
          strokeWidth="1"
          fill="none"
          d="M96 139Q109 143 119 142M99 131L102 129M98 135L106 130"
        />
      </g>

      {/* Stacked, stitched planners */}
      <g stroke={ink} strokeWidth="2">
        <path
          d="M160 123Q150 125 153 137Q154 145 167 146L302 166L379 142V125L235 101Z"
          fill="#cf2653"
        />
        <path
          d="M180 130L302 149L376 126L375 139L302 162L180 144Z"
          fill={paper}
          strokeWidth="1.5"
        />
        <path
          d="M302 150V162M186 134L278 148M211 142L297 156M301 155L372 133M310 157L342 147"
          fill="none"
          stroke="#a34158"
          strokeWidth="1"
        />
        <path d="M157 124L303 149L382 125L237 100Z" fill="#ff839f" />
        <path d="M159 130Q155 138 163 141" fill="none" stroke="#ff97ac" />
        <path
          fill="#ee85a6"
          d="M168 95L317 117L370 99V122L316 145L170 121Q159 119 161 103Q162 98 168 95Z"
        />
        <path
          fill="#fff1d8"
          d="M181 103L317 123L368 103L367 119L316 141L181 119Q172 112 181 103Z"
          strokeWidth="1.4"
        />
        <path
          d="M317 124Q313 134 316 141M182 108L249 119M191 114L305 132M217 121L302 136M329 123L362 110M318 132L349 121M322 135L363 118"
          fill="none"
          stroke="#b36176"
          strokeWidth="1.1"
        />
        <path
          fill="#fcb8ce"
          d="M167 96Q165 91 173 89L235 70Q239 69 251 70L370 88Q377 89 376 95L375 102L317 124L170 102Q164 101 167 96Z"
        />
        <path fill="none" strokeWidth="1.3" d="M172 95L316 118L375 96" />
        <path
          fill="none"
          stroke="#c35077"
          strokeWidth="1.3"
          strokeDasharray="2 3"
          d="M180 92L316 113L364 94L238 74Z"
        />
        <path
          fill={`url(#${id}metal)`}
          d="M341 111L360 104V119L341 127Q337 118 341 111Z"
          strokeWidth="1.6"
        />
        <circle cx="347" cy="116.5" r="2.5" fill="#ffdda2" strokeWidth="1.3" />
        <path
          d="M209 129L188 141L198 141L196 148L219 130Z"
          fill={red}
          strokeWidth="1.4"
        />
        <path
          d="M202 84L306 102L310 124L316 143L317 160L300 166L295 148L293 120L289 113L184 89Z"
          fill="#ff4d77"
          strokeWidth="1.4"
        />
        <path
          d="M314 78L236 106L237 133L230 133L232 156L247 158L247 137L253 136L253 108L330 81Z"
          fill={red}
          strokeWidth="1.6"
        />
        <path
          d="M240 111L242 131M234 138L236 153M298 123L303 142M303 151L305 161"
          stroke="#ff9aae"
          strokeWidth="2"
          fill="none"
        />
        {[0, 1, 2, 3, 4].map((k) => (
          <path
            key={k}
            d="M0 4C-13 9-13-9-3-6Q1-5 1 1"
            fill="none"
            transform={`translate(${177 + 12 * k} ${95 - 3.7 * k})`}
            strokeWidth="2.5"
          />
        ))}
      </g>
      <g>
        <path
          d="M273 88C259 91 257 105 235 105Q204 102 205 132L212 126L218 131C220 116 226 113 239 114Q264 113 274 94"
          fill={red}
          stroke={ink}
          strokeWidth="1.8"
        />
        <path
          d="M275 88C278 103 284 107 308 107C331 107 326 115 333 122Q341 131 357 123L346 119L351 113C334 119 345 97 314 97C289 97 290 94 278 87"
          fill={red}
          stroke={ink}
          strokeWidth="1.8"
        />
        <path
          d="M283 95Q289 100 308 100M211 118Q216 107 231 108"
          fill="none"
          stroke="#ff8198"
          strokeWidth="2"
        />
        {bowTie}
        <g transform="translate(546 5) scale(-1 1) rotate(1 273 86)">
          {bowTie}
        </g>
        <path
          d="M267 88Q276 82 282 89L280 97Q272 101 266 96Z"
          fill="#e62a4c"
          stroke={ink}
          strokeWidth="2.2"
        />
        <path
          d="M270 89Q274 87 277 89"
          fill="none"
          stroke="#ff98aa"
          strokeWidth="2"
        />
      </g>

      {/* Lipstick in fluted brass case */}
      <g transform="rotate(7 405 148)" stroke={ink} strokeWidth="2">
        <path d="M396 98L396 66Q397 57 402 61L414 73L414 98Z" fill={red} />
        <path
          d="M398 61C403 68 405 75 413 76"
          fill="none"
          stroke="#931931"
          strokeWidth="2"
        />
        <path d="M400 73V88" stroke="#ff92ae" strokeWidth="2.8" />
        <path d="M393 92Q405 95 417 92V116H393Z" fill={`url(#${id}metal)`} />
        <path d="M390 109Q405 112 420 109V148Q406 152 390 148Z" fill={ink} />
        <path
          d="M390 113Q405 116 420 113V119Q405 122 390 119Z"
          fill={`url(#${id}metal)`}
          strokeWidth="1.2"
        />
        <path
          d="M395 124V144M399 124V135"
          fill="none"
          stroke="#a07587"
          strokeWidth="1.7"
        />
      </g>

      {/* Cherries */}
      <g stroke={ink} strokeWidth="1.8">
        <path
          d="M449 136Q472 118 465 91M479 139Q472 105 465 91L463 87"
          fill="none"
          strokeWidth="2.4"
        />
        <path d="M466 101Q453 78 429 95Q445 111 466 101" fill="#828743" />
        <path d="M438 96L465 101" fill="none" strokeWidth="1.3" />
        {[0, 1].map((k) => (
          <g
            key={k}
            transform={`translate(${448 + k * 32} ${143 + k * 4}) rotate(${k ? -20 : 18})`}
          >
            <path
              d="M0-12C-15-20-22 0-13 10Q-1 22 12 10C23-3 10-20 0-12Z"
              fill="#c91136"
            />
            <path
              d="M-5-10Q0-6 5-10M-6 11Q8 16 13 2"
              stroke="#840e2a"
              fill="none"
            />
            <path
              d="M-11-2Q-10-7-7-7"
              fill="none"
              stroke="white"
              strokeWidth="3.5"
            />
          </g>
        ))}
      </g>

      <g fill={red}>
        <use
          href={"#" + id + "heart"}
          transform="translate(54 44) rotate(-20) scale(.78)"
        />
        <use
          href={"#" + id + "heart"}
          transform="translate(204 32) rotate(14) scale(.54)"
        />
        <use
          href={"#" + id + "heart"}
          transform="translate(365 33) rotate(20) scale(.83)"
        />
        <use
          href={"#" + id + "heart"}
          transform="translate(489 57) rotate(16) scale(.55)"
        />
      </g>
      <g fill={ink}>
        {[
          [111, 22, 1],
          [32, 76, 0.7],
          [271, 40, 1],
          [326, 56, 0.65],
          [381, 114, 0.65],
          [443, 25, 0.75],
          [501, 91, 0.85],
          [135, 162, 0.7],
        ].map(([x, y, s]) => (
          <use
            key={x}
            href={"#" + id + "glint"}
            transform={`translate(${x} ${y}) scale(${s})`}
          />
        ))}
      </g>
    </>
  );
}

function Coast({ id }: { id: string }) {
  const ink = "#233c45";
  const ivory = "#ffefd0";
  const chrome = `url(#${id}chrome)`;
  const sea = "#598b9e";
  return (
    <>
      <defs>
        <linearGradient id={id + "sea"} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#708fa0" />
          <stop offset=".4" stopColor="#a3ccc9" />
          <stop offset="1" stopColor="#c3d6c1" />
        </linearGradient>
        <linearGradient id={id + "chrome"} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#fffce5" />
          <stop offset=".38" stopColor="#eceddd" />
          <stop offset=".48" stopColor="#638694" />
          <stop offset=".74" stopColor="#9eb2b0" />
          <stop offset="1" stopColor="#fff6e3" />
        </linearGradient>
        <linearGradient id={id + "enamel"} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#df6f54" />
          <stop offset=".3" stopColor="#bd4239" />
          <stop offset=".73" stopColor="#942c2a" />
          <stop offset="1" stopColor="#73292c" />
        </linearGradient>
        <g id={id + "frond"}>
          <path d="M0 1C17-21 44-21 65 4Q26-16 0 1" />
          {Array.from({ length: 15 }, (_, i) => {
            const t = (i + 1) / 16,
              x = 64 * t,
              y = -51 * t * (1 - t) + 3 * t;
            const length = 9 + 8 * Math.sin(Math.PI * t) - (i % 4);
            return (
              <path
                key={i}
                d={`M${x} ${y - 2}q${6 + 4 * t} 5 ${4 + 7 * t} ${length}q-6 -8 -13 -10Z`}
              />
            );
          })}
          <path
            fill="none"
            stroke="#6d8277"
            strokeWidth=".85"
            d="M3 0Q28-27 60 1"
          />
        </g>
        <g id={id + "palm"} fill={ink}>
          <path d="M-2 1Q11 27 19 100L30 101Q17 31 1-2Z" />
          <path d="M2 8Q15 40 23 99L26 97Q17 39 2 8" fill="#705844" />
          <path
            d="M11 36L13 35M11 42L14 40M13 48L16 46M13 54L18 52M15 61L19 59M16 69L20 67M17 76L22 74M18 86L23 83M18 94L24 91"
            stroke={ink}
            fill="none"
            strokeWidth="1.5"
          />
          {[
            [-1, -19, 0.71],
            [1, -25, 0.7],
            [-1, 13, 0.94],
            [1, 11, 0.83],
            [-1, 45, 0.66],
            [1, 52, 0.64],
            [-1, 79, 0.44],
            [1, 84, 0.4],
          ].map(([side, angle, scale]) => (
            <use
              href={"#" + id + "frond"}
              key={angle}
              transform={`scale(${side * scale} ${scale}) rotate(${angle})`}
            />
          ))}
          <path d="M-4 0L-3-7L-2-4L0-13L2-4L9-10L4 0L2 7L1 3L-2 6Z" />
        </g>
        <g id={id + "tire"} stroke={ink} strokeWidth="1.6">
          <circle r="19.5" fill="#1f2d33" />
          <circle r="15.7" fill={ivory} />
          <circle r="10" fill={chrome} />
          <circle r="6.7" fill={chrome} strokeWidth="1.2" />
          <circle r="2" fill="#99453d" strokeWidth=".6" />
          <path
            d="M-14 10Q-10 17 0 17M12-13Q15-11 17-6"
            fill="none"
            stroke="#586061"
            strokeWidth="1"
          />
        </g>
      </defs>

      {/* Sea, haze and a distant headland */}
      <path fill="#e9ab70" d="M285 80A38 38 0 1 1 356 80Z" />
      <path
        fill="#f6d59b"
        d="M240 49L275 47L246 46L278 45L266 42L324 44L301 47L306 48ZM342 58L373 56L358 53L390 54L400 52L430 57Z"
      />
      <path
        fill={ivory}
        d="M242 66L327 63L288 61L309 60L236 61ZM333 32L350 30L342 28L388 29L383 30L399 33Z"
      />
      <path
        fill="#bbcecd"
        d="M109 77L155 68L164 70L186 65L203 68L213 67L237 73L267 78L343 78L372 70L388 67L399 63L413 65L440 60L484 77Z"
      />
      <path
        fill={`url(#${id}sea)`}
        d="M17 80Q28 76 68 76H493L516 79L499 82L524 83L495 86L508 90L456 102L522 109L494 115L521 121L462 134L44 144L8 135L60 130L25 125L42 118L9 115L74 109L26 101L44 97L13 94L52 90L8 88L47 84Z"
      />
      <path
        fill={sea}
        d="M16 126L108 120L180 109L213 98L235 101L208 102L198 109L221 110L188 113L170 127ZM335 83L395 80L416 83L419 87L390 87L401 91L335 92L373 90L368 87L386 86Z"
      />
      <path
        d="M36 81L176 81M225 77L269 77M185 85L225 85M49 97L88 97M76 103L154 103M28 116L59 116M361 95L403 95M419 107L482 107M458 113L485 113M390 121H515M141 91H202M96 115H121"
        stroke="#f8efcd"
        fill="none"
        strokeWidth="1.4"
      />
      <path
        fill="#ffecb8"
        d="M295 77L352 77L325 79L351 81L304 83L329 85L316 86L353 88L299 89L341 92L320 95L344 97L300 96L310 93L284 91L310 88L280 86L301 85L283 82L312 80Z"
      />
      <path
        fill="#577885"
        d="M352 85L368 82L381 81L384 78L408 74L421 67L443 64L458 60L478 65L504 64L515 71L505 75L516 78L468 81L455 87L409 89L401 85L383 86Z"
      />
      <path
        fill="#375964"
        d="M391 89L404 84L411 85L423 81L434 81L448 75L477 70L481 68L506 68L493 73L521 77L509 82L516 84L500 86L502 94L477 92L455 94L444 90L429 92L432 89Z"
      />
      <path
        fill="#dfb16f"
        d="M438 94L476 89L458 86L482 84L480 81L466 81L475 78L494 77L497 82L486 84L488 88L461 91L501 95L451 95Z"
      />
      <path
        fill={ivory}
        d="M394 96L458 95L490 98L469 99L423 97L466 101L444 102L413 99L383 98L424 97Z"
      />
      <g fill={ivory} stroke="#56717c" strokeWidth="1.3">
        <path d="M419 72V62L425 58L431 61V71H437V58L442 54L449 58V68L453 66L451 40H460L459 65L466 66V60L471 57L477 60V65L470 68L448 70L437 76Z" />
        <path d="M452 40V34H459V40M449 40H462M455 28V25" />
        <path
          fill="#af503b"
          d="M450 34L455 28L461 34ZM435 58L442 53L451 58ZM417 62L425 57L433 62Z"
        />
        <path d="M454 47V49M456 56V58M425 65V68M442 62V64M446 62V64M471 61V63" />
      </g>
      <path
        fill={ink}
        d="M405 76Q396 44 403 46Q406 46 405 76M410 74Q407 52 411 52Q414 52 410 74M482 65Q483 46 487 47Q490 50 482 65"
      />
      <path
        d="M207 40Q211 37 216 43Q219 35 226 35M224 51Q227 49 231 52Q232 48 236 48M251 31Q256 29 259 34Q263 26 268 28"
        stroke={ink}
        fill="none"
        strokeWidth="2"
      />
      <path
        fill="#efd5a7"
        d="M12 144L98 131L185 132L381 128L497 124L482 128L516 128L505 133L529 135L463 142L522 145L494 150L515 150L446 155L496 157L449 161L465 163L307 165L324 168L201 165L156 168L167 164L78 162L112 159L35 159L71 155L13 154L50 150L29 149L58 145Z"
      />
      <path
        d="M115 133H152M407 132L508 131M18 135L70 135M46 164L112 165M367 170H423M204 172L258 173M443 161L497 159M459 155L472 155"
        stroke="#bb805b"
        strokeWidth="1.3"
      />
      <use
        href={"#" + id + "palm"}
        transform="translate(154 37) scale(-1.04 1.04)"
      />
      <use href={"#" + id + "palm"} transform="translate(76 47)" />
      <use
        href={"#" + id + "palm"}
        transform="translate(490 93) scale(-.5 .5)"
      />
      <path
        fill={ink}
        d="M32 146L66 144Q63 136 42 131Q58 131 68 136L54 124L68 132L62 108L74 130L78 123L80 134L87 126L85 138L93 131L99 137L103 131L110 136L111 117L119 130L122 115L123 132L142 126L137 136L154 134L161 148ZM455 144L454 137L464 142L477 123L475 139L489 119L485 137L501 126L492 140L516 138L496 145Z"
      />
      <path
        fill="#607469"
        d="M51 141Q69 140 73 143L72 132L79 142L85 137L83 143L87 141L91 144H70ZM477 143L480 136L481 142L493 137L488 143Z"
      />

      {/* Whitewalls and open cockpit */}
      <path
        fill="#6c5d4b"
        d="M72 158Q128 151 256 150Q385 148 471 157L415 158L426 161L242 160L123 162L150 159Z"
      />
      <path fill={ink} d="M132 137L438 136L409 152L154 152Z" />
      <use href={"#" + id + "tire"} transform="translate(192 144)" />
      <use href={"#" + id + "tire"} transform="translate(375 144)" />
      <g stroke={ink} strokeWidth="2" fill={ivory}>
        <path
          d="M181 105L188 98L199 96L233 101L267 93L288 106H331V119H181Z"
          fill="#42616a"
        />
        <path d="M218 105Q210 89 216 88L226 88Q235 88 232 110M253 110Q239 90 248 90L260 90Q267 91 269 110Z" />
        <path d="M216 90L225 105M249 93L259 107" stroke="#bc8e71" fill="none" />
        <path d="M288 110L298 99M288 94L310 105" fill="none" strokeWidth="3" />
        <path d="M312 111L292 78L303 79L330 111Z" fill="#bad4d1" />
        <path d="M299 86L313 104" stroke={ivory} />
        <path d="M294 80L313 110M323 108L303 81" strokeWidth="1" fill="none" />
        <path
          d="M298 111L307 104L304 98L297 98L295 102L300 106L295 111"
          fill={chrome}
        />
      </g>
      {/* Swept tail fins, pinstripe and long chrome trim */}
      <g stroke={ink} strokeWidth="2">
        <path
          fill={`url(#${id}enamel)`}
          d="M124 94L200 102L224 107L313 109L335 105L395 106Q412 106 423 112L434 113Q440 120 438 136L432 146L397 147Q396 121 375 122Q353 123 353 148L215 149Q214 121 192 121Q170 121 169 147L138 144L127 137L131 111L125 109Z"
        />
        <path
          fill="#ed8c6d"
          stroke="none"
          d="M132 97L183 109L195 108L168 103ZM214 110L312 111L344 108L398 108L365 112L327 112L255 114ZM141 113L137 129L142 136L148 115Z"
        />
        <path
          fill="#87252a"
          stroke="none"
          d="M152 140L163 119L179 120L172 127L166 142ZM219 139L261 136L279 139L300 138L314 140L348 130L348 145L220 145ZM399 127L403 142L433 140L435 133L416 134Z"
        />
        <path
          fill={chrome}
          strokeWidth="1.3"
          d="M127 98Q226 121 260 122L411 115Q287 125 271 126Q256 126 224 121L129 105Z"
        />
        <path fill={chrome} d="M217 145L351 144L351 149L217 150Z" />
        <path
          fill="none"
          strokeWidth="1.25"
          d="M318 111L319 137L314 142L237 143Q232 143 232 136L230 111M141 107L143 138"
        />
        <path
          fill="#a72f28"
          strokeWidth="1.5"
          d="M122 96L132 98L134 113L127 113L122 105Z"
        />
        <path
          fill={chrome}
          d="M125 134L146 137L146 144L125 142ZM411 135L442 134L441 146L408 146Z"
        />
        <path
          fill={ivory}
          d="M430 113Q422 113 425 122Q427 126 438 124L436 114Z"
        />
        <path
          fill="none"
          strokeWidth="3.4"
          d="M238 115L249 115M433 128L438 128M421 129L427 129"
        />
        <path
          fill="none"
          stroke={ivory}
          strokeWidth="1.8"
          d="M234 110L293 111M239 115L247 115M357 129Q370 113 388 124M173 129Q188 111 206 124M418 138H439M235 147H282M126 103L128 107M333 115L368 114"
        />
        <path
          fill="#d6ae6c"
          strokeWidth="1.2"
          d="M400 120L412 120L407 122L405 124Z"
        />
      </g>
    </>
  );
}

// A single path of short, tapered brush marks keeps the canopy light even
// when the full-size garden and several thumbnail previews appear at once.
function brushMarks(count: number, offset: number) {
  return Array.from({ length: count }, (_, i) => {
    const n = i + offset;
    const x = Math.round(52 * Math.sin(n * 1.73) * Math.cos(n * 2.12));
    const y = Math.round(14 * Math.cos(n * 2.55) + Math.abs(x) / 8);
    return `M${x} ${y}q${(i % 5) - 1} ${(i % 6) - 7} ${(i % 6) + 2} ${(i % 6) - 6}l-2 3Z`;
  }).join("");
}

function TeaGarden({ id }: { id: string }) {
  const ink = "#3b4037";
  const warmInk = "#504837";
  const sage = "#84926b";
  const porcelain = `url(#${id}porcelain)`;
  return (
    <>
      <defs>
        <linearGradient id={id + "porcelain"}>
          <stop stopColor="#c3c2a8" />
          <stop offset=".14" stopColor="#e7e2cf" />
          <stop offset=".42" stopColor="#fff9e8" />
          <stop offset=".7" stopColor="#eeead7" />
          <stop offset=".98" stopColor="#b6b69e" />
        </linearGradient>
        <linearGradient id={id + "bowl"} x1="0" y1="0" x2=".15" y2="1">
          <stop stopColor="#737d72" />
          <stop offset=".6" stopColor="#41514e" />
          <stop offset="1" stopColor="#333c3a" />
        </linearGradient>
        <linearGradient id={id + "mist"} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#b6beb4" />
          <stop offset=".62" stopColor="#cdd2c2" />
          <stop offset="1" stopColor="#e2e0cb" stopOpacity="0" />
        </linearGradient>
        <g id={id + "needles"}>
          <path
            fill="#3a513f"
            d="M-52 8L-47 4L-46 2L-37 1L-28-6L-24-4L-19-9L-6-14L-4-12L7-16L12-13L18-14L21-9L24-11L29-7L33-7L37-3L42-3L46 2L54 6L48 7L52 9L41 8L39 11L26 9L7 14L-15 12L-23 15L-29 10L-39 10L-44 8Z"
          />
          <path
            fill="#647a53"
            d="M-51 7L-42 1L-36-2L-29-6L-24-5L-18-11L-10-12L-7-15L-3-13L7-19L16-15L21-11L28-12L34-7L34-3L44-3L49 4L43 3L38 6L30 3L24 2L14 7L14 3L-3 8L-13 3L-23 7L-29 4L-36 7L-44 6Z"
          />
          <path
            fill="#98a061"
            d="M-27-5L-18-9L-16-13L-8-11L6-16L12-13L19-12L29-6L21-8L16-4L8-6L0-1L-5-4L-20-1L-17-4Z"
          />
          <path fill="#56674a" d={brushMarks(64, 0)} />
          <path
            fill="#2d4133"
            opacity=".83"
            d={brushMarks(42, 35)}
            transform="translate(0 5) scale(.92 .9)"
          />
          <path
            fill="#9ca869"
            d={brushMarks(56, 69)}
            transform="translate(0 -5) scale(.93 .82)"
          />
          <path
            fill="#d5c777"
            opacity=".68"
            d={brushMarks(20, 23)}
            transform="translate(0 -6) scale(.7 .6)"
          />
        </g>
        <g id={id + "tea"} stroke={ink} strokeWidth="1.6">
          <path d="M-15 11L-14 16Q0 19 14 16L15 11Z" fill="#888572" />
          <path d="M-28-15C-27 6-21 15-1 15Q28 15 28-15Z" fill={porcelain} />
          <ellipse cy="-15" rx="28" ry="6" fill="#afaa8b" />
          <ellipse
            cy="-14"
            rx="25"
            ry="4"
            fill="#8b984f"
            stroke="#e2dba8"
            strokeWidth="1.5"
          />
          <path d="M-18-14Q-11-17 1-16M12-15H16" fill="none" stroke="#ced580" />
          <path
            d="M-25 0Q-19 13-3 14Q8 16 17 11L22 5L24 0L20 4L20-1L13 6L11 4L3 6L0 5L-13 6L-18 2L-18 4Z"
            fill="#84977d"
            opacity=".84"
            stroke="none"
          />
          <path
            fill="none"
            d="M-12 1L-10 1M9-3L10-3M17-6L18-6M3-2L3-1M-17 7L-10 10M9 10L13 9M-24-6L-21-6"
            strokeWidth="1"
          />
        </g>
      </defs>

      {/* Layered ink wash */}
      <circle cx="298" cy="55" r="34" fill="#dc8660" opacity=".93" />
      <path
        fill="#fff2d9"
        d="M237 44L285 42L261 41L291 40L300 41L297 42L319 44ZM303 64L356 60L321 59L350 57L367 60L404 63Z"
      />
      <path
        fill={`url(#${id}mist)`}
        d="M24 100L68 81L87 78L113 62L159 73L179 71L204 82L220 76L231 78L264 62L288 74L320 69L345 54L360 52L386 39L410 23L422 22L442 41L465 58L482 68L492 77L524 89L461 94L430 119L98 128Z"
      />
      <path
        fill="#f7f4e7"
        d="M375 47L393 36L410 23L422 22L442 41L465 58L435 44L428 35L432 44L422 39L419 33L416 43L413 35L406 49L408 35L398 42L404 31L391 42L387 42Z"
      />
      <path
        fill="#809084"
        opacity=".39"
        d="M290 98L307 83L330 74L345 60L362 64L373 59L382 58L418 35L407 49L394 57L390 67L416 55L438 54L470 68L496 80L474 88L378 95ZM12 114L93 83L210 99L253 83L268 83L279 79L291 80L319 68L329 69L337 63L322 87L273 106L216 115Z"
      />
      <path
        fill="#f7f3e4"
        d="M305 79L347 72L395 72L378 75L418 72L465 75L371 78L424 80ZM235 85L302 83L274 86L295 89L195 91Z"
      />
      <path
        fill="#536d5c"
        opacity=".49"
        d="M445 109L462 94L472 90L470 88L479 87L486 82L490 82L498 76L506 79L513 85L506 90L492 97L498 98L476 102L498 105L448 116L443 121L403 117L430 114L420 112ZM23 119L57 105L69 104L79 100L99 97L120 110L82 130Z"
      />
      <path
        d="M313 69L339 67M343 67L370 66M415 57L471 61M408 59L426 61M320 91L296 92L359 95M446 108L516 99M73 126L14 126M59 129L32 129M230 106L347 97M189 112L342 108M317 101L370 99M459 113L531 111M485 116H510"
        stroke="#8b9a83"
        strokeWidth="1.3"
        opacity=".74"
        fill="none"
      />
      <path
        fill={ink}
        transform="translate(19 -13)"
        d="M239 31Q248 28 250 35Q251 25 263 25Q253 27 251 39Q245 31 239 31M268 37Q271 36 274 39Q277 32 284 34Q277 35 274 42Q272 39 268 37M225 44Q229 40 235 45Q238 38 244 41Q238 41 235 47Q230 43 225 44"
      />
      <path
        fill="#d7c595"
        opacity=".48"
        d="M6 150L61 142L51 141L136 135L239 139L267 136L418 135L520 142L478 143L507 148L422 151L528 154L453 155L495 159L381 161L418 166L296 164L286 169L211 168L238 165L64 163L152 160L45 157L75 154L22 153L38 151Z"
      />
      <path
        fill="none"
        stroke="#8f8460"
        strokeWidth="1"
        d="M16 150L50 147M22 154L67 152M39 157H105M94 160H159M73 165L123 164M254 156H330M201 165L308 164M385 158L452 154M474 151L507 149M475 155L525 154M364 167H421M178 169L199 169"
      />
      <path
        fill="#68694d"
        opacity=".41"
        d="M55 146Q146 141 249 146L197 150L217 153L121 157L117 155L91 153L100 150ZM215 157L236 154L297 156L275 158ZM300 147L349 143L427 146L387 152L309 151ZM428 157L471 153L499 155L476 159Z"
      />

      {/* Bark and twisting branches */}
      <g fill="#685640" stroke={ink} strokeWidth="1.9">
        <path d="M122 124C157 107 160 91 131 78Q101 64 135 50C149 46 164 43 169 29Q177 48 144 56C124 63 143 70 164 75C195 84 191 99 164 114L192 127L161 131L139 121Z" />
        <path d="M166 92C196 75 219 84 245 78L226 86L195 85L179 93ZM194 82L216 70L221 72L213 77L237 73L228 78L214 80L206 84ZM149 107Q116 89 102 96Q69 105 47 94L74 92L66 82L86 93Q103 91 121 90L102 79L113 75L127 90L155 100ZM129 61Q108 54 93 59L70 55L92 55L83 46L101 54Q115 52 134 55ZM152 49L194 52L222 44L224 49L193 56L162 54L143 57Z" />
        <path
          d="M194 53L204 39M235 81L247 69M211 85L227 90M109 93L78 87M125 59L120 40M144 55L151 33"
          fill="none"
          strokeWidth="3"
        />
        <path
          fill="#a89168"
          stroke="none"
          d="M128 124Q174 107 157 86L167 95L164 102Q178 92 161 84Q130 74 127 67Q125 58 151 52Q138 58 137 65Q140 70 165 77Q198 87 156 110L177 124L158 119L150 114Z"
        />
        <path
          d="M145 114Q159 110 155 94M161 112Q200 92 163 78M168 100L176 92L166 83M142 72Q117 63 145 54M153 80Q127 77 121 66M134 60L131 64M158 47L165 42M129 96L146 100M153 115L176 125M184 86L213 83"
          fill="none"
          strokeWidth="1.3"
        />
        <path
          d="M151 110Q177 96 151 85M148 73Q172 79 174 84M139 58L145 55M169 40L165 46M138 121L152 114"
          fill="none"
          stroke="#c7b292"
          strokeWidth="1.35"
        />
      </g>
      <g>
        <use
          href={"#" + id + "needles"}
          transform="translate(154 26) rotate(-4) scale(1.1 1)"
        />
        <use
          href={"#" + id + "needles"}
          transform="translate(116 38) rotate(-8) scale(-.66 .65)"
        />
        <use
          href={"#" + id + "needles"}
          transform="translate(209 45) rotate(9) scale(-.89 .68)"
        />
        <use
          href={"#" + id + "needles"}
          transform="translate(76 55) rotate(-8) scale(.97 .79)"
        />
        <use
          href={"#" + id + "needles"}
          transform="translate(68 84) rotate(-6) scale(-1.09 .85)"
        />
        <use
          href={"#" + id + "needles"}
          transform="translate(103 73) rotate(4) scale(.58 .65)"
        />
        <use
          href={"#" + id + "needles"}
          transform="translate(223 71) rotate(2) scale(.98 .74)"
        />
        <use
          href={"#" + id + "needles"}
          transform="translate(192 60) rotate(3) scale(-.57 .56)"
        />
        <use
          href={"#" + id + "needles"}
          transform="translate(247 81) rotate(-3) scale(-.7 .52)"
        />
      </g>

      {/* Pebbles, moss and a celadon pot */}
      <g stroke={ink} strokeWidth="1.8">
        <path
          fill="#66664e"
          d="M51 148Q45 140 57 136L66 129Q74 125 80 131L93 138L98 148Z"
        />
        <path
          fill="#bebca0"
          d="M39 151Q40 145 51 145Q54 137 66 141L74 148L72 152ZM207 151Q209 141 220 141L231 144L234 151Z"
        />
        <path
          fill={`url(#${id}bowl)`}
          d="M85 124Q148 118 218 124Q216 136 204 146L198 147L196 154H183L182 151H120L118 154H105L104 148Q89 144 85 124Z"
        />
        <path
          fill={sage}
          d="M86 124Q91 119 101 118Q106 109 116 110L138 117L150 114Q171 124 175 117Q190 109 198 118Q213 119 217 125L151 130Z"
        />
        <path
          fill="#b7af59"
          stroke="none"
          d="M90 123Q100 119 107 121Q111 114 119 116L126 120H121L136 125ZM161 126Q178 116 182 120L192 116L200 121L212 123Z"
        />
        <path
          fill="#7b897c"
          d="M83 122Q142 129 219 123L217 129Q138 134 84 128Z"
        />
        <path
          fill="none"
          stroke="#c7c0a4"
          strokeWidth="1.3"
          d="M93 132Q99 143 120 143M101 133L147 135M151 135H155M103 135L109 139M110 140H113M198 143L209 135M68 132L74 132"
        />
        <path
          fill="none"
          strokeWidth="1.2"
          d="M98 120L100 116M108 117L103 110M114 115L116 111M114 119L118 119M191 121L193 121M196 118L199 112M200 119L209 113M120 147L192 148M59 145L68 149"
        />
      </g>

      {/* Side-lit stoneware with a rattan handle */}
      <g stroke={ink} strokeWidth="2" fill={porcelain}>
        <path
          d="M319 111C293 33 418 28 398 108L391 110C406 41 306 42 327 109Z"
          fill="#9b7548"
          stroke={warmInk}
        />
        <path
          d="M318 88C316 47 395 35 397 88"
          stroke="#eacc8a"
          strokeWidth="2.2"
          fill="none"
        />
        <path
          d="M315 86L322 87M315 81L322 82M317 77L324 79M318 74L325 76M392 74L397 72M392 78L399 76M393 82L400 81M394 86L400 85"
          strokeWidth="1.5"
          fill="none"
        />
        <path d="M389 116Q410 115 427 96L440 99Q428 105 420 122Q411 139 394 136Z" />
        <path
          d="M403 129Q414 126 424 108Q416 130 404 134Z"
          fill="#9c9e89"
          stroke="none"
        />
        <ellipse
          cx="433.5"
          cy="98"
          rx="6.4"
          ry="1.8"
          transform="rotate(10 433 98)"
          fill={ink}
        />
        <path d="M331 142L334 148Q353 154 384 148L386 144Z" fill="#626755" />
        <path d="M335 95Q301 109 313 134C321 152 390 155 402 134Q415 113 380 95Z" />
        <path
          d="M319 136Q325 140 330 134L335 137L354 140L360 134L368 138L380 130L379 134L393 126L397 112L400 116L400 109Q411 127 396 137Q369 157 319 136"
          fill="#9da892"
          stroke="none"
          opacity=".75"
        />
        <path d="M329 98Q325 92 348 89L365 88Q391 91 386 99Q360 106 329 98Z" />
        <path d="M354 90Q342 82 358 81Q370 82 361 90Z" fill="#686751" />
        <path
          d="M329 99Q352 106 385 100M326 109L322 114M377 97L381 97M383 122L383 123M347 122L349 122M372 95H373M378 112H379M349 109H350M346 117H348M319 118V120M325 133H326M363 126V127M373 136L375 135M331 142Q360 151 390 141"
          fill="none"
          strokeWidth="1.2"
        />
        <circle cx="325" cy="106" r="5.1" fill="#5c6656" />
        <circle cx="394" cy="105" r="4.7" fill="#5c6656" />
      </g>
      <use href={"#" + id + "tea"} transform="translate(272 142)" />
      <use
        href={"#" + id + "tea"}
        transform="translate(453 141) scale(.91 .91)"
      />
      <path
        d="M268 113C278 104 254 101 269 90C260 104 284 100 268 113M447 116C459 106 444 103 455 97C449 106 464 107 447 116M279 117C283 109 276 108 279 102C280 108 288 110 279 117"
        fill="#758477"
        opacity=".65"
      />
      <path
        fill="#b3834b"
        stroke={warmInk}
        strokeWidth="1.3"
        d="M314 158L409 164L412 162L315 156ZM309 154L410 159L412 157L310 152Z"
      />
      <path
        fill="#919c8b"
        stroke={ink}
        strokeWidth="1.4"
        d="M328 161L332 151Q340 148 348 152L345 163Z"
      />
    </>
  );
}
