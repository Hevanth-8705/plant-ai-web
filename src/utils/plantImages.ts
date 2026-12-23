export interface BotanicalPreset {
  name: string;
  category: string;
  keywords: string[];
  url: string;
}

export const BOTANICAL_PRESETS: BotanicalPreset[] = [
  {
    name: 'Peace Lily',
    category: 'houseplant',
    keywords: ['peace lily', 'spathiphyllum', 'lily', 'peace-lily'],
    url: 'https://images.unsplash.com/photo-1677832658310-66dc47bd6228?auto=format&fit=crop&w=900&q=80',
  },
  {
    name: 'Money Plant / Pothos',
    category: 'houseplant',
    keywords: ['money plant', 'money', 'pothos', 'epipremnum', 'golden pothos', 'devils ivy'],
    url: 'https://images.unsplash.com/photo-1512428813834-c702c7702b78?auto=format&fit=crop&w=900&q=80',
  },
  {
    name: 'Snake Plant',
    category: 'succulent',
    keywords: ['snake plant', 'snake', 'sansevieria', 'mother in law', 'mother-in-laws tongue'],
    url: 'https://images.unsplash.com/photo-1509423350716-97f9360b4e09?auto=format&fit=crop&w=900&q=80',
  },
  {
    name: 'Monstera Deliciosa',
    category: 'houseplant',
    keywords: ['monstera', 'deliciosa', 'swiss cheese', 'aroid'],
    url: 'https://images.unsplash.com/photo-1614594975525-e45190c55d0b?auto=format&fit=crop&w=900&q=80',
  },
  {
    name: 'Fiddle Leaf Fig',
    category: 'houseplant',
    keywords: ['fiddle leaf', 'fiddle', 'fig', 'ficus', 'lyrata'],
    url: 'https://images.unsplash.com/photo-1545241047-6083a3684587?auto=format&fit=crop&w=900&q=80',
  },
  {
    name: 'Kitchen Basil',
    category: 'herb',
    keywords: ['basil', 'ocimum', 'basilicum', 'herb', 'kitchen basil'],
    url: 'https://images.unsplash.com/photo-1618164436241-4473940d1f5c?auto=format&fit=crop&w=900&q=80',
  },
  {
    name: 'Roma Tomato',
    category: 'vegetable',
    keywords: ['tomato', 'solanum', 'lycopersicum', 'roma', 'cherry tomato'],
    url: 'https://images.unsplash.com/photo-1592841200221-a6898f307baa?auto=format&fit=crop&w=900&q=80',
  },
  {
    name: 'Poblano Pepper',
    category: 'vegetable',
    keywords: ['chili', 'chilli', 'pepper', 'capsicum', 'poblano', 'jalapeno', 'bell pepper'],
    url: 'https://images.unsplash.com/photo-1563565375-f3fdfdbefa83?auto=format&fit=crop&w=900&q=80',
  },
  {
    name: 'Aloe Vera',
    category: 'succulent',
    keywords: ['aloe', 'aloe vera', 'medicinal', 'succulent'],
    url: 'https://images.unsplash.com/photo-1596547609652-9cf5d8d76921?auto=format&fit=crop&w=900&q=80',
  },
  {
    name: 'Jade / Succulents',
    category: 'succulent',
    keywords: ['succulent', 'jade', 'crassula', 'echeveria', 'cactus'],
    url: 'https://images.unsplash.com/photo-1509223197845-458d87318791?auto=format&fit=crop&w=900&q=80',
  },
  {
    name: 'Orchid Flower',
    category: 'flower',
    keywords: ['orchid', 'phalaenopsis', 'moth orchid', 'flower'],
    url: 'https://images.unsplash.com/photo-1525310072745-f49212b5ac6d?auto=format&fit=crop&w=900&q=80',
  },
  {
    name: 'English Lavender',
    category: 'herb',
    keywords: ['lavender', 'lavandula', 'aromatic'],
    url: 'https://images.unsplash.com/photo-1528183429752-a97d0bf99b5a?auto=format&fit=crop&w=900&q=80',
  },
  {
    name: 'Boston Fern',
    category: 'foliage',
    keywords: ['fern', 'boston fern', 'nephrolepis', 'foliage', 'frond'],
    url: 'https://images.unsplash.com/photo-1518531933037-91b2f5f229cc?auto=format&fit=crop&w=900&q=80',
  },
  {
    name: 'Garden Rose',
    category: 'flower',
    keywords: ['rose', 'rosa', 'blossom', 'flowering'],
    url: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=900&q=80',
  },
];

export const DEFAULT_BOTANICAL_IMAGE =
  'https://images.unsplash.com/photo-1614594975525-e45190c55d0b?auto=format&fit=crop&w=900&q=80';

export function getFallbackPlantImage(category?: string): string {
  if (!category) return DEFAULT_BOTANICAL_IMAGE;
  const match = BOTANICAL_PRESETS.find((p) => p.category.toLowerCase() === category.toLowerCase());
  return match ? match.url : DEFAULT_BOTANICAL_IMAGE;
}

export function suggestPlantImage(nameOrSpecies: string, category?: string): string {
  const query = (nameOrSpecies || '').toLowerCase().trim();
  if (!query) return getFallbackPlantImage(category);

  for (const preset of BOTANICAL_PRESETS) {
    if (preset.keywords.some((kw) => query.includes(kw))) {
      return preset.url;
    }
  }

  return getFallbackPlantImage(category);
}

