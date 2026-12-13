export const OVERBID_PROMPTS = [
  {
    id: 'wedding-1985',
    question: 'Average cost of a U.S. wedding in 1985 (in USD)?',
    unit: '$',
    unitPosition: 'prefix',
    answer: 7000,
    note: 'Equivalent to roughly $20,500 adjusted for inflation.'
  },
  {
    id: 'furious-bro',
    question: 'Total number of times "bro" is said across the first 9 Fast & Furious movies?',
    unit: 'times',
    unitPosition: 'suffix',
    answer: 38,
    note: 'Roman Pearce accounts for nearly half of them.'
  },
  {
    id: 'lego-titanic',
    question: 'Exact piece count of the official LEGO Titanic set (#10294)?',
    unit: 'pieces',
    unitPosition: 'suffix',
    answer: 9090,
    note: 'Measures over 53 inches (1.35 meters) long when built.'
  },
  {
    id: 'beehive-honey',
    question: 'How many flowers must honeybees visit to produce 1 pound of honey?',
    unit: 'flowers',
    unitPosition: 'suffix',
    answer: 2000000,
    note: 'A single bee produces only about 1/12th of a teaspoon in its lifetime.'
  },
  {
    id: 'shrek-runtime',
    question: 'Exact runtime of the original 2001 movie Shrek (in minutes)?',
    unit: 'mins',
    unitPosition: 'suffix',
    answer: 90,
    note: 'A tight 1 hour and 30 minutes.'
  },
  {
    id: 'iss-speed',
    question: 'Orbital speed of the International Space Station (in mph)?',
    unit: 'mph',
    unitPosition: 'suffix',
    answer: 17500,
    note: 'It completes a full orbit around Earth every 90 minutes.'
  },
  {
    id: 'monopoly-cash',
    question: 'Total amount of paper money included in a standard Monopoly box (in $)?',
    unit: '$',
    unitPosition: 'prefix',
    answer: 20580,
    note: 'Includes thirty $500 bills and thirty $100 bills.'
  },
  {
    id: 'subway-nyc',
    question: 'Total number of active stations in the New York City Subway system?',
    unit: 'stations',
    unitPosition: 'suffix',
    answer: 472,
    note: 'The largest rapid transit system in the world by station count.'
  },
  {
    id: 'piano-keys',
    question: 'How many total strings are inside a standard concert grand piano?',
    unit: 'strings',
    unitPosition: 'suffix',
    answer: 230,
    note: 'Most middle and upper keys strike 3 strings per note.'
  },
  {
    id: 'eiffel-steps',
    question: 'Number of steps from the ground to the top platform of the Eiffel Tower?',
    unit: 'steps',
    unitPosition: 'suffix',
    answer: 1665,
    note: 'Visitors are only allowed to climb stairs up to the second floor (674 steps).'
  }
];

export function pickRandomDeck(count = 5) {
  const copy = [...OVERBID_PROMPTS];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}

export function formatPromptValue(val, prompt) {
  const formatted = Number(val).toLocaleString();
  return prompt.unitPosition === 'prefix'
    ? `${prompt.unit}${formatted}`
    : `${formatted} ${prompt.unit}`;
}
