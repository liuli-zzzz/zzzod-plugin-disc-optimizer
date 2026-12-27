<template>
  <svg viewBox="0 0 384 384" fill="none" aria-hidden="true" class="disc-diagram">
    <defs>
      <radialGradient id="platter">
        <stop offset=".28" stop-color="#475f54"/><stop offset=".3" stop-color="#233831"/>
        <stop offset=".89" stop-color="#13241f"/><stop offset="1" stop-color="#253c34"/>
      </radialGradient>
      <linearGradient id="foil" x1="0" y1="0" x2="1" y2="1">
        <stop stop-color="#e1ffac"/><stop offset="1" stop-color="#9dde42"/>
      </linearGradient>
    </defs>
    <g transform="translate(192 192)">
      <circle r="177" stroke="#82ae93" stroke-opacity=".48" stroke-dasharray="1 5"/>
      <circle r="161" stroke="#4a665c" fill="url(#platter)"/>
      <circle v-for="i in 16" :key="i" :r="79+i*4.5" stroke="#8da997" stroke-opacity=".22" stroke-width=".75"/>
      <g v-for="j in 6" :key="'sector'+j" :transform="'rotate('+(j-1)*60+')'">
        <path d="M-70-133A150 150 0 0 1 70-133L43-85A94 94 0 0 0-43-85Z"
          :fill="j>3?'url(#foil)':'#4b6458'" :fill-opacity="j>3?1:.55"/>
        <path d="m0-157v-10m-46 18 1-4m91 4-1-4" stroke="#d2fa92" stroke-width="3"/>
        <text :transform="'rotate('+(46-j*60)+' 0 -121)'" y="-115" text-anchor="middle" :fill="j>3?'#192822':'#f3f9f4'" font-size="18" font-weight="700">0{{j}}</text>
      </g>
      <circle r="78" fill="#162720" stroke="#496256"/><circle r="68" stroke="#a3c5b2" stroke-dasharray="2 6"/>
      <circle r="49" stroke="#50695b" stroke-width="12"/><circle r="38" stroke="#baf562" stroke-width="4"/>
      <circle r="16" fill="#baf562"/><circle r="6" fill="#17271e"/>
    </g>
  </svg>
</template>
