/** all Redis keys in one place. Everything holding a username expires within 35-120 days. */
export const K = {
  // v2: daily boards carry the asura's twist, so scores from untwisted v1 boards stay separate
  daily: (day: number) => `v2:daily:${day}`,
  board: (day: number) => `v2:board:${day}`,
  results: (day: number) => `v2:res:${day}`,
  featured: (day: number) => `v1:forge:featured:${day}`,
  featuredSeen: 'v1:forge:featured-seen',
  flairSet: (name: string) => `v1:flair:${name.toLowerCase()}`,
  user: (name: string) => `v1:user:${name.toLowerCase()}`,
  boss: (day: number) => `v2:boss:${day}`,
  bossTop: (day: number) => `v2:bosstop:${day}`,
  weekly: (week: number) => `v2:weekly:${week}`,
  legends: 'v2:legends',
  forgePuz: 'v1:forge:puz',
  forgeNew: 'v1:forge:new',
  forgeTop: 'v1:forge:top',
  forgeMeta: (id: string) => `v1:forge:meta:${id}`,
  forgeSolved: (id: string) => `v1:forge:solved:${id}`,
  forgeVotes: (id: string) => `v1:forge:votes:${id}`,
  forgeRate: (day: number, name: string) => `v1:forge:rate:${day}:${name.toLowerCase()}`,
  hall: 'v1:hall',
  thread: (day: number) => `v1:thread:${day}`,
} as const;

export const DAY_S = 86400;
export const TTL_DAILY = DAY_S * 35;
export const TTL_USER = DAY_S * 120;
export const TTL_FORGE = DAY_S * 30;
