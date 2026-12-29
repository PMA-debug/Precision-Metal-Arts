// What is for sale. Prices live here on the server so a customer can never
// change a price from their browser. Add a piece by adding a line.
// price is in cents.
export const CATALOG = {
  'dragon-fairy': {
    name: 'Dragon Fairy Pendant',
    price: 120000,
    description: 'Solid 999 fine silver, 55 g, 4 in x 3.5 in. Certificate of authenticity included.',
  },
  'santa-hat-figure-2': {
    name: 'Santa Hat Figure (2 of 2)',
    price: 99900,
    description: 'Solid 999 fine silver, 147.4 g. One of a pair. Certificate of authenticity included.',
  },
};

export const SHIPPING = {
  name: 'Insured signature delivery',
  amount: 1000, // $10.00 flat
  countries: ['US', 'CA', 'MX', 'PR'],
};
