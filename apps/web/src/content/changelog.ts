/*
 * What changed for the people using Gadaboo, newest first, in plain words. From the git history: add an entry when
 * something people can see ships, and leave out work they can't.
 */
export interface ChangelogEntry {
  /** The day it reached the main branch. */
  date: string;
  title: string;
  items: readonly string[];
}

export const CHANGELOG: readonly ChangelogEntry[] = [
  {
    date: "2026-12-25",
    title: "Packing, documents, and splitting a bill by item",
    items: [
      "Packing lists: one for the group and one only you can see, with suggestions for the weather, the nights and the plans.",
      "Documents: keep tickets, visas and confirmations with the trip, and choose who can open each one.",
      "Keep at hand on Trip home, for door codes, the wifi and the host's number.",
      "Good to know for each country: money, time difference, plugs and emergency numbers.",
      "Add expenses from a bank screenshot, or split a receipt by who had what.",
      "Say how you like to be paid back. Only the people who owe you see it.",
      "Entry checks for 199 passports.",
      "Estimates in your own currency on every page. Pick another on your account page.",
      "Plan the day you go home: the hours before your flight can hold plans, and I'll say if one clashes with it.",
      "Delete your account yourself, from your account page.",
    ],
  },
  {
    date: "2026-12-25",
    title: "Plan before you sign up, and pages you can read",
    items: [
      "The homepage's demo works for any city with a starter list: vote on ideas, see them laid out by day, and take them into your trip.",
      "Where guest planning is on, the homepage ends in a trip, not an account form.",
      "A page for each of 343 cities, sixteen planning guides, and pages for privacy, terms, support and this changelog.",
      "Plan our days turns the group's votes into days with times, and says why an idea was left out.",
      "See who has voted, set a 24-hour deadline, and use one veto each. Polls for dates and places, and a private spending limit.",
      "Vote from an invite before making an account, or in the group's Telegram chat.",
      "A full privacy policy, a box to tick before your food notes are kept, and a question before clips from other sites play.",
      "Sample trips by Gadaboo under Popular trips, to copy and change.",
    ],
  },
  {
    date: "2026-12-24",
    title: "Trip Home leads with what matters now",
    items: [
      "A trip's Home page changes as the trip gets closer: what to do next, then today's plans, then who pays whom.",
      "Gadaboo Taste has a photo and clip carousel, and voting moves you on to the next idea.",
      "Fixed trip setup falling back to the simpler planner when the AI planner should have run.",
    ],
  },
  {
    date: "2026-12-19",
    title: "Ideas for every city",
    items: [
      "Starter ideas for 343 cities, with most map pins checked against open map data.",
      "Neighbourhoods to stay in for every city on the main list.",
      "The homepage appears sooner.",
    ],
  },
  {
    date: "2026-12-18",
    title: "Your first trip plans itself",
    items: [
      "Answer the questions on the homepage and the first trip is made and planned as soon as you're in, for guests too.",
      "Trip setup shows a first draft in seconds, then refines it.",
      "Stops can be flicked through as a carousel, and My trips shows trips as cards.",
      "Trips can be a stay in one place or a day trip, as well as a tour.",
    ],
  },
  {
    date: "2026-12-17",
    title: "An email address for each trip",
    items: ["Forward confirmations to the trip's own address, and everyone on the trip can read them in its inbox."],
  },
  {
    date: "2026-12-16",
    title: "Guests, chat, sharing and the camera",
    items: [
      "Plan a trip as a guest, without an account.",
      "Start a trip from a TikTok, an Instagram post, a screenshot or a PDF.",
      "Share a route by link, and copy trips from Popular trips.",
      "Trip chat, with the Gadaboo agent in it.",
      "A taste quiz that sorts ideas by what you like.",
      "Point the camera at a menu to translate it.",
      "Use a trip from Claude, ChatGPT or an editor.",
    ],
  },
  {
    date: "2026-12-15",
    title: "A new name, and more places",
    items: [
      "The app is now called Gadaboo.",
      "A hundred more cities.",
      "Days across the Schengen area are counted together.",
      "Price watches, notifications and guides written by members.",
      "Changes made by the agent can be undone.",
    ],
  },
  {
    date: "2026-12-05",
    title: "Trip setup and a quick guide",
    items: ["Trip setup: answer a few questions and get a first route.", "A three-minute guide to the app."],
  },
];
