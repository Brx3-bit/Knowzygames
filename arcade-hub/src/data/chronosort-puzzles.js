export const CHRONOSORT_PUZZLES = [
  {
    id: 'release-years-tech',
    prompt: 'Order from EARLIEST to LATEST public release',
    lowLabel: 'EARLIEST',
    highLabel: 'LATEST',
    items: [
      { id: 'wii', name: 'Nintendo Wii', value: 2006, displayValue: 'Nov 2006' },
      { id: 'iphone', name: 'Original Apple iPhone', value: 2007, displayValue: 'Jun 2007' },
      { id: 'spotify', name: 'Spotify Launch', value: 2008, displayValue: 'Oct 2008' },
      { id: 'minecraft', name: 'Minecraft (First Public Build)', value: 2009, displayValue: 'May 2009' },
      { id: 'ipad', name: 'First-Gen Apple iPad', value: 2010, displayValue: 'Apr 2010' },
      { id: 'instagram', name: 'Instagram Launch', value: 2010.8, displayValue: 'Oct 2010' }
    ]
  },
  {
    id: 'land-area',
    prompt: 'Order by TOTAL LAND AREA (Smallest to Largest)',
    lowLabel: 'SMALLEST',
    highLabel: 'LARGEST',
    items: [
      { id: 'iceland', name: 'Iceland', value: 103000, displayValue: '103,000 km²' },
      { id: 'uk', name: 'United Kingdom', value: 242495, displayValue: '242,495 km²' },
      { id: 'japan', name: 'Japan', value: 377975, displayValue: '377,975 km²' },
      { id: 'texas', name: 'State of Texas', value: 695662, displayValue: '695,662 km²' },
      { id: 'egypt', name: 'Egypt', value: 1002450, displayValue: '1,002,450 km²' },
      { id: 'india', name: 'India', value: 3287263, displayValue: '3,287,263 km²' }
    ]
  },
  {
    id: 'box-office',
    prompt: 'Order by WORLDWIDE BOX OFFICE (Lowest to Highest)',
    lowLabel: 'LOWEST',
    highLabel: 'HIGHEST',
    items: [
      { id: 'inception', name: 'Inception (2010)', value: 839, displayValue: '$839M' },
      { id: 'darkknight', name: 'The Dark Knight (2008)', value: 1006, displayValue: '$1.01B' },
      { id: 'jurassic', name: 'Jurassic Park (1993)', value: 1114, displayValue: '$1.11B' },
      { id: 'barbie', name: 'Barbie (2023)', value: 1445, displayValue: '$1.45B' },
      { id: 'titanic', name: 'Titanic (1997)', value: 2264, displayValue: '$2.26B' },
      { id: 'avatar', name: 'Avatar (2009)', value: 2923, displayValue: '$2.92B' }
    ]
  },
  {
    id: 'animal-speed',
    prompt: 'Order by TOP SPRINT SPEED (Slowest to Fastest)',
    lowLabel: 'SLOWEST',
    highLabel: 'FASTEST',
    items: [
      { id: 'hippo', name: 'Hippopotamus', value: 19, displayValue: '19 mph' },
      { id: 'bolt', name: 'Usain Bolt (Peak)', value: 27.8, displayValue: '27.8 mph' },
      { id: 'grizzly', name: 'Grizzly Bear', value: 35, displayValue: '35 mph' },
      { id: 'greyhound', name: 'Greyhound', value: 45, displayValue: '45 mph' },
      { id: 'lion', name: 'African Lion', value: 50, displayValue: '50 mph' },
      { id: 'cheetah', name: 'Cheetah', value: 75, displayValue: '75 mph' }
    ]
  },
  {
    id: 'calories-100g',
    prompt: 'Order by CALORIES PER 100g (Lowest to Highest)',
    lowLabel: 'LOWEST CAL',
    highLabel: 'HIGHEST CAL',
    items: [
      { id: 'watermelon', name: 'Watermelon', value: 30, displayValue: '30 kcal' },
      { id: 'banana', name: 'Banana', value: 89, displayValue: '89 kcal' },
      { id: 'avocado', name: 'Avocado', value: 160, displayValue: '160 kcal' },
      { id: 'cheddar', name: 'Cheddar Cheese', value: 403, displayValue: '403 kcal' },
      { id: 'almonds', name: 'Roasted Almonds', value: 579, displayValue: '579 kcal' },
      { id: 'butter', name: 'Salted Butter', value: 717, displayValue: '717 kcal' }
    ]
  }
];

export function getDailyPuzzle(dateKey) {
  // Deterministic hash from YYYY-MM-DD string
  let hash = 0;
  for (let i = 0; i < dateKey.length; i++) {
    hash = (hash * 31 + dateKey.charCodeAt(i)) >>> 0;
  }
  const puzzle = CHRONOSORT_PUZZLES[hash % CHRONOSORT_PUZZLES.length];
  return {
    ...puzzle,
    dayNumber: (hash % 999) + 1
  };
}
