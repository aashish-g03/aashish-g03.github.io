import type { Award } from './types';

/** The three award cards, newest first (§7.10; AWARDS, chat-mockup.html:1196). */
export const awards: Award[] = [
  {
    id: 'hackerrank-orchestrate',
    title: 'HackerRank Orchestrate',
    when: 'September 2026',
    image: {
      src: '/media/hackerrank-orchestrate-cert.webp',
      // Phones: the whole certificate on the column's black, which matches its own ground (A2b).
      phone: { fit: 'contain' },
      alt: "Aashish Gupta's certificate for HackerRank Orchestrate, September 2026: final rank #60 of 3,062, verified by HackerRank",
    },
    line: [{ em: '#60' }, ' of 3,062 · top 2%'],
    body: ['Built and deployed an AI agent for the "Buy or Wait" challenge. Certificate verified by HackerRank.'],
    links: [
      {
        text: 'Leaderboard',
        href: 'https://www.hackerrank.com/contests/hackerrank-orchestrate-september26/challenges/buy-or-wait/leaderboard?username=aashishg2003',
        ext: true,
      },
    ],
  },
  {
    id: 'aws-football-cup',
    title: 'AWS Agentic AI Football Cup',
    when: '20 Aug 2026 · Gurugram, Delhi NCR',
    image: {
      src: '/media/award-football-thumb.webp',
      alt: 'The final on the big screen: Leena United won 1–0, full time',
      // Phones: a tall crop of the same photo whose words stay whole in the 128 px column (A2b).
      phone: { src: '/media/award-football-phone.webp' },
    },
    line: [{ em: '5 agents · 0 humans · won' }, ' · team Leena United · Bedrock · Strands Agents'],
    body: ['Five autonomous agents playing on their own. I worked on how they coordinated, and on which models made good calls fast.'],
    links: [
      { text: 'LinkedIn post', href: 'https://lnkd.in/p/dVcAD-KV', ext: true },
      { text: 'Trophy photo', href: '/media/award-football-trophy.webp', ext: true },
    ],
  },
  {
    id: 'customer-obsessed',
    title: 'We Are Customer Obsessed',
    when: 'Q3 2024 · presented Jan 2025',
    image: {
      src: '/media/award-customer-obsessed-straight.webp',
      fit: 'contain',
      alt: 'Leena AI Certificate of Appreciation to Aashish Gupta for the core value "We are Customer obsessed", signed by Adit Jain, 17 Jan 2025',
    },
    line: ['Leena AI Rewards & Recognition'],
    links: [{ text: 'LinkedIn post', href: 'https://www.linkedin.com/feed/update/urn:li:share:7295017125209853970/', ext: true }],
  },
];
